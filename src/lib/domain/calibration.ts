// Rezervuar kalibrovka jadvali: sath (mm) -> hajm (l).
// Jadval nuqtalari orasida chiziqli interpolyatsiya; jadval chegarasidan tashqarida hisoblanmaydi.

export interface CalPoint { levelMm: number; volumeL: number }

/** Jadvalni tekshiradi va sath bo'yicha tartiblaydi. Xato bo'lsa — matnli kod (tarjima chaqiruvchida). */
export function validateCalibration(points: CalPoint[]): { ok: true; points: CalPoint[] } | { ok: false; error: 'few' | 'value' | 'dupLevel' | 'notIncreasing'; at?: number } {
  if (points.length < 2) return { ok: false, error: 'few' };
  for (const p of points) {
    if (!Number.isInteger(p.levelMm) || !Number.isInteger(p.volumeL) || p.levelMm < 0 || p.volumeL < 0 || p.levelMm > 50_000) return { ok: false, error: 'value', at: p.levelMm };
  }
  const sorted = [...points].sort((a, b) => a.levelMm - b.levelMm);
  for (let i = 1; i < sorted.length; i++) {
    if (sorted[i].levelMm === sorted[i - 1].levelMm) return { ok: false, error: 'dupLevel', at: sorted[i].levelMm };
    // Sath oshganda hajm kamaymasligi kerak (teng bo'lishi mumkin emas — o'lchov xatosi belgisi)
    if (sorted[i].volumeL <= sorted[i - 1].volumeL) return { ok: false, error: 'notIncreasing', at: sorted[i].levelMm };
  }
  return { ok: true, points: sorted };
}

/** Sath (mm) bo'yicha hajm (l), butun litrga yaxlitlanadi. Tartiblangan jadval kutiladi. null = jadval chegarasidan tashqari. */
export function levelToVolume(sorted: CalPoint[], levelMm: number): number | null {
  if (sorted.length < 2 || !Number.isFinite(levelMm)) return null;
  const first = sorted[0], last = sorted[sorted.length - 1];
  if (levelMm < first.levelMm || levelMm > last.levelMm) return null;
  let lo = 0, hi = sorted.length - 1;
  while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (sorted[mid].levelMm <= levelMm) lo = mid; else hi = mid; }
  const a = sorted[lo], b = sorted[hi];
  if (levelMm === a.levelMm) return a.volumeL;
  if (levelMm === b.levelMm) return b.volumeL;
  return Math.round(a.volumeL + ((b.volumeL - a.volumeL) * (levelMm - a.levelMm)) / (b.levelMm - a.levelMm));
}

/** Qo'lda kiritilgan hajm kalibrovkadan qanchalik farq qiladi (%, ishorasiz) */
export const volumeDeviationPct = (manualL: number, calibratedL: number) => (calibratedL === 0 ? (manualL === 0 ? 0 : 100) : (Math.abs(manualL - calibratedL) / calibratedL) * 100);

/** Kalibrovkadan ruxsat etilgan farq: shundan oshsa, o'lchov rad etiladi (sath yoki hajm noto'g'ri yozilgan) */
export const CALIBRATION_TOLERANCE_PCT = 0.5;
