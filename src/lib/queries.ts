// Server tomonidagi ma'lumot so'rovlari: qoldiqlar, ta'minlanganlik, stavkalar.
import { prisma } from './prisma';
import { OP_SIGN, type OpType } from './domain/balance';
import { supplyDays, type SupplyResult } from './domain/supply';
import type { CostRates } from './domain/cost';
import { getTT } from '@/lib/i18n/server';

export const COUNTED = ['SUBMITTED', 'APPROVED'] as const; // qoralamalar balansga kirmaydi

export const D = (s: string) => new Date(s + 'T00:00:00Z');
export const iso = (d: Date) => d.toISOString().slice(0, 10);
/** Toshkent vaqti (UTC+5) bo'yicha bugungi sana */
export const today = () => new Date(Date.now() + 5 * 3600_000).toISOString().slice(0, 10);
export const addDays = (s: string, n: number) => { const d = D(s); d.setUTCDate(d.getUTCDate() + n); return iso(d); };

export interface BalanceKey { airportId: number; gradeId: number; ownerId: number }
export interface BalanceRow extends BalanceKey { massKg: number }

/** Oy oxirgi kuni: '2026-11' -> '2026-11-30' */
export const monthEnd = (m: string) => new Date(Date.UTC(Number(m.slice(0, 4)), Number(m.slice(5, 7)), 0)).toISOString().slice(0, 10);

/**
 * Har bir aeroport uchun qoldiqni boshlash mumkin bo'lgan snapshot oyi: yopilgan davr ichida (<= oxirgi yopilgan oy)
 * va oy oxiri upTo dan kech emas. Yopilgan davrda o'zgarish bo'lmaydi, shuning uchun bunday snapshot doim to'g'ri.
 */
async function snapshotCutoffs(airportId: number | null | undefined, upTo: string): Promise<Map<number, string>> {
  const whereAp = airportId ? { airportId } : {};
  const [closes, snaps] = await Promise.all([
    prisma.monthClose.groupBy({ by: ['airportId'], where: { ...whereAp, reopenReason: null }, _max: { month: true } }),
    prisma.balanceSnapshot.groupBy({ by: ['airportId', 'month'], where: whereAp }),
  ]);
  const last = new Map(closes.map((c) => [c.airportId, c._max.month!]));
  const out = new Map<number, string>();
  for (const sn of snaps) {
    const lc = last.get(sn.airportId);
    if (!lc || sn.month > lc || monthEnd(sn.month) > upTo) continue;
    if ((out.get(sn.airportId) ?? '') < sn.month) out.set(sn.airportId, sn.month);
  }
  return out;
}

/**
 * Qoldiqlar aeroport x marka x ega kesimida, berilgan kun OXIRIGA.
 * Yopilgan oy snapshot'i bo'lsa — shundan + keyingi operatsiyalar; aks holda boshidan (full=true — doim boshidan).
 */
export async function balances(opts: { airportId?: number | null; upTo?: string; full?: boolean } = {}): Promise<BalanceRow[]> {
  const upTo = opts.upTo ?? today();
  const whereAp = opts.airportId ? { airportId: opts.airportId } : {};
  const cut = opts.full ? new Map<number, string>() : await snapshotCutoffs(opts.airportId, upTo);
  const byMonth = new Map<string, number[]>();
  for (const [ap, m] of cut) byMonth.set(m, [...(byMonth.get(m) ?? []), ap]);
  // Snapshot'i yo'q aeroportlar — boshidan. Aniq ro'yxat (notIn emas): hammasi yopilgan bo'lsa so'rov umuman bo'lmaydi
  const rest = opts.airportId ? (cut.has(opts.airportId) ? [] : [opts.airportId])
    : (await prisma.airport.findMany({ select: { id: true } })).map((a) => a.id).filter((id) => !cut.has(id));
  const fullWhere = rest.length ? { airportId: { in: rest } } : null;
  const sumOps = (where: object) => prisma.operation.groupBy({
    by: ['airportId', 'gradeId', 'ownerId', 'type'], where: { ...where, status: { in: [...COUNTED] } }, _sum: { massKg: true },
  });
  const [openings, fullSums, parts] = await Promise.all([
    prisma.openingBalance.findMany({ where: whereAp }),
    fullWhere ? sumOps({ ...fullWhere, day: { lte: D(upTo) } }) : Promise.resolve([]),
    Promise.all([...byMonth].map(async ([m, aps]) => ({
      snaps: await prisma.balanceSnapshot.findMany({ where: { month: m, airportId: { in: aps } } }),
      sums: await sumOps({ airportId: { in: aps }, day: { gt: D(monthEnd(m)), lte: D(upTo) } }),
    }))),
  ]);
  const map = new Map<string, BalanceRow>();
  const get = (k: BalanceKey) => {
    const key = `${k.airportId}:${k.gradeId}:${k.ownerId}`;
    let r = map.get(key);
    if (!r) { r = { airportId: k.airportId, gradeId: k.gradeId, ownerId: k.ownerId, massKg: 0 }; map.set(key, r); }
    return r;
  };
  for (const o of openings) {
    const m = cut.get(o.airportId);
    // snapshot'ga kirgan boshlang'ich qoldiq qayta qo'shilmaydi
    if (iso(o.asOf) <= upTo && (!m || iso(o.asOf) > monthEnd(m))) get(o).massKg += o.massKg;
  }
  for (const s of fullSums) get(s).massKg += OP_SIGN[s.type as OpType] * (s._sum.massKg ?? 0);
  for (const part of parts) {
    for (const sn of part.snaps) get(sn).massKg += sn.massKg;
    for (const s of part.sums) get(s).massKg += OP_SIGN[s.type as OpType] * (s._sum.massKg ?? 0);
  }
  return [...map.values()];
}

