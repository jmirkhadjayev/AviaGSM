'use server';
import bcrypt from 'bcryptjs';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { prisma } from '@/lib/prisma';
import { COOKIE, PENDING_COOKIE, signSession, signPending, verifyPending, cookieOptions, type Role } from '@/lib/session';
import { audit } from '@/lib/queries';
import { verifyTotp } from '@/lib/domain/totp';
import { isBlocked, fail, reset } from '@/lib/rate-limit';
import { isLang, LANG_COOKIE } from '@/lib/i18n/core';

const cookieOpts = cookieOptions;

/** REQUIRE_2FA_ROLES=ADMIN,MANAGEMENT — bu rollar 2FA yoqmaguncha faqat profil sahifasini ochadi */
const requires2fa = (role: string) => (process.env.REQUIRE_2FA_ROLES ?? '').split(',').map((s) => s.trim()).includes(role);

async function startSession(u: { id: number; role: string; airportId: number | null; fullName: string; totpEnabled: boolean; lang: string; sessionVersion: number; mustChangePassword: boolean }) {
  const token = await signSession({ uid: u.id, role: u.role as Role, airportId: u.airportId, name: u.fullName, sv: u.sessionVersion, needs2faSetup: requires2fa(u.role) && !u.totpEnabled, mustChangePw: u.mustChangePassword });
  const jar = await cookies();
  jar.set(COOKIE, token, cookieOpts(10 * 3600));
  jar.delete(PENDING_COOKIE);
  // Til: kirish sahifasida tanlangan bo'lsa — u saqlanadi, aks holda foydalanuvchi sozlamasi
  const chosen = jar.get(LANG_COOKIE)?.value;
  if (isLang(chosen)) { if (chosen !== u.lang) await prisma.user.update({ where: { id: u.id }, data: { lang: chosen } }); }
  else if (isLang(u.lang)) jar.set(LANG_COOKIE, u.lang, { path: '/', maxAge: 365 * 86400, sameSite: 'lax', httpOnly: true });
  await audit(u.id, 'User', u.id, 'LOGIN');
}

export async function loginAction(fd: FormData) {
  const login = String(fd.get('login') ?? '').trim().toLowerCase();
  const password = String(fd.get('password') ?? '');
  const rk = `login:${login}`;
  const wait = isBlocked(rk);
  if (wait) redirect(`/login?e=lock&m=${wait}`);
  const u = await prisma.user.findUnique({ where: { login } });
  if (!u || !u.active || !(await bcrypt.compare(password, u.passwordHash))) {
    fail(rk);
    if (u) await audit(u.id, 'User', u.id, 'LOGIN_FAILED');
    redirect('/login?e=1');
  }
  reset(rk);
  if (u.totpEnabled && u.totpSecret) {
    (await cookies()).set(PENDING_COOKIE, await signPending(u.id), cookieOpts(300));
    redirect('/login/2fa');
  }
  await startSession(u);
  redirect('/');
}

export async function verify2faAction(fd: FormData) {
  const uid = await verifyPending((await cookies()).get(PENDING_COOKIE)?.value);
  if (!uid) redirect('/login?e=expired');
  const rk = `2fa:${uid}`;
  if (isBlocked(rk)) redirect('/login?e=lock&m=15');
  const u = await prisma.user.findUnique({ where: { id: uid } });
  if (!u || !u.active || !u.totpSecret || !verifyTotp(u.totpSecret, String(fd.get('code') ?? ''))) {
    fail(rk);
    if (u) await audit(u.id, 'User', u.id, '2FA_FAILED');
    redirect('/login/2fa?e=1');
  }
  reset(rk);
  await startSession(u);
  redirect('/');
}

export async function logoutAction() {
  const jar = await cookies();
  jar.delete(COOKIE);
  jar.delete(PENDING_COOKIE);
  redirect('/login');
}
