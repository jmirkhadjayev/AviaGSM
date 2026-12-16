// Rais uchun svodka (TZ 2.6, 3-hisobot): aeroportlar bo'yicha qoldiq, bo'sh joy, sarf, ta'minlanganlik.
// Amaldagi namunalar (TZ ilovasi) kelgach shakli ularga moslashtiriladi.
import ExcelJS from 'exceljs';
import { NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { airportSupply, today } from '@/lib/queries';
import { getTT } from '@/lib/i18n/server';

export async function GET() {
  const tt = await getTT();
  const s = await getSession();
  if (!s || !['ADMIN', 'MANAGEMENT', 'LOGISTICS'].includes(s.role)) return NextResponse.json({ error: 'forbidden' }, { status: 403 });
  const [rows, tanks, transit] = await Promise.all([
    airportSupply(),
    prisma.tank.findMany({ where: { inService: true } }),
    prisma.wagon.groupBy({ by: ['airportId'], where: { status: { in: ['IN_TRANSIT', 'ARRIVED', 'UNLOADING'] } }, _sum: { enaklWeightKg: true } }),
  ]);
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet(tt("Сводка"));
  ws.addRow([tt("Аэропортлар бўйича қолдиқ ва таъминланганлик, {0}", today())]).font = { bold: true, size: 13 };
  const head = ws.addRow([tt("Аэропорт"), tt("Қолдиқ, тн"), tt("Захира/МО, тн"), tt("Бўш жой, тн"), tt("Йўлда, тн"), tt("Сарф, тн/кун (30 кун)"), tt("Таъминланганлик, кун")]);
  head.eachCell((c) => { c.font = { bold: true, color: { argb: 'FFFFFFFF' } }; c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E3A5F' } }; c.alignment = { wrapText: true }; });
  for (const r of rows) {
    const cap = tanks.filter((t) => t.airportId === r.airportId).reduce((a, t) => a + t.capacityKg - t.techKg, 0);
    const tr = transit.find((t) => t.airportId === r.airportId)?._sum.enaklWeightKg ?? 0;
    const row = ws.addRow([tt(r.name), r.totalKg / 1000, r.reservedKg / 1000, (cap - r.totalKg) / 1000, tr / 1000, r.supply.avgDailyKg / 1000, r.supply.days === null ? null : Math.round(r.supply.days * 10) / 10]);
    const color = r.supply.level === 'RED' ? 'FFFBE9E7' : r.supply.level === 'YELLOW' ? 'FFFDF1E6' : null;
    if (color) row.getCell(7).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: color } };
  }
  ws.columns.forEach((c, i) => { c.width = i === 0 ? 16 : 15; if (i > 0) c.numFmt = '# ##0.0'; });
  const buf = await wb.xlsx.writeBuffer();
  return new NextResponse(new Uint8Array(buf as ArrayBuffer), {
    headers: { 'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'Content-Disposition': `attachment; filename="svodka-${today()}.xlsx"` },
  });
}
