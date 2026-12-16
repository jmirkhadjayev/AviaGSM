// Aviakompaniya spravochnigi qoidalari (sof funksiyalar — unit testlanadi).
// Kod: IATA (2 belgi, harf yoki raqam, kamida bitta harf: HY, 6E, J2) yoki ICAO (3 harf: UZB).
// Nom takrorlanmaydi (katta-kichik harf va ortiqcha bo'shliqlar hisobga olinmaydi): oylik hisobot ustunlari nom bo'yicha tuziladi.

export const normCode = (s: string) => s.trim().toUpperCase();
export const normName = (s: string) => s.trim().replace(/\s+/g, ' ');
export const nameKey = (s: string) => normName(s).toLocaleLowerCase('ru-RU');

export function validAirlineCode(code: string): boolean {
  return /^(?=.*[A-Z])[A-Z0-9]{2}$/.test(code) || /^[A-Z]{3}$/.test(code);
}

export type AirlineRowError = 'code' | 'name' | 'dupCode' | 'dupName' | 'nameTaken';

export interface ImportRow { row: number; code: string; name: string; active: boolean }
export interface ExistingAirline { id: number; code: string; name: string; active: boolean }

/**
 * Excel'dan yuklangan ro'yxatni tekshiradi. Kod bo'yicha mavjud yozuv yangilanadi, yo'q bo'lsa — yaratiladi.
 * Hech qanday xato bo'lmasagina natija qaytadi (hammasi yoki hech narsa).
 */
export function planAirlineImport(rows: ImportRow[], existing: ExistingAirline[]):
  | { ok: true; create: ImportRow[]; update: (ImportRow & { id: number })[]; same: number }
  | { ok: false; errors: { row: number; error: AirlineRowError; value: string }[] } {
  const errors: { row: number; error: AirlineRowError; value: string }[] = [];
  const seenCode = new Map<string, number>(), seenName = new Map<string, number>();
  const byCode = new Map(existing.map((e) => [e.code, e]));
  const create: ImportRow[] = [], update: (ImportRow & { id: number })[] = [];
  let same = 0;
  for (const r of rows) {
    if (!validAirlineCode(r.code)) { errors.push({ row: r.row, error: 'code', value: r.code }); continue; }
    if (!r.name) { errors.push({ row: r.row, error: 'name', value: r.code }); continue; }
    if (seenCode.has(r.code)) { errors.push({ row: r.row, error: 'dupCode', value: r.code }); continue; }
    const k = nameKey(r.name);
    if (seenName.has(k)) { errors.push({ row: r.row, error: 'dupName', value: r.name }); continue; }
    seenCode.set(r.code, r.row); seenName.set(k, r.row);
    // Nom bazada boshqa kodli aviakompaniyaga tegishli bo'lsa — rad (faylda o'sha kod ham nomini o'zgartirmasa)
    const holder = existing.find((e) => nameKey(e.name) === k && e.code !== r.code);
    if (holder && !rows.some((x) => x.code === holder.code && nameKey(x.name) !== k)) { errors.push({ row: r.row, error: 'nameTaken', value: `${r.name} (${holder.code})` }); continue; }
    const cur = byCode.get(r.code);
    if (!cur) create.push(r);
    else if (normName(cur.name) !== r.name || cur.active !== r.active) update.push({ ...r, id: cur.id });
    else same++;
  }
  return errors.length ? { ok: false, errors } : { ok: true, create, update, same };
}
