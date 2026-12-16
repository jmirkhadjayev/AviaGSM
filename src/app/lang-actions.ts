'use server';
// Interfeys tilini almashtirish: cookie + (kirgan bo'lsa) foydalanuvchi sozlamasi
import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { prisma } from '@/lib/prisma';
import { getSession } from '@/lib/auth';
import { isLang, LANG_COOKIE } from '@/lib/i18n/core';

export async function setLang(fd: FormData) {
  const lang = fd.get('lang');
  // Qaytish: forma _back yoki joriy sahifa (referer, faqat yo'l qismi)
  let back = String(fd.get('_back') ?? '');
  if (!back) { try { const u = new URL((await headers()).get('referer') ?? '/', 'http://x'); u.searchParams.delete('ok'); u.searchParams.delete('e'); back = u.pathname + u.search; } catch { back = '/'; } }
  if (isLang(lang)) {
    (await cookies()).set(LANG_COOKIE, lang, { path: '/', maxAge: 365 * 86400, sameSite: 'lax', httpOnly: true });
    const s = await getSession();
    if (s) await prisma.user.update({ where: { id: s.uid }, data: { lang } });
  }
  redirect(back.startsWith('/') && !back.startsWith('//') ? back : '/');
}
