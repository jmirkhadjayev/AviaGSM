// Rezervuar kalibrovka jadvali: joriy jadval yoki namunali shablon (Excel)
import { NextResponse, type NextRequest } from 'next/server';
import { getSession, isScoped } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { calibrationOf, calibrationXlsx } from '@/lib/calibration';
import { getTT } from '@/lib/i18n/server';

export async function GET(req: NextRequest) {
  const s = await getSession();
  if (!s) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  const tank = await prisma.tank.findUnique({ where: { id: Number(req.nextUrl.searchParams.get('tank')) || 0 }, include: { airport: true } });
  if (!tank || (isScoped(s) && tank.airportId !== s.airportId)) return NextResponse.json({ error: 'not found' }, { status: 404 });
  const buf = await calibrationXlsx(tank.code, await calibrationOf(tank.id), await getTT());
  return new NextResponse(new Uint8Array(buf), {
    headers: {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="kalibrovka-${tank.airport.code}-${tank.id}.xlsx"`,
    },
  });
}
