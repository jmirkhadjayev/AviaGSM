// Kunlik operatsiyani tekshirish va massani hisoblash — qo'lda kiritish formasi va Excel importi uchun umumiy qoida.
import { massKg } from './mass.ts';
import { MASS_ONLY_TYPES } from './correction.ts';
import { OP_SIGN } from './balance.ts';

export interface OpDraft {
  type: string;
  volumeL: number | null;
  density: number | null;
  massKg: number | null; // faqat hajmsiz turlar uchun (akt bo'yicha)
  airlineId: number | null;
  counterAirportId: number | null;
  counterOwnerId: number | null;
}

export type OpCheckError = 'type' | 'density' | 'volume' | 'volumeRequired' | 'massRequired' | 'massPositive' | 'airline' | 'counterAirport' | 'counterOwner';

export function checkOp(d: OpDraft): { ok: true; mass: number } | { ok: false; error: OpCheckError } {
  if (!(d.type in OP_SIGN)) return { ok: false, error: 'type' };
  let mass: number;
  if (d.volumeL !== null && d.density !== null) {
    try { mass = massKg(d.volumeL, d.density); } catch (e) { return { ok: false, error: String((e as Error).message).includes('700') ? 'density' : 'volume' }; }
  } else {
    // Hajmsiz faqat tabiiy kamayish, inventarizatsiya, qarz va perebroska (akt bo'yicha massa)
    if (!MASS_ONLY_TYPES.includes(d.type)) return { ok: false, error: 'volumeRequired' };
    if (!d.massKg || d.massKg <= 0 || !Number.isInteger(d.massKg)) return { ok: false, error: 'massRequired' };
    mass = d.massKg;
  }
  if (mass <= 0) return { ok: false, error: 'massPositive' };
  if (d.type === 'REFUEL' && !d.airlineId) return { ok: false, error: 'airline' };
  if ((d.type === 'TRANSFER_IN' || d.type === 'TRANSFER_OUT') && !d.counterAirportId) return { ok: false, error: 'counterAirport' };
  if ((d.type === 'LOAN_OUT' || d.type === 'LOAN_RETURN_IN') && !d.counterOwnerId) return { ok: false, error: 'counterOwner' };
  return { ok: true, mass };
}
