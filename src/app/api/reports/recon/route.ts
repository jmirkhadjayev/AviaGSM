import { NextResponse, type NextRequest } from 'next/server';
import { getSession, isScoped } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { airlineStatement, airlineStatementXlsx } from '@/lib/recon';

export async function GET(req: NextRequest) {
  const s = await getSession();
  if (!s || !['ADMIN', 'ACCOUNTANT', 'MANAGEMENT', 'COMMERCE'].includes(s.role)) return NextResponse.json({ error: 'forbidden' }, { status: 403 });
  const p = req.nextUrl.searchParams;
  const from = p.get('from') ?? '', to = p.get('to') ?? '';
  const airline = await prisma.airline.findUnique({ where: { id: Number(p.get('al')) || 0 } });
  if (!airline || !/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to)) return NextResponse.json({ error: 'bad params' }, { status: 400 });
  const ap = isScoped(s) ? s.airportId : Number(p.get('ap')) || null;
  const buf = await airlineStatementXlsx(airline.name, from, to, await airlineStatement(airline.id, from, to, ap));
  return new NextResponse(new Uint8Array(buf), {
    headers: { 'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'Content-Disposition': `attachment; filename="akt-sverka-${airline.code}-${from}-${to}.xlsx"` },
  });
}
