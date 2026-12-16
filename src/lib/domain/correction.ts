// Tasdiqlangan operatsiyani tuzatish: taklif qilingan qiymatlarni asl operatsiyaga qo'llash va tekshirish.
// Asl operatsiya storno (CANCELLED) qilinadi, natija — yangi operatsiya qiymatlari.
import { massKg } from './mass.ts';

/** Hajmsiz (akt bo'yicha massa) kiritilishi mumkin bo'lgan turlar */
export const MASS_ONLY_TYPES = ['NATURAL_LOSS', 'INVENTORY_SURPLUS', 'INVENTORY_SHORTAGE', 'LOAN_OUT', 'LOAN_RETURN_IN', 'TRANSFER_IN', 'TRANSFER_OUT'];

export interface OpValues {
  type: string;
  volumeL: number | null;
  densityKgM3: number | null;
  temperatureC: number | null;
  massKg: number;
  ownerId: number;
  airlineId: number | null;
  docNo: string | null;
  aircraft: string | null;
}

/** Tuzatishda o'zgartirish mumkin bo'lgan maydonlar (tur, marka, aeroport, kun — o'zgarmaydi: bular uchun storno + yangi kiritish) */
export const EDITABLE: (keyof OpValues)[] = ['volumeL', 'densityKgM3', 'temperatureC', 'massKg', 'ownerId', 'airlineId', 'docNo', 'aircraft'];

export type Proposed = Partial<Omit<OpValues, 'type'>>;
export type CorrectionError = 'noChange' | 'volumeRequired' | 'massRequired' | 'density' | 'airline' | 'owner';

export function applyCorrection(orig: OpValues, p: Proposed): { ok: true; values: OpValues; changed: (keyof OpValues)[] } | { ok: false; error: CorrectionError } {
  const v: OpValues = { ...orig };
  for (const k of EDITABLE) if (k in p) (v as unknown as Record<string, unknown>)[k] = p[k as keyof Proposed] ?? null;
  if (!v.ownerId) return { ok: false, error: 'owner' };
  if (v.type === 'REFUEL' && !v.airlineId) return { ok: false, error: 'airline' };
  if (v.type !== 'REFUEL') v.airlineId = null;

  if (v.volumeL !== null && v.densityKgM3 !== null) {
    try { v.massKg = massKg(v.volumeL, v.densityKgM3); } catch { return { ok: false, error: 'density' }; }
  } else {
    if (!MASS_ONLY_TYPES.includes(v.type)) return { ok: false, error: 'volumeRequired' };
    v.volumeL = null; v.densityKgM3 = null;
    if (!(Number.isInteger(v.massKg) && v.massKg > 0)) return { ok: false, error: 'massRequired' };
  }
  if (!(v.massKg > 0)) return { ok: false, error: 'massRequired' };

  const changed = EDITABLE.filter((k) => (v[k] ?? null) !== (orig[k] ?? null));
  if (changed.length === 0) return { ok: false, error: 'noChange' };
  return { ok: true, values: v, changed };
}
