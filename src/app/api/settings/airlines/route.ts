// Aviakompaniyalar ro'yxati Excel'da (faqat admin): tahrirlab, «Справочниклар» orqali qayta yuklanadi
import { NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { airlinesXlsx } from '@/lib/airlines';
import { getTT } from '@/lib/i18n/server';

export async function GET() {
  const s = await getSession();
  if (!s) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  if (s.role !== 'ADMIN') return NextResponse.json({ error: 'forbidden' }, { status: 403 });
  const buf = await airlinesXlsx(await getTT());
  return new NextResponse(new Uint8Array(buf), {
    headers: {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': 'attachment; filename="aviakompaniyalar.xlsx"',
    },
  });
}
