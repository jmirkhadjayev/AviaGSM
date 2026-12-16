// Ta'minot rejasi: aeroport x marka bo'yicha ma'lumot yig'ish (hisob — domain/plan.ts)
import ExcelJS from 'exceljs';
import { prisma } from './prisma';
import { D, COUNTED, today, addDays, iso, balances } from './queries';
import { planSupply, type PlanResult } from './domain/plan';
import type { TT } from './i18n/core';

export interface PlanRow extends PlanResult {
  airportId: number; airport: string; gradeId: number; grade: string;
  usableKg: number; avgDailyKg: number; freeKg: number; transitWagons: number; leadDays: number;
}

export const PLAN_DEFAULTS = { targetDays: 15, wagonT: 60 };

const daysBetween = (a: string, b: string) => Math.round((D(b).getTime() - D(a).getTime()) / 86_400_000);

export async function supplyPlan(opts: { targetDays: number; wagonT: number }): Promise<PlanRow[]> {
  const t = today();
  const window = { gte: D(addDays(t, -30)), lt: D(t) };
  const [airports, grades, tanks, bal, owners, cons, hist, wagons, rails] = await Promise.all([
    prisma.airport.findMany({ where: { kind: 'AIRPORT', active: true }, orderBy: { id: 'asc' } }),
    prisma.fuelGrade.findMany({ orderBy: { id: 'asc' } }),
    prisma.tank.findMany({ where: { inService: true } }),
    balances(),
    prisma.owner.findMany(),
    prisma.operation.groupBy({ by: ['airportId', 'gradeId'], where: { type: 'REFUEL', status: { in: [...COUNTED] }, day: window }, _sum: { massKg: true } }),
    prisma.consumptionHistory.groupBy({ by: ['airportId', 'gradeId'], where: { day: window }, _sum: { massKg: true } }),
    prisma.wagon.findMany({ where: { status: { in: ['IN_TRANSIT', 'ARRIVED', 'UNLOADING'] } }, include: { batch: { include: { contract: true } } } }),
    prisma.railTariff.findMany({ where: { validFrom: { lte: D(t) } }, orderBy: { validFrom: 'desc' } }),
  ]);
  const reserved = new Set(owners.filter((o) => o.excludeFromSupply).map((o) => o.id));
  const rows: PlanRow[] = [];
  for (const a of airports) {
    // Yetkazish muddati: shu aeroportga amaldagi T/Y tariflari bo'yicha o'rtacha yo'l kunlari + 1 zaxira kun
    const latest = new Map<string, number>();
    for (const r of rails) if (r.airportId === a.id && !latest.has(r.fromStation)) latest.set(r.fromStation, r.transitDays);
    const lead = latest.size ? Math.ceil([...latest.values()].reduce((s, x) => s + x, 0) / latest.size) + 1 : 7;
    const gradeIds = [...new Set(tanks.filter((x) => x.airportId === a.id && x.gradeId !== null).map((x) => x.gradeId!))];
    for (const g of gradeIds) {
      const gt = tanks.filter((x) => x.airportId === a.id && x.gradeId === g);
      const rowsBal = bal.filter((b) => b.airportId === a.id && b.gradeId === g);
      const totalKg = rowsBal.reduce((s, b) => s + b.massKg, 0);
      const reservedKg = rowsBal.filter((b) => reserved.has(b.ownerId)).reduce((s, b) => s + Math.max(0, b.massKg), 0);
      // qoldiq texnologik qoldiqsiz yuritiladi — qayta ayirilmaydi (supply.ts izohiga qarang)
      const usableKg = Math.max(0, totalKg - reservedKg);
      const freeKg = Math.max(0, gt.reduce((s, x) => s + x.capacityKg - x.techKg, 0) - totalKg);
      const consumed = (cons.find((c) => c.airportId === a.id && c.gradeId === g)?._sum.massKg ?? 0) + (hist.find((c) => c.airportId === a.id && c.gradeId === g)?._sum.massKg ?? 0);
      const avgDailyKg = consumed / 30;
      const tw = wagons.filter((w) => w.airportId === a.id && w.batch.contract.gradeId === g);
      const transit = tw.map((w) => ({ day: w.status === 'IN_TRANSIT' ? daysBetween(t, iso(w.expectedAt)) : 0, kg: w.enaklWeightKg }));
      const r = planSupply({ usableKg, avgDailyKg, freeKg, transit, targetDays: opts.targetDays, leadDays: lead, wagonKg: opts.wagonT * 1000 });
      rows.push({ ...r, airportId: a.id, airport: a.nameUz, gradeId: g, grade: grades.find((x) => x.id === g)?.name ?? '', usableKg, avgDailyKg, freeKg, transitWagons: tw.length, leadDays: lead });
    }
  }
  const order = { RED: 0, YELLOW: 1, GREEN: 2, NONE: 3 };
  return rows.sort((x, y) => order[x.level] - order[y.level] || (x.daysNow ?? 1e9) - (y.daysNow ?? 1e9));
}

export const stockoutDate = (r: PlanRow) => (r.stockoutDay === null ? null : addDays(today(), r.stockoutDay));

export async function supplyPlanXlsx(rows: PlanRow[], opts: { targetDays: number; wagonT: number }, tt: TT): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet(tt("Таъминот режаси"));
  ws.addRow([tt("Таъминот режаси, {0}. Мақсад: {1} кунлик заҳира, вагон {2} т", today(), opts.targetDays, opts.wagonT)]).font = { bold: true, size: 13 };
  ws.addRow([]);
  const h = ws.addRow([tt("Аэропорт"), tt("Марка"), tt("Ишлатиш мумкин, т"), tt("Кунлик сарф, т"), tt("Таъминланганлик, кун"), tt("Йўлда, т"), tt("Йўлда, вагон"), tt("Бўш жой, т"),
    tt("Тугаш санаси (йўлдагини ҳисобга олиб)"), tt("Етказиш, кун"), tt("Керак, т"), tt("Тавсия, т"), tt("Тавсия, вагон"), tt("Изоҳ")]);
  h.font = { bold: true };
  const T = (kg: number) => Math.round(kg / 100) / 10;
  for (const r of rows) {
    ws.addRow([tt(r.airport), tt(r.grade), T(r.usableKg), T(r.avgDailyKg), r.daysNow === null ? null : Math.round(r.daysNow * 10) / 10, T(r.transitKg), r.transitWagons, T(r.freeKg),
      stockoutDate(r) ?? '—', r.leadDays, T(r.needKg), T(r.orderKg), r.wagons, r.spaceLimited ? tt("Резервуарда жой етмайди") : '']);
  }
  ws.columns.forEach((c, i) => { c.width = i < 2 ? 16 : 14; });
  return Buffer.from(await wb.xlsx.writeBuffer());
}
