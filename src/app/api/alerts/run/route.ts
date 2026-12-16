// Ogohlantirishlarni hisoblab Telegram'ga yuborish. Cron (har 30 daqiqa) yoki admin chaqiradi.
import { NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { dispatchAlerts } from '@/lib/alerts';

export async function POST() {
  const s = await getSession();
  if (!s || s.role !== 'ADMIN') return NextResponse.json({ error: 'forbidden' }, { status: 403 });
  return NextResponse.json(await dispatchAlerts());
}