export interface AirportSupply {
  airportId: number; code: string; name: string;
  totalKg: number; reservedKg: number; consumption30dKg: number;
  supply: SupplyResult;
}

/** Har bir aeroport bo'yicha ta'minlanganlik (TS-1 + Jet A-1 birga, 4-rasm kabi) */
export async function airportSupply(airportId?: number | null): Promise<AirportSupply[]> {
  const t = today();
  const window = { gte: D(addDays(t, -30)), lt: D(t) };
  const [airports, bal, owners, tanks, cons, hist] = await Promise.all([
    prisma.airport.findMany({ where: { kind: 'AIRPORT', active: true, ...(airportId ? { id: airportId } : {}) }, orderBy: { id: 'asc' } }),
    balances({ airportId }),
    prisma.owner.findMany(),
    prisma.tank.findMany({ where: { inService: true, ...(airportId ? { airportId } : {}) } }),
    prisma.operation.groupBy({
      by: ['airportId'],
      where: { type: 'REFUEL', status: { in: [...COUNTED] }, day: window, ...(airportId ? { airportId } : {}) },
      _sum: { massKg: true },
    }),
    // Ishga tushirishdan oldingi sarf (ko'chirilgan tarix) — 30 kunlik oyna go-live'dan oldinga tushsa
    prisma.consumptionHistory.groupBy({ by: ['airportId'], where: { day: window, ...(airportId ? { airportId } : {}) }, _sum: { massKg: true } }),
  ]);
  const reservedOwners = new Set(owners.filter((o) => o.excludeFromSupply).map((o) => o.id));
  return airports.map((a) => {
    const rows = bal.filter((b) => b.airportId === a.id);
    const totalKg = rows.reduce((s, r) => s + r.massKg, 0);
    const reservedKg = rows.filter((r) => reservedOwners.has(r.ownerId)).reduce((s, r) => s + Math.max(0, r.massKg), 0);
    const consumption30dKg = (cons.find((c) => c.airportId === a.id)?._sum.massKg ?? 0) + (hist.find((c) => c.airportId === a.id)?._sum.massKg ?? 0);
    return { airportId: a.id, code: a.code, name: a.nameUz, totalKg, reservedKg, consumption30dKg,
      supply: supplyDays({ totalKg, reservedKg, consumption30dKg }) };
  });
}

/** Berilgan sanada amal qiluvchi stavka (eng oxirgi validFrom <= sana) */
export async function rateOn(key: string, day = today()): Promise<number> {
  const tt = await getTT();
  const r = await prisma.rate.findFirst({ where: { key, validFrom: { lte: D(day) } }, orderBy: { validFrom: 'desc' } });
  if (!r) throw new Error(tt("Ставка топилмади: {0}", key));
  return Number(r.value);
}

export async function usdRateOn(day = today()): Promise<number> {
  const tt = await getTT();
  const r = await prisma.exchangeRate.findFirst({ where: { currency: 'USD', date: { lte: D(day) } }, orderBy: { date: 'desc' } });
  if (!r) throw new Error(tt("МБ курси топилмади"));
  return Number(r.rate);
}

export async function costRatesOn(day = today()): Promise<CostRates> {
  const [usdRate, vatPct, birja, station, im74, im40, exciseUzs, extraDutyPct, extraDutyMinUsd] = await Promise.all([
    usdRateOn(day), rateOn('VAT_PCT', day), rateOn('BIRJA', day), rateOn('STATION', day), rateOn('IM74', day),
    rateOn('IM40', day), rateOn('EXCISE_UZS', day), rateOn('EXTRA_DUTY_PCT', day), rateOn('EXTRA_DUTY_MIN_USD', day),
  ]);
  return { usdRate, vatPct, birja, station, im74, im40, exciseUzs, extraDutyPct, extraDutyMinUsd };
}

/** T/Y tarifi: stansiya -> aeroport, sanada amal qiluvchi oxirgi qator */
export async function railTariffOn(fromStation: string, airportId: number, day = today()) {
  const r = await prisma.railTariff.findFirst({ where: { fromStation, airportId, validFrom: { lte: D(day) } }, orderBy: { validFrom: 'desc' } });
  return r ? { usdPerTon: Number(r.usdPerTon), transitDays: r.transitDays } : null;
}

/** Sotuv narxi: avval marka+aeroport, keyin faqat marka bo'yicha */
export async function salePriceFor(gradeId: number, airportId: number, day = today()): Promise<number | null> {
  const p = await prisma.salePrice.findFirst({
    where: { gradeId, airlineId: null, validFrom: { lte: D(day) }, OR: [{ airportId }, { airportId: null }] },
    orderBy: [{ airportId: { sort: 'asc', nulls: 'last' } }, { validFrom: 'desc' }],
  });
  return p ? Number(p.usdPerTon) : null;
}

/** Aeroportning oxirgi yopilgan oyi (qayta ochilganlar hisobga olinmaydi) */
export async function lastClosedMonth(airportId: number): Promise<string | null> {
  const c = await prisma.monthClose.findFirst({ where: { airportId, reopenReason: null }, orderBy: { month: 'desc' } });
  return c?.month ?? null;
}

/** Davr yopilgan: shu oy va undan oldingi barcha oylar oxirgi yopilgan oygacha qulflangan */
export async function monthClosed(airportId: number, day: string): Promise<boolean> {
  const last = await lastClosedMonth(airportId);
  return !!last && day.slice(0, 7) <= last;
}

export async function audit(userId: number, entity: string, entityId: string | number, action: string, after?: unknown, before?: unknown) {
  await prisma.auditLog.create({
    data: { userId, entity, entityId: String(entityId), action, after: after as object ?? undefined, before: before as object ?? undefined },
  });
}
