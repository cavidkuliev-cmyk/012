// Минимальный клиент Telegram Bot API на fetch, без лишних зависимостей.

export type InlineButton = { text: string; callback_data: string };
export type Keyboard = InlineButton[][];

export type TgUser = { id: number; first_name?: string; username?: string };
export type TgMessage = { message_id: number; chat: { id: number; type: string }; from?: TgUser; text?: string };
export type TgCallback = { id: string; from: TgUser; message?: TgMessage; data?: string };
export type TgUpdate = { update_id: number; message?: TgMessage; callback_query?: TgCallback };

export class Telegram {
  constructor(private token: string) {}

  async call<T = unknown>(method: string, body: Record<string, unknown> = {}, timeoutMs = 30000): Promise<T> {
    const r = await fetch(`https://api.telegram.org/bot${this.token}/${method}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });
    const j = (await r.json().catch(() => ({}))) as { ok?: boolean; result?: T; description?: string };
    if (!j.ok) throw new Error(`Telegram ${method}: ${j.description ?? r.status}`);
    return j.result as T;
  }

  getUpdates(offset: number) {
    return this.call<TgUpdate[]>("getUpdates", { offset, timeout: 50, allowed_updates: ["message", "callback_query"] }, 65000);
  }

  send(chatId: number, text: string, keyboard?: Keyboard) {
    return this.call<TgMessage>("sendMessage", {
      chat_id: chatId,
      text,
      parse_mode: "HTML",
      disable_web_page_preview: true,
      ...(keyboard ? { reply_markup: { inline_keyboard: keyboard } } : {}),
    });
  }

  /** Убирает кнопки у старого сообщения, чтобы их нельзя было нажать повторно. */
  async dropButtons(chatId: number, messageId: number) {
    await this.call("editMessageReplyMarkup", { chat_id: chatId, message_id: messageId, reply_markup: { inline_keyboard: [] } }).catch(() => {});
  }

  answer(callbackId: string, text?: string) {
    return this.call("answerCallbackQuery", { callback_query_id: callbackId, ...(text ? { text } : {}) }).catch(() => {});
  }
}
