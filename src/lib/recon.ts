// Akt-sverka va qarzdorlik (TZ 2.6, 3-band)
import ExcelJS from 'exceljs';
import { prisma } from './prisma';
import { COUNTED, D, iso } from './queries';
import { getTT } from '@/lib/i18n/server';

/** Yoqilg'i qarzlari: berilgan − qaytarilgan, aeroport x marka x (bizning ega -> kontragent) */
export async function loanDebts(airportId?: number | null) {
  const rows = await prisma.operation.groupBy({
    by: ['airportId', 'gradeId', 'ownerId', 'counterOwnerId', 'type'],
    where: { type: { in: ['LOAN_OUT', 'LOAN_RETURN_IN'] }, status: { in: [...COUNTED] }, ...(airportId ? { airportId } : {}) },
    _sum: { massKg: true },
    _max: { day: true },
  });
  const map = new Map<string, { airportId: number; gradeId: number; ownerId: number; counterOwnerId: number; given: number; returned: number; last: Date | null }>();
  for (const r of rows) {
    const k = `${r.airportId}:${r.gradeId}:${r.ownerId}:${r.counterOwnerId}`;
    const e = map.get(k) ?? { airportId: r.airportId, gradeId: r.gradeId, ownerId: r.ownerId, counterOwnerId: r.counterOwnerId ?? 0, given: 0, returned: 0, last: null };
    if (r.type === 'LOAN_OUT') e.given += r._sum.massKg ?? 0; else e.returned += r._sum.massKg ?? 0;
    if (r._max.day && (!e.last || r._max.day > e.last)) e.last = r._max.day;
    map.set(k, e);
  }
  return [...map.values()].map((e) => ({ ...e, balance: e.given - e.returned }));
}

/** Perebroska solishtiruvi: A dan B ga "ketdi" va B da A dan "keldi" yig'indilari, davr bo'yicha */
export async function transferRecon(from: string, to: string) {
  const rows = await prisma.operation.groupBy({
    by: ['airportId', 'counterAirportId', 'gradeId', 'type'],
    where: { type: { in: ['TRANSFER_OUT', 'TRANSFER_IN'] }, status: { in: [...COUNTED] }, day: { gte: D(from), lte: D(to) } },
    _sum: { massKg: true },
  });
  const map = new Map<string, { fromId: number; toId: number; gradeId: number; out: number; in: number }>();
  for (const r of rows) {
    const [fromId, toId] = r.type === 'TRANSFER_OUT' ? [r.airportId, r.counterAirportId ?? 0] : [r.counterAirportId ?? 0, r.airportId];
    const k = `${fromId}:${toId}:${r.gradeId}`;
    const e = map.get(k) ?? { fromId, toId, gradeId: r.gradeId, out: 0, in: 0 };
    if (r.type === 'TRANSFER_OUT') e.out += r._sum.massKg ?? 0; else e.in += r._sum.massKg ?? 0;
    map.set(k, e);
  }
  return [...map.values()].map((e) => ({ ...e, diff: e.out - e.in }));
}

/** Aviakompaniya bilan akt-sverka: davrdagi barcha zapravkalar */
export async function airlineStatement(airlineId: number, from: string, to: string, airportId?: number | null) {
  const ops = await prisma.operation.findMany({
    where: { airlineId, type: 'REFUEL', status: { in: [...COUNTED] }, day: { gte: D(from), lte: D(to) }, ...(airportId ? { airportId } : {}) },
    include: { airport: true, grade: true },
    orderBy: [{ day: 'asc' }, { at: 'asc' }],
  });
  const totals = new Map<string, { airport: string; grade: string; count: number; volumeL: number; massKg: number }>();
  for (const o of ops) {
    const k = `${o.airport.nameUz}|${o.grade.name}`;
    const t = totals.get(k) ?? { airport: o.airport.nameUz, grade: o.grade.name, count: 0, volumeL: 0, massKg: 0 };
    t.count++; t.volumeL += o.volumeL ?? 0; t.massKg += o.massKg;
    totals.set(k, t);
  }
  return {
    rows: ops.map((o) => ({ day: iso(o.day), airport: o.airport.nameUz, grade: o.grade.name, docNo: o.docNo, aircraft: o.aircraft, volumeL: o.volumeL, density: o.densityKgM3 ? Number(o.densityKgM3) : null, massKg: o.massKg, approved: o.status === 'APPROVED' })),
    totals: [...totals.values()],
  };
}

export async function airlineStatementXlsx(airline: string, from: string, to: string, st: Awaited<ReturnType<typeof airlineStatement>>) {
  const tt = await getTT();
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet(tt("Акт-сверка"));
  ws.addRow([tt("Акт-сверка: AO «Uzbekistan Airports» — {0}", airline)]).font = { bold: true, size: 13 };
  ws.addRow([tt("Давр: {0} — {1}. Барча масса кг да.", from, to)]);
  ws.addRow([]);
  const h = ws.addRow([tt("Сана"), tt("Аэропорт"), tt("Марка"), tt("Ордер"), tt("ВС / борт"), tt("Ҳажм, л"), tt("Зичлик"), tt("Масса, кг"), tt("Ҳолат")]);
  h.eachCell((c) => { c.font = { bold: true, color: { argb: 'FFFFFFFF' } }; c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E3A5F' } }; });
  for (const r of st.rows) ws.addRow([r.day, tt(r.airport), tt(r.grade), r.docNo, r.aircraft, r.volumeL, r.density, r.massKg, r.approved ? tt("тасдиқланган") : tt("тасдиқланмаган")]);
  ws.addRow([]);
  ws.addRow([tt("Жами"), '', '', '', '', '', '', st.rows.reduce((a, r) => a + r.massKg, 0)]).font = { bold: true };
  for (const t of st.totals) ws.addRow(['', tt(t.airport), tt(t.grade), tt("{0} та", t.count), '', t.volumeL, '', t.massKg]);
  ws.addRow([]);
  ws.addRow([tt("Етказиб берувчи: ______________________"), '', '', '', '', tt("Харидор: ______________________")]);
  ws.columns.forEach((c, i) => { c.width = [12, 14, 10, 18, 16, 12, 9, 12, 15][i] ?? 12; if (i === 5 || i === 7) c.numFmt = '# ##0'; });
  return Buffer.from(await wb.xlsx.writeBuffer());
}
