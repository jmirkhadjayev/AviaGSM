// Markaziy bank (cbu.uz) kunlik USD kursi. Qo'lda kiritilgan (MANUAL) kurs ustidan yozilmaydi.
import { prisma } from './prisma';
import { D, today } from './queries';
import { getTT } from '@/lib/i18n/server';

export interface CbuResult { date: string; rate: number; saved: boolean; reason?: string }

export async function syncCbuUsd(day = today()): Promise<CbuResult> {
  const tt = await getTT();
  const url = `https://cbu.uz/uz/arkhiv-kursov-valyut/json/USD/${day}/`;
  const r = await fetch(url, { signal: AbortSignal.timeout(10_000), headers: { Accept: 'application/json', 'User-Agent': 'AviaGMS/1.0' } });
  if (!r.ok) throw new Error(`CBU javobi ${r.status}`);
  const data = (await r.json()) as { Ccy: string; Rate: string; Date: string }[];
  const row = Array.isArray(data) ? data.find((x) => x.Ccy === 'USD') : null;
  if (!row) throw new Error('CBU javobida USD yo\'q');
  const rate = Number(row.Rate);
  const m = row.Date.match(/^(\d{2})\.(\d{2})\.(\d{4})$/);
  if (!m || !(rate > 1000 && rate < 100000)) throw new Error(`CBU javobi kutilmagan: ${row.Date} ${row.Rate}`);
  const date = `${m[3]}-${m[2]}-${m[1]}`;
  const existing = await prisma.exchangeRate.findUnique({ where: { date_currency: { date: D(date), currency: 'USD' } } });
  if (existing?.source === 'MANUAL') return { date, rate, saved: false, reason: tt("бу кун учун қўлда киритилган курс бор") };
  await prisma.exchangeRate.upsert({
    where: { date_currency: { date: D(date), currency: 'USD' } },
    create: { date: D(date), rate, source: 'CBU' },
    update: { rate, source: 'CBU' },
  });
  return { date, rate, saved: true };
}
