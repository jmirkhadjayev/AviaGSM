// Inventarizatsiya (TZ 2.2, tahlil 5-band): rezervuar o'lchovi va hisob qoldig'ini solishtirish.
// O'lchangan massa — rezervuardagi fizik massa, texnologik (o'lik) qoldiq ham ichida.
// Hisob qoldig'i (balances) esa texnologik qoldiqsiz yuritiladi: bo'sh joy = sig'im − texnologik − fakt.
// Shuning uchun solishtirishda: o'lchov − texnologik qoldiq − hisob qoldig'i = farq.

export interface InvTank { tankId: number; code: string; techKg: number; measuredKg: number | null }

export type InvResult =
  | { complete: false; missing: string[] }
  | {
      complete: true;
      physicalKg: number; // o'lchovlar yig'indisi
      techKg: number;
      measuredBookKg: number; // o'lchov bo'yicha hisob qoldig'i (physical − tech)
      bookKg: number;
      diffKg: number; // + ortiqcha, − kamomad
      diffPct: number; // hisob qoldig'iga nisbatan, %
      type: 'INVENTORY_SURPLUS' | 'INVENTORY_SHORTAGE' | null;
    };

/** Marka bo'yicha ishlayotgan barcha rezervuarlar o'lchangan bo'lsagina natija beradi */
export function inventoryCheck(tanks: InvTank[], bookKg: number): InvResult {
  const missing = tanks.filter((t) => t.measuredKg === null).map((t) => t.code);
  if (!tanks.length || missing.length) return { complete: false, missing };
  const physicalKg = tanks.reduce((s, t) => s + (t.measuredKg ?? 0), 0);
  const techKg = tanks.reduce((s, t) => s + t.techKg, 0);
  const measuredBookKg = physicalKg - techKg;
  const diffKg = measuredBookKg - bookKg;
  const diffPct = bookKg > 0 ? Math.round((diffKg / bookKg) * 10000) / 100 : 0;
  return { complete: true, physicalKg, techKg, measuredBookKg, bookKg, diffKg, diffPct,
    type: diffKg > 0 ? 'INVENTORY_SURPLUS' : diffKg < 0 ? 'INVENTORY_SHORTAGE' : null };
}
