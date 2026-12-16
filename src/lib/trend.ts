// Panel trendi: kun oxiridagi jami qoldiq va kunlik sarf (zapravka) — oxirgi N kun, kechagi kungacha (bugun hali to'liq emas).
import { prisma } from './prisma';
import { D, iso, today, balances, COUNTED } from './queries';
import { OP_SIGN, type OpType } from './domain/balance';

const addDays = (s: string, n: number) => { const d = D(s); d.setUTCDate(d.getUTCDate() + n); return iso(d); };

export interface TrendPoint { day: string; balanceKg: number | null; refuelKg: number }

export async function dailyTrend(airportId: number | null, days: number): Promise<TrendPoint[]> {
  const t = today();
  const last = addDays(t, -1), first = addDays(t, -days);
  const aps = (await prisma.airport.findMany({ where: { kind: 'AIRPORT', active: true, ...(airportId ? { id: airportId } : {}) }, select: { id: true } })).map((a) => a.id);
  const inAps = { airportId: { in: aps } };
  const [bal, ops, hist] = await Promise.all([
    balances({ airportId, upTo: last }),
    prisma.operation.groupBy({ by: ['day', 'type'], where: { ...inAps, status: { in: [...COUNTED] }, day: { gte: D(first), lte: D(last) } }, _sum: { massKg: true } }),
    prisma.consumptionHistory.groupBy({ by: ['day'], where: { ...inAps, day: { gte: D(first), lte: D(last) } }, _sum: { massKg: true } }),
  ]);
  const net = new Map<string, number>(), refuel = new Map<string, number>();
  for (const o of ops) {
    const d = iso(o.day), m = o._sum.massKg ?? 0;
    net.set(d, (net.get(d) ?? 0) + OP_SIGN[o.type as OpType] * m);
    if (o.type === 'REFUEL') refuel.set(d, (refuel.get(d) ?? 0) + m);
  }
  for (const h of hist) { const d = iso(h.day); refuel.set(d, (refuel.get(d) ?? 0) + (h._sum.massKg ?? 0)); }
  // Kecha oxiridagi qoldiqdan orqaga: oldingi kun oxiri = shu kun oxiri − shu kun harakati.
  // Ochilish qoldig'i (ishga tushirish) kunidan oldin qoldiq ko'rsatilmaydi.
  const openings = await prisma.openingBalance.findMany({ where: inAps, select: { asOf: true } });
  const goLive = openings.length ? openings.map((o) => iso(o.asOf)).sort()[0] : first;
  let b = bal.filter((r) => aps.includes(r.airportId)).reduce((s, r) => s + r.massKg, 0);
  const out: TrendPoint[] = [];
  for (let d = last; d >= first; d = addDays(d, -1)) {
    out.push({ day: d, balanceKg: d >= goLive ? b : null, refuelKg: refuel.get(d) ?? 0 });
    b -= net.get(d) ?? 0;
  }
  return out.reverse();
}
