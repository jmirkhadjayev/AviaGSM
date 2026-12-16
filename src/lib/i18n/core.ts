// Tarjima yadrosi (server va client uchun umumiy).
// Manba til — o'zbek (kirill): matnning o'zi kalit. Rus lug'atida bo'lmasa — o'zbekcha ko'rsatiladi.
// O'rinbosarlar: {0}, {1} ... — tt('Вагон {0} қўшилди', w.number)

export type Lang = 'uz' | 'ru';
export const LANGS: Lang[] = ['uz', 'ru'];
export const LANG_COOKIE = 'agms_lang';
export const LANG_LABEL: Record<Lang, string> = { uz: 'Ўзб', ru: 'Рус' };

export type Dict = Record<string, string>;
/** null/undefined qiymat o'zgarishsiz qaytadi: tt(a?.nameUz) ?? '—' */
export interface TT {
  (s: string, ...args: unknown[]): string;
  (s: string | null | undefined, ...args: unknown[]): string | undefined;
  lang: Lang;
}

export const isLang = (v: unknown): v is Lang => v === 'uz' || v === 'ru';

export function format(s: string, args: unknown[]): string {
  return args.length ? s.replace(/\{(\d+)\}/g, (m, i) => (Number(i) < args.length ? String(args[Number(i)] ?? '') : m)) : s;
}

export function makeTT(lang: Lang, dict: Dict | null): TT {
  const fn = ((s: string | null | undefined, ...args: unknown[]) =>
    s == null ? s : format(lang === 'ru' && dict ? dict[s] ?? s : s, args)) as TT;
  fn.lang = lang;
  return fn;
}
