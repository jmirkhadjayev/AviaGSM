// Telegram Bot API: xabar yuborish va foydalanuvchini bot orqali bog'lash.
// TELEGRAM_API — sinov uchun boshqa manzil (standart: https://api.telegram.org).

import { trainingMode } from './mode';

const api = (method: string) => {
  if (trainingMode()) return null; // o'quv muhitida haqiqiy chatlarga yuborilmaydi
  const token = process.env.TELEGRAM_BOT_TOKEN;
  return token ? `${process.env.TELEGRAM_API ?? 'https://api.telegram.org'}/bot${token}/${method}` : null;
};

export const telegramEnabled = () => !trainingMode() && !!process.env.TELEGRAM_BOT_TOKEN;
export const botUsername = () => process.env.TELEGRAM_BOT_USERNAME || null;

export async function sendTelegram(chatId: string, text: string): Promise<boolean> {
  const url = api('sendMessage');
  if (!url || !chatId) return false;
  try {
    const r = await fetch(url, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: chatId, text }), signal: AbortSignal.timeout(10_000),
    });
    return r.ok;
  } catch {
    return false;
  }
}

/**
 * Bog'lash: foydalanuvchi botga "/start KOD" yuboradi; biz botning oxirgi xabarlari ichidan
 * shu kodni topib, yuboruvchining chat ID'sini qaytaramiz (faqat shaxsiy chat).
 */
export async function findChatByStartCode(code: string): Promise<string | null> {
  const url = api('getUpdates');
  if (!url) return null;
  try {
    const r = await fetch(`${url}?allowed_updates=%5B%22message%22%5D&limit=100`, { signal: AbortSignal.timeout(10_000) });
    if (!r.ok) return null;
    const j = (await r.json()) as { result?: { message?: { text?: string; chat?: { id: number; type: string } } }[] };
    for (const u of [...(j.result ?? [])].reverse()) {
      const m = u.message;
      if (m?.chat?.type === 'private' && m.text?.trim() === `/start ${code}`) return String(m.chat.id);
    }
    return null;
  } catch {
    return null;
  }
}
