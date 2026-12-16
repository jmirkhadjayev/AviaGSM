// Oddiy (JS'siz ham ishlaydigan) formalar uchun: amal bajariladi va sahifaga ?ok= yoki ?e= xabar bilan qaytiladi.
import { redirect } from 'next/navigation';
import { FormError } from './form';
import { getTT } from '@/lib/i18n/server';

function withMsg(back: string, key: 'ok' | 'e', msg: string) {
  const safe = back.startsWith('/') && !back.startsWith('//') ? back : '/';
  const u = new URL(safe, 'http://x');
  u.searchParams.delete('ok');
  u.searchParams.delete('e');
  u.searchParams.set(key, msg);
  return u.pathname + u.search;
}

export async function runForm(fd: FormData, fallback: string, fn: () => Promise<string>): Promise<never> {
  const tt = await getTT();
  const back = String(fd.get('_back') ?? '') || fallback;
  let msg: string;
  try {
    msg = await fn();
  } catch (e) {
    if (e instanceof FormError) redirect(withMsg(back, 'e', e.message));
    // Prisma unikal kalit buzilishi — foydalanuvchiga tushunarli xabar
    if ((e as { code?: string }).code === 'P2002') redirect(withMsg(back, 'e', tt("Бундай ёзув аллақачон мавжуд")));
    throw e;
  }
  redirect(withMsg(back, 'ok', msg));
}
