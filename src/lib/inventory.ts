// Inventarizatsiya uchun ma'lumot: kun bo'yicha oxirgi o'lchovlar va hisob qoldig'i
import { prisma } from './prisma';
import { addDays, balances } from './queries';
import { inventoryCheck, type InvResult } from './domain/inventory';

/** Toshkent vaqti bo'yicha kun chegaralari (UTC+5) */
const dayRange = (day: string) => ({ gte: new Date(day + 'T00:00:00+05:00'), lt: new Date(addDays(day, 1) + 'T00:00:00+05:00') });

export interface InvTankRow { tankId: number; code: string; techKg: number; measuredKg: number | null; measurementId: number | null; at: Date | null }

export async function inventoryFor(airportId: number, gradeId: number, day: string): Promise<{ tanks: InvTankRow[]; result: InvResult }> {
  const [tanks, ms, bal] = await Promise.all([
    prisma.tank.findMany({ where: { airportId, gradeId, inService: true }, orderBy: { code: 'asc' } }),
    prisma.tankMeasurement.findMany({ where: { airportId, at: dayRange(day) }, orderBy: { at: 'desc' } }),
    balances({ airportId, upTo: day }),
  ]);
  const rows: InvTankRow[] = tanks.map((t) => {
    const m = ms.find((x) => x.tankId === t.id); // kun ichidagi oxirgi o'lchov
    return { tankId: t.id, code: t.code, techKg: t.techKg, measuredKg: m?.massKg ?? null, measurementId: m?.id ?? null, at: m?.at ?? null };
  });
  const bookKg = bal.filter((b) => b.gradeId === gradeId).reduce((s, b) => s + b.massKg, 0);
  return { tanks: rows, result: inventoryCheck(rows, bookKg) };
}

/** Har bir rezervuarning oxirgi o'lchovi (vizual to'liqlik uchun) */
export async function lastMeasurements(airportId: number) {
  const ms = await prisma.tankMeasurement.findMany({ where: { airportId }, orderBy: { at: 'desc' }, take: 200 });
  const last = new Map<number, (typeof ms)[number]>();
  for (const m of ms) if (!last.has(m.tankId)) last.set(m.tankId, m);
  return { last, recent: ms.slice(0, 12) };
}
