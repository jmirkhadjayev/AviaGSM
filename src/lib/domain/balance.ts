// Ombor balansi (TZ 2.2 va 4-tuzatish):
//   Kun oxiri = Kun boshi + Kirim − Chiqim
//   Kirim: sliv, perebroska (keldi), qarz qaytarildi, inventarizatsiya ortiqcha
//   Chiqim: zapravka, perebroska (ketdi), qarzga berildi, tabiiy kamayish, inventarizatsiya kamomad
// Kun boshi har doim oldingi kun oxiri — u saqlanmaydi, operatsiyalardan hisoblanadi
// (shuning uchun uni qo'lda o'zgartirib bo'lmaydi).

export type OpType =
  | 'DRAIN' | 'TRANSFER_IN' | 'LOAN_RETURN_IN' | 'INVENTORY_SURPLUS'
  | 'REFUEL' | 'TRANSFER_OUT' | 'LOAN_OUT' | 'NATURAL_LOSS' | 'INVENTORY_SHORTAGE';

export const OP_SIGN: Record<OpType, 1 | -1> = {
  DRAIN: 1, TRANSFER_IN: 1, LOAN_RETURN_IN: 1, INVENTORY_SURPLUS: 1,
  REFUEL: -1, TRANSFER_OUT: -1, LOAN_OUT: -1, NATURAL_LOSS: -1, INVENTORY_SHORTAGE: -1,
};

export const OP_LABEL: Record<OpType, string> = {
  DRAIN: 'Слив',
  TRANSFER_IN: 'Переброска (келди)',
  LOAN_RETURN_IN: 'Қарз қайтарилди',
  INVENTORY_SURPLUS: 'Инвентаризация (ортиқча)',
  REFUEL: 'Заправка',
  TRANSFER_OUT: 'Переброска (кетди)',
  LOAN_OUT: 'Қарзга берилди',
  NATURAL_LOSS: 'Табиий камайиш',
  INVENTORY_SHORTAGE: 'Инвентаризация (камомад)',
};

export interface MovementOp {
  day: string; // YYYY-MM-DD
  type: OpType;
  massKg: number;
  airlineKey?: string | null; // REFUEL uchun ustun kaliti
}

export interface DayRow {
  day: string;
  start: number;
  drain: number;
  transferIn: number;
  loanReturn: number;
  surplus: number;
  refuelByAirline: Record<string, number>;
  refuelTotal: number;
  transferOut: number;
  loanOut: number;
  naturalLoss: number;
  shortage: number;
  end: number;
}

export const signedMass = (op: { type: OpType; massKg: number }) => OP_SIGN[op.type] * op.massKg;

/** Berilgan sanagacha (shu kunni qo'shmagan holda) qoldiq: ochilish qoldig'i + oldingi operatsiyalar */
export function balanceBefore(opening: number, ops: MovementOp[], day: string): number {
  let b = opening;
  for (const op of ops) if (op.day < day) b += signedMass(op);
  return b;
}

/**
 * Moddiy hisobot qatorlari: [from..to] oraliqdagi har bir kun.
 * opening — ochilish qoldig'i (ops bilan bir xil boshlang'ich nuqtada), ops — barcha operatsiyalar.
 */
export function dailyRows(opening: number, ops: MovementOp[], from: string, to: string): DayRow[] {
  const rows: DayRow[] = [];
  let start = balanceBefore(opening, ops, from);
  const byDay = new Map<string, MovementOp[]>();
  for (const op of ops) {
    if (op.day < from || op.day > to) continue;
    const list = byDay.get(op.day) ?? [];
    list.push(op);
    byDay.set(op.day, list);
  }
  for (const day of eachDay(from, to)) {
    const r: DayRow = {
      day, start, drain: 0, transferIn: 0, loanReturn: 0, surplus: 0,
      refuelByAirline: {}, refuelTotal: 0, transferOut: 0, loanOut: 0, naturalLoss: 0, shortage: 0, end: 0,
    };
    for (const op of byDay.get(day) ?? []) {
      switch (op.type) {
        case 'DRAIN': r.drain += op.massKg; break;
        case 'TRANSFER_IN': r.transferIn += op.massKg; break;
        case 'LOAN_RETURN_IN': r.loanReturn += op.massKg; break;
        case 'INVENTORY_SURPLUS': r.surplus += op.massKg; break;
        case 'REFUEL': {
          const k = op.airlineKey ?? '—';
          r.refuelByAirline[k] = (r.refuelByAirline[k] ?? 0) + op.massKg;
          r.refuelTotal += op.massKg;
          break;
        }
        case 'TRANSFER_OUT': r.transferOut += op.massKg; break;
        case 'LOAN_OUT': r.loanOut += op.massKg; break;
        case 'NATURAL_LOSS': r.naturalLoss += op.massKg; break;
        case 'INVENTORY_SHORTAGE': r.shortage += op.massKg; break;
      }
    }
    r.end = r.start + r.drain + r.transferIn + r.loanReturn + r.surplus
      - r.refuelTotal - r.transferOut - r.loanOut - r.naturalLoss - r.shortage;
    rows.push(r);
    start = r.end;
  }
  return rows;
}

/** Oraliq jami: kun boshi = birinchi kun boshi, kun oxiri = oxirgi kun oxiri, qolganlar yig'indi */
export function totalRow(rows: DayRow[]): DayRow | null {
  if (!rows.length) return null;
  const t: DayRow = { ...rows[0], day: `${rows[0].day}..${rows[rows.length - 1].day}`, refuelByAirline: {} };
  for (const k of ['drain', 'transferIn', 'loanReturn', 'surplus', 'refuelTotal', 'transferOut', 'loanOut', 'naturalLoss', 'shortage'] as const) {
    t[k] = rows.reduce((s, r) => s + r[k], 0);
  }
  for (const r of rows) for (const [a, v] of Object.entries(r.refuelByAirline)) t.refuelByAirline[a] = (t.refuelByAirline[a] ?? 0) + v;
  t.end = rows[rows.length - 1].end;
  return t;
}

export function eachDay(from: string, to: string): string[] {
  const out: string[] = [];
  const d = new Date(from + 'T00:00:00Z');
  const end = new Date(to + 'T00:00:00Z');
  while (d <= end) {
    out.push(d.toISOString().slice(0, 10));
    d.setUTCDate(d.getUTCDate() + 1);
  }
  return out;
}

/** Bo'sh joy (TZ 2.2): sig'im − texnologik qoldiq − fakt qoldiq. Manfiy bo'lsa 0 emas, manfiy ko'rsatiladi (ortiqcha to'lish signali). */
export function freeSpaceKg(tanks: { capacityKg: number; techKg: number; inService: boolean }[], factKg: number): number {
  const usable = tanks.filter((t) => t.inService).reduce((s, t) => s + t.capacityKg - t.techKg, 0);
  return usable - factKg;
}
