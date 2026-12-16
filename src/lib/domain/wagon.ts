// Vagonlar (TZ 2.4): ETA va qabuldagi farq.

export const RESERVE_DAYS = 1;

/** ETA = jo'natilgan sana + yo'l kunlari + 1 zaxira kun (mas., Toshkentgacha 4 + 1) */
export function expectedArrival(shipped: string, transitDays: number, reserve = RESERVE_DAYS): string {
  const d = new Date(shipped + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + transitDays + reserve);
  return d.toISOString().slice(0, 10);
}

/** Kechikish kunlari (bugun ETA dan o'tgan va vagon hali kelmagan bo'lsa) */
export function delayDays(expected: string, today: string): number {
  const diff = (Date.parse(today) - Date.parse(expected)) / 86_400_000;
  return diff > 0 ? Math.round(diff) : 0;
}

/**
 * Qabuldagi farq: E-nakl vazni − fakt vazn. Musbat = yo'qotish (kamomad), manfiy = ortiqcha.
 * normPct — yo'ldagi tabiiy yo'qotish normasi (spravochnikdan; TZ ilovasi kutilmoqda).
 */
export function acceptanceDiff(enaklKg: number, factKg: number, normPct = 0.5) {
  const lossKg = enaklKg - factKg;
  const lossPct = enaklKg > 0 ? (lossKg / enaklKg) * 100 : 0;
  return {
    lossKg,
    lossPct: Math.round(lossPct * 100) / 100,
    withinNorm: lossPct <= normPct,
    kind: lossKg > 0 ? 'SHORTAGE' : lossKg < 0 ? 'SURPLUS' : 'EXACT',
  } as const;
}
