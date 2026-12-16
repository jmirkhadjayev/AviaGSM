// Server tomoni: til cookie'dan (agms_lang). So'rovdan tashqarida (fon vazifalari, Telegram) — o'zbekcha.
import { cache } from 'react';
import { cookies } from 'next/headers';
import { isLang, makeTT, LANG_COOKIE, type Lang, type TT } from './core';
import { RU } from './ru';

export const getLang = cache(async (): Promise<Lang> => {
  try {
    const v = (await cookies()).get(LANG_COOKIE)?.value;
    return isLang(v) ? v : 'uz';
  } catch {
    return 'uz';
  }
});

export async function getTT(): Promise<TT> {
  const lang = await getLang();
  return makeTT(lang, lang === 'ru' ? RU : null);
}

/** Aniq til bo'yicha (masalan, Telegram xabari foydalanuvchi tilida) */
export const ttFor = (lang: Lang): TT => makeTT(lang, lang === 'ru' ? RU : null);
