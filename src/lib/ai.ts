/**
 * Optional AI layer. Everything here degrades gracefully: when no key is
 * configured (or a request fails) the bot simply stores the employee's own
 * words and never invents content.
 */
export interface AiConfig {
  apiBaseUrl: string;
  apiKey: string;
  model: string;
  transcriptionModel: string;
}

export function aiConfig(): AiConfig | null {
  const apiKey = process.env.AI_API_KEY?.trim() || process.env.OPENAI_API_KEY?.trim();
  if (!apiKey) return null;
  return {
    apiBaseUrl: (
      process.env.AI_API_BASE_URL?.trim() || "https://freebuff.com/api/v1/paid"
    ).replace(/\/+$/, ""),
    apiKey,
    model: process.env.AI_MODEL?.trim() || "gpt-4o-mini",
    transcriptionModel: process.env.AI_TRANSCRIPTION_MODEL?.trim() || "whisper-1",
  };
}

export function aiConfigured(): boolean {
  return aiConfig() !== null;
}

export async function transcribeVoice(
  data: Buffer,
  mimeType: string,
): Promise<string | null> {
  const config = aiConfig();
  if (!config) return null;
  try {
    const form = new FormData();
    const extension = mimeType.includes("ogg")
      ? "ogg"
      : mimeType.includes("mpeg") || mimeType.includes("mp3")
        ? "mp3"
        : mimeType.includes("mp4") || mimeType.includes("m4a")
          ? "m4a"
          : mimeType.includes("wav")
            ? "wav"
            : "ogg";
    form.append(
      "file",
      new Blob([new Uint8Array(data)], { type: mimeType }),
      `voice.${extension}`,
    );
    form.append("model", config.transcriptionModel);

    const response = await fetch(`${config.apiBaseUrl}/audio/transcriptions`, {
      method: "POST",
      headers: { authorization: `Bearer ${config.apiKey}` },
      body: form,
      signal: AbortSignal.timeout(45_000),
    });
    if (!response.ok) return null;
    const payload = (await response.json()) as { text?: string };
    const transcript = payload.text?.trim();
    return transcript ? transcript : null;
  } catch {
    return null;
  }
}

export interface ProcessedUpdate {
  message: string;
  progress: number | null;
}

/**
 * Turns a raw progress update into a short, faithful summary and (when the
 * employee mentioned one) a percentage. Returns null on any failure.
 */
export async function processProgressUpdate(input: {
  rawText: string;
  taskTitle: string | null;
  previousProgress: number | null;
}): Promise<ProcessedUpdate | null> {
  const config = aiConfig();
  if (!config) return null;
  try {
    const response = await fetch(`${config.apiBaseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${config.apiKey}`,
      },
      body: JSON.stringify({
        model: config.model,
        temperature: 0.1,
        messages: [
          {
            role: "system",
            content:
              "You tidy up short employee work updates. Rules: never invent facts, keep the employee's own meaning, use at most 35 words, keep names and numbers exactly. Reply with strict JSON: {\"summary\": string, \"progress\": number|null}. progress is 0-100 only if the employee stated a completion percentage, otherwise null.",
          },
          {
            role: "user",
            content: `Task: ${input.taskTitle ?? "unknown"}\nPrevious progress: ${
              input.previousProgress ?? "unknown"
            }\nUpdate: ${input.rawText}`,
          },
        ],
      }),
      signal: AbortSignal.timeout(25_000),
    });
    if (!response.ok) return null;
    const payload = (await response.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const content = payload.choices?.[0]?.message?.content?.trim();
    if (!content) return null;
    const parsed = JSON.parse(
      content.replace(/^```(?:json)?/i, "").replace(/```$/, "").trim(),
    ) as { summary?: string; progress?: number | null };
    const summary = parsed.summary?.trim();
    const progress =
      typeof parsed.progress === "number" && parsed.progress >= 0 && parsed.progress <= 100
        ? Math.round(parsed.progress)
        : null;
    if (!summary) return null;
    return { message: summary, progress };
  } catch {
    return null;
  }
}
