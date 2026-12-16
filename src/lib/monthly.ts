// Oylik moddiy hisobot (TZ 2.6): oyning har bir kuni bo'yicha harakat, aeroport x marka x mulk egasi.
// Ustunlarda faqat shu oyda yoqilg'i olgan aviakompaniyalar.
import ExcelJS from 'exceljs';
import { prisma } from './prisma';
import { D, COUNTED, iso, today, addDays, balances } from './queries';
import { dailyRows, totalRow, type MovementOp, type OpType, type DayRow } from './domain/balance';
import { getTT } from '@/lib/i18n/server';

export interface MonthlyReport {
  airport: string; grade: string; owner: string; month: string;
  airlines: string[]; rows: DayRow[]; total: DayRow | null;
}

export async function monthlyReport(airportId: number, gradeId: number, ownerId: number, month: string): Promise<MonthlyReport> {
  const from = `${month}-01`;
  const last = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).toISOString().slice(0, 10);
  const to = last < today() ? last : today();
  const [ap, gr, ow, opening, before, ops] = await Promise.all([
    prisma.airport.findUniqueOrThrow({ where: { id: airportId } }),
    prisma.fuelGrade.findUniqueOrThrow({ where: { id: gradeId } }),
    prisma.owner.findUniqueOrThrow({ where: { id: ownerId } }),
    prisma.openingBalance.findUnique({ where: { airportId_gradeId_ownerId: { airportId, gradeId, ownerId } } }),
    // Oy boshidagi qoldiq — snapshot orqali tez (yillar o'tsa ham butun tarix yuklanmaydi)
    balances({ airportId, upTo: addDays(from, -1) }),
    prisma.operation.findMany({
      where: { airportId, gradeId, ownerId, status: { in: [...COUNTED] }, day: { gte: D(from), lte: D(to) } },
      select: { day: true, type: true, massKg: true, airline: { select: { name: true, code: true } } },
    }),
  ]);
  // Ustun — aviakompaniya nomi. Bir xil nomli ikki yozuv bo'lsa (eski ma'lumot), ular birlashmasligi uchun kod qo'shiladi
  const codesOf = new Map<string, Set<string>>();
  for (const o of ops) if (o.airline) (codesOf.get(o.airline.name) ?? codesOf.set(o.airline.name, new Set()).get(o.airline.name)!).add(o.airline.code);
  const key = (a: { name: string; code: string } | null) => (a ? ((codesOf.get(a.name)?.size ?? 0) > 1 ? `${a.name} (${a.code})` : a.name) : null);
  const mv: MovementOp[] = ops.map((o) => ({ day: iso(o.day), type: o.type as OpType, massKg: o.massKg, airlineKey: key(o.airline) }));
  // Boshlang'ich qoldiq shu oy ichida (ishga tushirish kuni) bo'lsa — oy boshiga qo'shiladi (avvalgidek)
  const start = (before.find((b) => b.gradeId === gradeId && b.ownerId === ownerId)?.massKg ?? 0)
    + (opening && iso(opening.asOf) >= from ? opening.massKg : 0);
  const rows = from <= to ? dailyRows(start, mv, from, to) : [];
  const total = totalRow(rows);
  const airlines = Object.keys(total?.refuelByAirline ?? {}).sort((a, b) => (total!.refuelByAirline[b] - total!.refuelByAirline[a]));
  return { airport: ap.nameUz, grade: gr.name, owner: ow.name, month, airlines, rows, total };
}

export function monthlyColumns(r: MonthlyReport) {
  return [
    { h: 'Кун боши', v: (x: DayRow) => x.start },
    { h: 'Слив', v: (x: DayRow) => x.drain },
    { h: 'Переброска +', v: (x: DayRow) => x.transferIn },
    { h: 'Қарз қайтди', v: (x: DayRow) => x.loanReturn },
    ...r.airlines.map((a) => ({ h: a, v: (x: DayRow) => x.refuelByAirline[a] ?? 0 })),
    { h: 'Переброска −', v: (x: DayRow) => x.transferOut },
    { h: 'Қарзга берилди', v: (x: DayRow) => x.loanOut },
    { h: 'Табиий кам.', v: (x: DayRow) => x.naturalLoss },
    { h: 'Инвентаризация ±', v: (x: DayRow) => x.surplus - x.shortage },
    { h: 'Кун охири', v: (x: DayRow) => x.end },
  ];
}

export async function monthlyXlsx(r: MonthlyReport): Promise<Buffer> {
  const tt = await getTT();
  const wb = new ExcelJS.Workbook();
  wb.creator = 'AviaGMS';
  const ws = wb.addWorksheet(`${r.grade} ${r.month}`.slice(0, 31));
  const cols = monthlyColumns(r);
  ws.addRow([tt("Моддий ҳисобот: {0} · {1} · {2} · {3}", tt(r.airport), tt(r.grade), tt(r.owner), r.month)]).font = { bold: true, size: 13 };
  ws.addRow([tt("Барча қийматлар кг да")]).font = { italic: true, color: { argb: 'FF64748B' } };
  const head = ws.addRow([tt("Кун"), ...cols.map((c) => tt(c.h))]);
  head.eachCell((c) => { c.font = { bold: true, color: { argb: 'FFFFFFFF' } }; c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E3A5F' } }; c.alignment = { wrapText: true, vertical: 'middle', horizontal: 'center' }; });
  head.height = 32;
  for (const x of r.rows) ws.addRow([x.day.slice(8), ...cols.map((c) => c.v(x) || null)]);
  if (r.total) {
    const t = ws.addRow([tt("1–{0} кун", r.rows.length), ...cols.map((c) => c.v(r.total!))]);
    t.font = { bold: true };
    t.eachCell((c) => { c.border = { top: { style: 'medium' } }; });
  }
  ws.columns.forEach((c, i) => { c.width = i === 0 ? 9 : 14; if (i > 0) c.numFmt = '# ##0'; });
  ws.views = [{ state: 'frozen', xSplit: 1, ySplit: 3 }];
  return Buffer.from(await wb.xlsx.writeBuffer());
}
