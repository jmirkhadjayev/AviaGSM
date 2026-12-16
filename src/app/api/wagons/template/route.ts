// E-nakl importi uchun bo'sh shablon
import ExcelJS from 'exceljs';
import { NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { getTT } from '@/lib/i18n/server';

export async function GET() {
  const tt = await getTT();
  const s = await getSession();
  if (!s || !['ADMIN', 'LOGISTICS'].includes(s.role)) return NextResponse.json({ error: 'forbidden' }, { status: 403 });
  const batches = await prisma.batch.findMany({ where: { contract: { closed: false } }, select: { code: true } });
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet(tt("Вагонлар"));
  ws.addRow([tt("Вагон"), 'E-nakl', tt("Вазн, кг"), tt("Жўнатилган сана"), tt("Партия"), tt("СТ-1")]).font = { bold: true };
  ws.addRow(['74125530', 'EN-881204', 58200, '09.12.2026', batches[0]?.code ?? '', tt("йўқ")]);
  ws.columns.forEach((c) => { c.width = 18; });
  const ref = wb.addWorksheet(tt("Партиялар"));
  ref.addRow([tt("Очиқ партиялар коди (5-устунга ёзилади)")]).font = { bold: true };
  for (const b of batches) ref.addRow([b.code]);
  ref.getColumn(1).width = 30;
  const buf = await wb.xlsx.writeBuffer();
  return new NextResponse(new Uint8Array(buf as ArrayBuffer), {
    headers: { 'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'Content-Disposition': 'attachment; filename="enakl-shablon.xlsx"' },
  });
}
