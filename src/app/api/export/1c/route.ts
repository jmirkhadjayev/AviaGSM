// 1C buxgalteriya uchun oylik eksport (API bo'lmaguncha Excel — TZ 3-bo'lim).
// Varaqlar: Harakat (aeroport x marka x ega oylik aylanma), Sarf (aviakompaniyalar bo'yicha), Tannarx (qulflangan partiyalar).
// Ustun nomlari barqaror (lotin kodlar) — 1C dagi yuklash shabloni ularga bog'lanadi.
import ExcelJS from 'exceljs';
import { NextResponse, type NextRequest } from 'next/server';
import { getSession, isScoped } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { COUNTED, D, balances, addDays, audit } from '@/lib/queries';
import { evaluateBatches } from '@/lib/batches';
import { OP_SIGN, type OpType } from '@/lib/domain/balance';

export async function GET(req: NextRequest) {
  const s = await getSession();
  if (!s || !['ADMIN', 'ACCOUNTANT'].includes(s.role)) return NextResponse.json({ error: 'forbidden' }, { status: 403 });
  const m = req.nextUrl.searchParams.get('m') ?? '';
  if (!/^\d{4}-\d{2}$/.test(m)) return NextResponse.json({ error: 'bad month' }, { status: 400 });
  const scope = isScoped(s) ? s.airportId : null;
  const from = `${m}-01`;
  const to = new Date(Date.UTC(Number(m.slice(0, 4)), Number(m.slice(5, 7)), 0)).toISOString().slice(0, 10);

  const [airports, grades, owners, airlines, start, moves, refuels, closes, openings] = await Promise.all([
    prisma.airport.findMany(), prisma.fuelGrade.findMany(), prisma.owner.findMany(), prisma.airline.findMany(),
    balances({ airportId: scope, upTo: addDays(from, -1) }),
    prisma.operation.groupBy({ by: ['airportId', 'gradeId', 'ownerId', 'type'], where: { status: { in: [...COUNTED] }, day: { gte: D(from), lte: D(to) }, ...(scope ? { airportId: scope } : {}) }, _sum: { massKg: true } }),
    prisma.operation.groupBy({ by: ['airportId', 'gradeId', 'ownerId', 'airlineId'], where: { type: 'REFUEL', status: { in: [...COUNTED] }, day: { gte: D(from), lte: D(to) }, ...(scope ? { airportId: scope } : {}) }, _sum: { massKg: true, volumeL: true }, _count: true }),
    prisma.monthClose.findMany({ where: { month: m } }),
    // Ishga tushirish (ma'lumot ko'chirish) qoldiqlari shu oy ichida bo'lsa — alohida ustun
    prisma.openingBalance.findMany({ where: { asOf: { gte: D(from), lte: D(to) }, ...(scope ? { airportId: scope } : {}) } }),
  ]);
  const code = { ap: (id: number) => airports.find((a) => a.id === id)!.code, gr: (id: number) => grades.find((g) => g.id === id)!.code, ow: (id: number) => owners.find((o) => o.id === id)!.code };

  const wb = new ExcelJS.Workbook();
  wb.creator = 'AviaGMS';
  const head = (ws: ExcelJS.Worksheet, cols: string[]) => { const r = ws.addRow(cols); r.font = { bold: true }; ws.columns.forEach((c) => { c.width = 14; }); };

  // 1. Harakat
  const mv = wb.addWorksheet('Harakat');
  const TYPES: OpType[] = ['DRAIN', 'TRANSFER_IN', 'LOAN_RETURN_IN', 'INVENTORY_SURPLUS', 'REFUEL', 'TRANSFER_OUT', 'LOAN_OUT', 'NATURAL_LOSS', 'INVENTORY_SHORTAGE'];
  head(mv, ['PERIOD', 'AIRPORT', 'GRADE', 'OWNER', 'START_KG', 'OPENING_KG', ...TYPES.map((t) => `${t}_KG`), 'END_KG', 'MONTH_CLOSED']);
  const keys = new Set([...start.map((b) => `${b.airportId}:${b.gradeId}:${b.ownerId}`), ...moves.map((x) => `${x.airportId}:${x.gradeId}:${x.ownerId}`)]);
  for (const k of [...keys].sort()) {
    const [a, g, o] = k.split(':').map(Number);
    const st = start.find((b) => b.airportId === a && b.gradeId === g && b.ownerId === o)?.massKg ?? 0;
    const byType = TYPES.map((t) => moves.find((x) => x.airportId === a && x.gradeId === g && x.ownerId === o && x.type === t)?._sum.massKg ?? 0);
    const op = openings.find((b) => b.airportId === a && b.gradeId === g && b.ownerId === o)?.massKg ?? 0;
    if (st === 0 && op === 0 && byType.every((v) => v === 0)) continue;
    const end = st + op + byType.reduce((acc, v, i) => acc + OP_SIGN[TYPES[i]] * v, 0);
    const closed = closes.some((c) => c.airportId === a && !c.reopenReason);
    mv.addRow([m, code.ap(a), code.gr(g), code.ow(o), st, op, ...byType, end, closed ? 'Y' : 'N']);
  }

  // 2. Sarf
  const rf = wb.addWorksheet('Sarf');
  head(rf, ['PERIOD', 'AIRPORT', 'GRADE', 'OWNER', 'AIRLINE_CODE', 'AIRLINE_NAME', 'COUNT', 'VOLUME_L', 'MASS_KG']);
  for (const r of refuels) {
    const al = airlines.find((x) => x.id === r.airlineId);
    rf.addRow([m, code.ap(r.airportId), code.gr(r.gradeId), code.ow(r.ownerId), al?.code ?? '', al?.name ?? '', r._count, r._sum.volumeL ?? 0, r._sum.massKg ?? 0]);
  }

  // 3. Tannarx (faqat qulflangan fakt)
  const cs = wb.addWorksheet('Tannarx');
  head(cs, ['BATCH', 'CONTRACT', 'SUPPLIER', 'GRADE', 'AIRPORT', 'COST_USD_T', 'COST_UZS_T', 'USD_RATE', ...['base', 'birja', 'rail', 'station', 'im', 'excise', 'extraDuty'].map((k) => `${k.toUpperCase()}_USD`)]);
  for (const b of (await evaluateBatches()).filter((x) => x.locked && x.fact && (!scope || x.airportId === scope))) {
    cs.addRow([b.code, b.contract, b.supplier, b.grade, b.airport, b.fact!.totalUsd, b.fact!.totalUzs, b.factInput!.rates.usdRate, ...b.fact!.lines.map((l) => l.usd)]);
  }

  await audit(s.uid, 'Export1C', m, 'EXPORT', { scope });
  const buf = await wb.xlsx.writeBuffer();
  return new NextResponse(new Uint8Array(buf as ArrayBuffer), {
    headers: { 'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'Content-Disposition': `attachment; filename="aviagms-1c-${m}.xlsx"` },
  });
}
