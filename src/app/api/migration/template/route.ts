// Ma'lumot ko'chirish shabloni (qoldiqlar, sarf tarixi, kodlar)
import { NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { migrationTemplate } from '@/lib/migration';

export async function GET() {
  const s = await getSession();
  if (!s || s.role !== 'ADMIN') return NextResponse.json({ error: 'forbidden' }, { status: 403 });
  return new NextResponse(new Uint8Array(await migrationTemplate()), {
    headers: { 'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'Content-Disposition': 'attachment; filename="aviagms-kochirish-shablon.xlsx"' },
  });
}
