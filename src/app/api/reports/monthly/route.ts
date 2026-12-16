import { NextResponse, type NextRequest } from 'next/server';
import { getSession, isScoped } from '@/lib/auth';
import { monthlyReport, monthlyXlsx } from '@/lib/monthly';

export async function GET(req: NextRequest) {
  const s = await getSession();
  if (!s || !['ADMIN', 'ACCOUNTANT', 'MANAGEMENT', 'AIRPORT_HEAD', 'LOGISTICS'].includes(s.role)) return NextResponse.json({ error: 'forbidden' }, { status: 403 });
  const p = req.nextUrl.searchParams;
  const airportId = isScoped(s) ? s.airportId! : Number(p.get('ap'));
  const month = p.get('m') ?? '';
  if (!airportId || !/^\d{4}-\d{2}$/.test(month)) return NextResponse.json({ error: 'bad params' }, { status: 400 });
  const r = await monthlyReport(airportId, Number(p.get('g')), Number(p.get('o')), month);
  const buf = await monthlyXlsx(r);
  const name = `moddiy-hisobot-${month}.xlsx`;
  return new NextResponse(new Uint8Array(buf), {
    headers: {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="${name}"`,
    },
  });
}
