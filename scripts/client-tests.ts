/**
 * HTTP client tests for the real Telegram and AI integrations.
 *
 *   npm test
 *
 * The end-to-end smoke test injects a fake Telegram transport, so it never runs
 * the request building or response parsing in `src/lib/telegram.ts` and
 * `src/lib/ai.ts`. These tests stub `globalThis.fetch`, assert the exact
 * requests those clients send, and push realistic Telegram/OpenAI responses
 * back through the real code. No network access and no tokens are needed.
 */
import {
  createTelegramClient,
  escapeHtml,
  TelegramError,
} from "../src/lib/telegram";
import {
  aiConfig,
  aiConfigured,
  processProgressUpdate,
  transcribeVoice,
} from "../src/lib/ai";

const TOKEN = "123456:TEST-token";
const API = `https://api.telegram.org/bot${TOKEN}`;
const AI_BASE = "https://llm.example.com/v1";

const realFetch = globalThis.fetch;
let calls: Array<{ url: string; init?: RequestInit }> = [];

function stubFetch(
  handler: (url: string, init?: RequestInit) => Promise<Response>,
): void {
  calls = [];
  globalThis.fetch = (async (
    input: string | URL | Request,
    init?: RequestInit,
  ) => {
    const url =
      typeof input === "string"
        ? input
        : input instanceof URL
          ? input.toString()
          : input.url;
    calls.push({ url, init });
    return handler(url, init);
  }) as typeof fetch;
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function sentBody(init?: RequestInit): Record<string, unknown> {
  return JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>;
}

let passed = 0;
const failures: string[] = [];

function check(name: string, condition: boolean, detail?: string) {
  if (condition) {
    passed += 1;
    console.log(`  ✓ ${name}`);
  } else {
    failures.push(name);
    console.log(`  ✗ ${name}${detail ? ` — ${detail}` : ""}`);
  }
}

function section(title: string) {
  console.log(`\n${title}`);
}

function clearAiEnv() {
  delete process.env.AI_API_KEY;
  delete process.env.OPENAI_API_KEY;
  delete process.env.AI_API_BASE_URL;
  delete process.env.AI_MODEL;
  delete process.env.AI_TRANSCRIPTION_MODEL;
}

function applyAiEnv() {
  clearAiEnv();
  process.env.AI_API_KEY = "sk-explicit";
  process.env.OPENAI_API_KEY = "sk-openai";
  process.env.AI_API_BASE_URL = `${AI_BASE}///`;
  process.env.AI_MODEL = "gpt-test";
  process.env.AI_TRANSCRIPTION_MODEL = "whisper-large";
}

async function aiReply(content: string) {
  stubFetch(async () =>
    json({ choices: [{ message: { content } }] }),
  );
  return processProgressUpdate({
    rawText: "did some work",
    taskTitle: null,
    previousProgress: null,
  });
}

async function downloadVoice(
  client: ReturnType<typeof createTelegramClient>,
  filePath: string,
  bodyOk = true,
) {
  stubFetch(async (url) =>
    url.endsWith("/getFile")
      ? json({ ok: true, result: { file_path: filePath } })
      : bodyOk
        ? new Response("OggS-fake-audio")
        : new Response("not found", { status: 404 }),
  );
  return client.sender.downloadVoice("file-12");
}

async function main() {
  const tg = createTelegramClient(TOKEN);

  section("Telegram: sendMessage");
  stubFetch(async () => json({ ok: true, result: { message_id: 321 } }));
  const messageId = await tg.sender.sendMessage("42", "Hello <b>Aarav</b>", {
    keyboard: [[{ text: "Continue", callback_data: "continue:r1" }]],
  });
  check("sendMessage returns the message id", messageId === 321);
  check(
    "sendMessage calls the token-scoped endpoint",
    calls[0]?.url === `${API}/sendMessage`,
    calls[0]?.url,
  );
  check("sendMessage uses POST", calls[0]?.init?.method === "POST");
  const sendBody = sentBody(calls[0]?.init);
  check(
    "sendMessage sends chat id and HTML text",
    sendBody.chat_id === "42" &&
      sendBody.text === "Hello <b>Aarav</b>" &&
      sendBody.parse_mode === "HTML",
    JSON.stringify(sendBody),
  );
  check(
    "sendMessage disables link previews by default",
    sendBody.disable_web_page_preview === true,
  );
  check(
    "sendMessage forwards the inline keyboard",
    JSON.stringify(sendBody.reply_markup) ===
      JSON.stringify({
        inline_keyboard: [[{ text: "Continue", callback_data: "continue:r1" }]],
      }),
    JSON.stringify(sendBody.reply_markup),
  );

  stubFetch(async () => json({ ok: true, result: { message_id: 322 } }));
  await tg.sender.sendMessage("42", "plain", { disablePreview: false });
  const plainBody = sentBody(calls[0]?.init);
  check(
    "sendMessage honours disablePreview and omits an empty keyboard",
    plainBody.disable_web_page_preview === false &&
      !("reply_markup" in plainBody),
    JSON.stringify(plainBody),
  );

  section("Telegram: error handling");
  stubFetch(async () =>
    json(
      { ok: false, description: "Bad Request: chat not found", error_code: 400 },
      400,
    ),
  );
  try {
    await tg.sender.sendMessage("42", "hi");
    check("an ok:false envelope throws", false);
  } catch (error) {
    check(
      "an ok:false envelope throws TelegramError",
      error instanceof TelegramError,
      String(error),
    );
    check(
      "TelegramError keeps the API description and status",
      (error as TelegramError).message === "Bad Request: chat not found" &&
        (error as TelegramError).status === 400,
    );
  }

  stubFetch(async () => new Response("<html>bad gateway</html>", { status: 502 }));
  try {
    await tg.sender.sendMessage("42", "hi");
    check("a non-JSON failure throws", false);
  } catch (error) {
    check(
      "a non-JSON failure still throws TelegramError with the HTTP status",
      error instanceof TelegramError &&
        error.message === "Telegram sendMessage failed (502)" &&
        error.status === 502,
      String(error),
    );
  }

  section("Telegram: callback answers and keyboards");
  stubFetch(async () => json({ ok: true, result: true }));
  await tg.sender.answerCallbackQuery("cb-1", "Continuing");
  const answerBody = sentBody(calls[0]?.init);
  check(
    "answerCallbackQuery calls its endpoint with the query id and text",
    calls[0]?.url === `${API}/answerCallbackQuery` &&
      answerBody.callback_query_id === "cb-1" &&
      answerBody.text === "Continuing",
    JSON.stringify(answerBody),
  );

  stubFetch(async () => json({ ok: true, result: true }));
  await tg.sender.editMessageReplyMarkup("42", 77);
  const editBody = sentBody(calls[0]?.init);
  check(
    "editMessageReplyMarkup clears the inline keyboard",
    calls[0]?.url === `${API}/editMessageReplyMarkup` &&
      editBody.chat_id === "42" &&
      editBody.message_id === 77 &&
      JSON.stringify(editBody.reply_markup) === '{"inline_keyboard":[]}',
    JSON.stringify(editBody),
  );

  stubFetch(async () => {
    throw new Error("network down");
  });
  let editThrew = false;
  try {
    await tg.sender.editMessageReplyMarkup("42", 77);
  } catch {
    editThrew = true;
  }
  check("editMessageReplyMarkup swallows transport failures", !editThrew);

  section("Telegram: polling");
  stubFetch(async () => json({ ok: true, result: [{ update_id: 9 }] }));
  const updates = await tg.getUpdates(9, 5);
  const pollBody = sentBody(calls[0]?.init);
  check("getUpdates returns the update list", updates[0]?.update_id === 9);
  check(
    "getUpdates sends the offset, timeout and allowed update types",
    pollBody.offset === 9 &&
      pollBody.timeout === 5 &&
      Array.isArray(pollBody.allowed_updates) &&
      (pollBody.allowed_updates as string[]).includes("message") &&
      (pollBody.allowed_updates as string[]).includes("callback_query"),
    JSON.stringify(pollBody),
  );

  stubFetch(async () => json({ ok: true, result: [] }));
  await tg.getUpdates(1);
  check(
    "getUpdates defaults to a 30 second long poll",
    sentBody(calls[0]?.init).timeout === 30,
  );

  stubFetch(async () =>
    json({
      ok: true,
      result: { id: 1, username: "worktrack_bot", first_name: "WorkTrack" },
    }),
  );
  const me = await tg.getMe();
  check(
    "getMe returns the bot identity",
    me.username === "worktrack_bot" && calls[0]?.url === `${API}/getMe`,
  );

  section("Telegram: voice download");
  const ogg = await downloadVoice(tg, "voice/file_12.ogg");
  check(
    "downloadVoice resolves the file then downloads it",
    calls.length === 2 &&
      calls[1]?.url === `https://api.telegram.org/file/bot${TOKEN}/voice/file_12.ogg`,
    calls[1]?.url,
  );
  check(
    "downloadVoice returns the bytes and the ogg mime type",
    ogg?.data.toString() === "OggS-fake-audio" && ogg?.mimeType === "audio/ogg",
    ogg?.mimeType,
  );

  const mp3 = await downloadVoice(tg, "voice/clip.mp3");
  check("downloadVoice maps mp3 files", mp3?.mimeType === "audio/mpeg", mp3?.mimeType);
  const oga = await downloadVoice(tg, "voice/clip.oga");
  check("downloadVoice maps oga files", oga?.mimeType === "audio/ogg", oga?.mimeType);
  const m4a = await downloadVoice(tg, "voice/clip.m4a");
  check("downloadVoice maps m4a files", m4a?.mimeType === "audio/mp4", m4a?.mimeType);
  const unknown = await downloadVoice(tg, "voice/clip.bin");
  check(
    "downloadVoice falls back to a binary mime type",
    unknown?.mimeType === "application/octet-stream",
    unknown?.mimeType,
  );

  stubFetch(async () => json({ ok: true, result: {} }));
  check(
    "downloadVoice returns null when Telegram has no file path",
    (await tg.sender.downloadVoice("file-12")) === null && calls.length === 1,
  );
  check(
    "downloadVoice returns null when the file download fails",
    (await downloadVoice(tg, "voice/clip.ogg", false)) === null,
  );

  check(
    "escapeHtml escapes the three Telegram HTML characters",
    escapeHtml('a & b <c> "d"') === 'a &amp; b &lt;c&gt; "d"',
  );

  section("AI: configuration");
  clearAiEnv();
  check(
    "AI is off without a key",
    aiConfig() === null && aiConfigured() === false,
  );
  process.env.AI_API_KEY = "   ";
  check("a blank AI key stays off", aiConfig() === null);

  clearAiEnv();
  process.env.OPENAI_API_KEY = "sk-openai";
  const defaults = aiConfig();
  check(
    "OPENAI_API_KEY is accepted as a fallback",
    defaults?.apiKey === "sk-openai",
  );
  check(
    "AI defaults to the Freebuff endpoint and models",
    defaults?.apiBaseUrl === "https://freebuff.com/api/v1/paid" &&
      defaults.model === "gpt-4o-mini" &&
      defaults.transcriptionModel === "whisper-1",
    JSON.stringify(defaults),
  );

  applyAiEnv();
  const custom = aiConfig();
  check(
    "AI_API_KEY wins over OPENAI_API_KEY",
    custom?.apiKey === "sk-explicit",
    custom?.apiKey,
  );
  check(
    "the AI base URL is normalised",
    custom?.apiBaseUrl === AI_BASE,
    custom?.apiBaseUrl,
  );
  check(
    "the AI models are configurable",
    custom?.model === "gpt-test" && custom.transcriptionModel === "whisper-large",
  );
  check("aiConfigured follows the key", aiConfigured() === true);

  section("AI: voice transcription");
  stubFetch(async () => json({ text: "  Finished the API spec  " }));
  const transcript = await transcribeVoice(
    Buffer.from("fake-ogg-audio"),
    "audio/ogg",
  );
  const transcribeInit = calls[0]?.init;
  const authHeaders = (transcribeInit?.headers ?? {}) as Record<string, string>;
  const form = transcribeInit?.body as FormData;
  const uploaded = form.get("file") as File;
  check(
    "transcribeVoice posts to audio/transcriptions",
    calls[0]?.url === `${AI_BASE}/audio/transcriptions` &&
      transcribeInit?.method === "POST",
    calls[0]?.url,
  );
  check(
    "transcribeVoice sends the bearer key",
    authHeaders.authorization === "Bearer sk-explicit",
    authHeaders.authorization,
  );
  check("transcribeVoice sends multipart form data", form instanceof FormData);
  check(
    "transcribeVoice uploads the bytes with a matching name and type",
    (await uploaded.text()) === "fake-ogg-audio" &&
      uploaded.name === "voice.ogg" &&
      uploaded.type === "audio/ogg",
    `${uploaded.name}/${uploaded.type}`,
  );
  check(
    "transcribeVoice sends the transcription model",
    form.get("model") === "whisper-large",
  );
  check(
    "transcribeVoice trims the transcript",
    transcript === "Finished the API spec",
    String(transcript),
  );

  stubFetch(async () => json({ text: "spoken" }));
  await transcribeVoice(Buffer.from("mp3-bytes"), "audio/mpeg");
  const mp3Form = calls[0]?.init?.body as FormData;
  check(
    "transcribeVoice names mp3 uploads .mp3",
    (mp3Form.get("file") as File).name === "voice.mp3",
  );

  stubFetch(async () => json({ error: "boom" }, 500));
  check(
    "transcribeVoice returns null on API errors",
    (await transcribeVoice(Buffer.from("x"), "audio/ogg")) === null,
  );
  stubFetch(async () => new Response("not json", { status: 200 }));
  check(
    "transcribeVoice returns null on unreadable responses",
    (await transcribeVoice(Buffer.from("x"), "audio/ogg")) === null,
  );
  stubFetch(async () => json({ text: "   " }));
  check(
    "transcribeVoice returns null on an empty transcript",
    (await transcribeVoice(Buffer.from("x"), "audio/ogg")) === null,
  );
  stubFetch(async () => {
    throw new Error("offline");
  });
  check(
    "transcribeVoice returns null on a network failure",
    (await transcribeVoice(Buffer.from("x"), "audio/ogg")) === null,
  );

  section("AI: progress summaries");
  applyAiEnv();
  stubFetch(async () =>
    json({
      choices: [
        {
          message: {
            content:
              '```json\n{"summary":"  Wired the payments API  ","progress":42.6}\n```',
          },
        },
      ],
    }),
  );
  const processed = await processProgressUpdate({
    rawText: "did payments 42%",
    taskTitle: "Payments API",
    previousProgress: 10,
  });
  check(
    "the summary is parsed from fenced JSON",
    processed?.message === "Wired the payments API",
    String(processed?.message),
  );
  check(
    "the progress percentage is rounded",
    processed?.progress === 43,
    `progress=${processed?.progress}`,
  );

  check(
    "the summary request targets chat completions",
    calls[0]?.url === `${AI_BASE}/chat/completions`,
    calls[0]?.url,
  );
  const chatBody = sentBody(calls[0]?.init) as {
    model?: string;
    temperature?: number;
    messages?: Array<{ role?: string; content?: string }>;
  };
  const systemPrompt = chatBody.messages?.[0]?.content ?? "";
  const userPrompt = chatBody.messages?.[1]?.content ?? "";
  check(
    "the summary request uses the configured model with low temperature",
    chatBody.model === "gpt-test" && chatBody.temperature === 0.1,
  );
  check(
    "the summary prompt carries the task, previous progress and raw text",
    userPrompt.includes("Payments API") &&
      userPrompt.includes("10") &&
      userPrompt.includes("did payments 42%"),
    userPrompt,
  );
  check(
    "the summary prompt forbids inventing facts",
    systemPrompt.includes("never invent facts"),
  );

  const outOfRange = await aiReply('{"summary":"Done","progress":120}');
  check(
    "progress above 100 is discarded",
    outOfRange?.message === "Done" && outOfRange.progress === null,
    `progress=${outOfRange?.progress}`,
  );
  const stringProgress = await aiReply('{"summary":"Done","progress":"80"}');
  check(
    "a string progress value is discarded",
    stringProgress?.progress === null,
    `progress=${stringProgress?.progress}`,
  );
  const negative = await aiReply('{"summary":"Blocked","progress":-5}');
  check(
    "negative progress is discarded",
    negative?.progress === null,
    `progress=${negative?.progress}`,
  );
  check(
    "malformed JSON returns null",
    (await aiReply("not json at all")) === null,
  );
  check(
    "a summary without text returns null",
    (await aiReply('{"progress":50}')) === null,
  );

  stubFetch(async () => json({ choices: [] }));
  check(
    "an empty completion returns null",
    (await processProgressUpdate({
      rawText: "x",
      taskTitle: null,
      previousProgress: null,
    })) === null,
  );
  stubFetch(async () => json({ error: "rate limited" }, 429));
  check(
    "a failed completion returns null",
    (await processProgressUpdate({
      rawText: "x",
      taskTitle: null,
      previousProgress: null,
    })) === null,
  );
  stubFetch(async () => {
    throw new Error("offline");
  });
  check(
    "a network failure returns null",
    (await processProgressUpdate({
      rawText: "x",
      taskTitle: null,
      previousProgress: null,
    })) === null,
  );

  clearAiEnv();
  stubFetch(async () =>
    json({ choices: [{ message: { content: '{"summary":"x","progress":1}' } }] }),
  );
  check(
    "AI summaries are skipped entirely without a key",
    (await processProgressUpdate({
      rawText: "x",
      taskTitle: null,
      previousProgress: null,
    })) === null && calls.length === 0,
  );
  check(
    "transcription is skipped entirely without a key",
    (await transcribeVoice(Buffer.from("x"), "audio/ogg")) === null &&
      calls.length === 0,
  );

  globalThis.fetch = realFetch;

  console.log(`\n${"-".repeat(60)}`);
  console.log(`${passed} checks passed, ${failures.length} failed`);
  if (failures.length > 0) {
    console.log("\nFailed checks:");
    for (const failure of failures) console.log(`  - ${failure}`);
  }
  console.log("-".repeat(60));
  process.exit(failures.length > 0 ? 1 : 0);
}

main().catch((error) => {
  console.error("\nClient tests crashed:", error);
  process.exit(1);
});
