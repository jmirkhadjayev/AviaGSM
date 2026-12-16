// Kunlik operatsiyalar importi uchun shablon (aeroportning rezervuarlari va spravochniklari bilan)
import { NextResponse, type NextRequest } from 'next/server';
import { getSession, isScoped } from '@/lib/auth';
import { can } from '@/lib/roles';
import { prisma } from '@/lib/prisma';
import { opTemplateXlsx } from '@/lib/opimport';
import { getTT } from '@/lib/i18n/server';

export async function GET(req: NextRequest) {
  const tt = await getTT();
  const s = await getSession();
  if (!s || !can.enterOps(s.role)) return NextResponse.json({ error: 'forbidden' }, { status: 403 });
  const airportId = isScoped(s) ? s.airportId! : Number(req.nextUrl.searchParams.get('ap'));
  const ap = airportId ? await prisma.airport.findUnique({ where: { id: airportId } }) : null;
  if (!ap) return NextResponse.json({ error: 'bad params' }, { status: 400 });
  const buf = await opTemplateXlsx(ap.id, tt);
  return new NextResponse(new Uint8Array(buf), {
    headers: {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="operatsiyalar-shablon-${ap.code}.xlsx"`,
    },
  });
}
