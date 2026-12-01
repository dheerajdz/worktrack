const API_ROOT = "https://api.telegram.org";

export interface InlineKeyboardButton {
  text: string;
  callback_data: string;
}

export interface SendMessageOptions {
  keyboard?: InlineKeyboardButton[][];
  disablePreview?: boolean;
}

/** Transport used by the bot handler; swapped for a fake in tests. */
export interface TelegramSender {
  sendMessage(
    chatId: string,
    text: string,
    options?: SendMessageOptions,
  ): Promise<number>;
  answerCallbackQuery(callbackQueryId: string, text?: string): Promise<void>;
  editMessageReplyMarkup(chatId: string, messageId: number): Promise<void>;
  downloadVoice(
    fileId: string,
  ): Promise<{ data: Buffer; mimeType: string } | null>;
  sendDocument(
    chatId: string,
    filename: string,
    data: Buffer,
    caption?: string,
  ): Promise<number>;
}

export interface TelegramUser {
  id: number;
  is_bot?: boolean;
  first_name: string;
  last_name?: string;
  username?: string;
}

export interface TelegramChat {
  id: number;
  type: string;
}

export interface TelegramMessage {
  message_id: number;
  date: number;
  chat: TelegramChat;
  from?: TelegramUser;
  text?: string;
  voice?: { file_id: string; duration: number; mime_type?: string };
  audio?: { file_id: string; duration: number; mime_type?: string };
}

export interface TelegramCallbackQuery {
  id: string;
  from: TelegramUser;
  data?: string;
  message?: TelegramMessage;
}

export interface TelegramUpdate {
  update_id: number;
  message?: TelegramMessage;
  edited_message?: TelegramMessage;
  callback_query?: TelegramCallbackQuery;
}

interface TelegramEnvelope<T> {
  ok: boolean;
  result?: T;
  description?: string;
  error_code?: number;
}

export class TelegramError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
    this.name = "TelegramError";
  }
}

export function createTelegramClient(token: string) {
  const url = (method: string) => `${API_ROOT}/bot${token}/${method}`;

  async function call<T>(
    method: string,
    payload?: Record<string, unknown>,
    timeoutMs = 20_000,
  ): Promise<T> {
    const response = await fetch(url(method), {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload ?? {}),
      signal: AbortSignal.timeout(timeoutMs),
    });
    const envelope = (await response.json().catch(() => ({}))) as TelegramEnvelope<T>;
    if (!response.ok || !envelope.ok) {
      throw new TelegramError(
        envelope.description || `Telegram ${method} failed (${response.status})`,
        response.status,
      );
    }
    return envelope.result as T;
  }

  const sender: TelegramSender = {
    async sendMessage(chatId, text, options) {
      const result = await call<{ message_id: number }>("sendMessage", {
        chat_id: chatId,
        text,
        parse_mode: "HTML",
        disable_web_page_preview: options?.disablePreview ?? true,
        reply_markup: options?.keyboard
          ? { inline_keyboard: options.keyboard }
          : undefined,
      });
      return result.message_id;
    },
    async answerCallbackQuery(callbackQueryId, text) {
      await call("answerCallbackQuery", {
        callback_query_id: callbackQueryId,
        text,
      });
    },
    async editMessageReplyMarkup(chatId, messageId) {
      await call("editMessageReplyMarkup", {
        chat_id: chatId,
        message_id: messageId,
        reply_markup: { inline_keyboard: [] },
      }).catch(() => undefined);
    },
    async sendDocument(chatId, filename, data, caption) {
      const form = new FormData();
      form.append("chat_id", chatId);
      if (caption) form.append("caption", caption);
      form.append("document", new Blob([new Uint8Array(data)]), filename);
      const response = await fetch(url("sendDocument"), {
        method: "POST",
        body: form,
        signal: AbortSignal.timeout(60_000),
      });
      const envelope = (await response
        .json()
        .catch(() => ({}))) as TelegramEnvelope<{ message_id: number }>;
      if (!response.ok || !envelope.ok) {
        throw new TelegramError(
          envelope.description ||
            `Telegram sendDocument failed (${response.status})`,
          response.status,
        );
      }
      return (envelope.result as { message_id: number }).message_id;
    },
    async downloadVoice(fileId) {
      const file = await call<{ file_path?: string }>("getFile", {
        file_id: fileId,
      });
      if (!file?.file_path) return null;
      const response = await fetch(
        `${API_ROOT}/file/bot${token}/${file.file_path}`,
        { signal: AbortSignal.timeout(30_000) },
      );
      if (!response.ok) return null;
      const buffer = Buffer.from(await response.arrayBuffer());
      const extension = file.file_path.split(".").pop() ?? "ogg";
      const mimeType =
        extension === "oga" || extension === "ogg"
          ? "audio/ogg"
          : extension === "mp3"
            ? "audio/mpeg"
            : extension === "m4a"
              ? "audio/mp4"
              : extension === "wav"
                ? "audio/wav"
                : "application/octet-stream";
      return { data: buffer, mimeType };
    },
  };

  return {
    sender,
    async getUpdates(offset: number, timeoutSeconds = 30): Promise<TelegramUpdate[]> {
      // The client-side abort must outlive the server-side long poll,
      // otherwise every quiet poll is killed locally before Telegram
      // answers. 15s headroom covers connect + response transfer.
      return call<TelegramUpdate[]>("getUpdates", {
        offset,
        timeout: timeoutSeconds,
        allowed_updates: ["message", "callback_query"],
      }, (timeoutSeconds + 15) * 1000);
    },
    async getMe(): Promise<{ id: number; username?: string; first_name: string }> {
      return call("getMe");
    },
  };
}

export type TelegramClient = ReturnType<typeof createTelegramClient>;

/** Telegram HTML mode needs these three characters escaped. */
export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}
