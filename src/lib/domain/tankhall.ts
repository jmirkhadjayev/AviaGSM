// Rezervuar zali (29-dizayn): har rezervuar holati va kelayotgan vagonni qaysi rezervuarga qabul qilish taklifi.
// Sof funksiyalar — bazaga bog'liq emas, testlanadi.

export interface HallTank {
  id: number; code: string; gradeId: number | null; inService: boolean;
  capacityKg: number; techKg: number;
  /** fizik massa (tex. qoldiq bilan): o'lchov bo'lsa o'lchov, bo'lmasa taxmin */
  physicalKg: number;
}

export interface TankState {
  pct: number; // to'liqlik, 0–100 (fizik massa / sig'im)
  techPct: number; // tex. qoldiq chizig'i balandligi, 0–100
  factKg: number; // hisobdagi qoldiq = fizik − tex. qoldiq (manfiy bo'lmaydi)
  freeKg: number; // bo'sh joy = sig'im − fizik massa (manfiy bo'lmaydi)
  level: 'OFF' | 'FULL' | 'HIGH' | 'OK';
}

export function tankState(t: HallTank): TankState {
  const cap = Math.max(1, t.capacityKg);
  const phys = Math.max(0, t.physicalKg);
  const pct = Math.min(100, (phys / cap) * 100);
  return {
    pct,
    techPct: Math.min(100, (t.techKg / cap) * 100),
    factKg: Math.max(0, phys - t.techKg),
    freeKg: t.inService ? Math.max(0, t.capacityKg - phys) : 0,
    level: !t.inService ? 'OFF' : pct > 95 ? 'FULL' : pct > 85 ? 'HIGH' : 'OK',
  };
}

export interface IncomingWagon { id: number; number: string; gradeId: number | null; kg: number }

/**
 * Har vagonga bir xil markali, ishlayotgan va vagon sig'adigan rezervuarni taklif qiladi.
 * Ochko'z usul: vagonlar berilgan tartibda (avval kelganlari), eng ko'p bo'sh joyli rezervuar tanlanadi
 * va uning bo'sh joyi kamaytiriladi. Sig'adigan rezervuar bo'lmasa — null.
 */
export function suggestTanks(tanks: (HallTank & { freeKg: number })[], wagons: IncomingWagon[]): Map<number, string | null> {
  const free = new Map(tanks.filter((t) => t.inService).map((t) => [t.id, t.freeKg]));
  const out = new Map<number, string | null>();
  for (const w of wagons) {
    let best: (typeof tanks)[number] | null = null;
    for (const t of tanks) {
      const f = free.get(t.id);
      if (f === undefined || t.gradeId !== w.gradeId || f < w.kg) continue;
      if (!best || f > free.get(best.id)!) best = t;
    }
    if (best) free.set(best.id, free.get(best.id)! - w.kg);
    out.set(w.id, best ? best.code : null);
  }
  return out;
}
