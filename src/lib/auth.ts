import { cache } from 'react';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { prisma } from './prisma';
import { COOKIE, verifySession, type Role, type Session } from './session';

// So'rov davomida bir marta o'qiladi (bir sahifada bir necha marta getSession chaqirilsa ham)
const loadUser = cache((id: number) => prisma.user.findUnique({
  where: { id }, select: { active: true, sessionVersion: true, role: true, airportId: true, fullName: true, mustChangePassword: true },
}));

/**
 * JWT imzosi yetarli emas: foydalanuvchi bloklangan, roli/aeroporti yoki paroli o'zgargan bo'lsa
 * (sessionVersion oshirilgan) — eski sessiya darhol bekor bo'ladi. Rol va aeroport doim bazadan.
 */
export async function getSession(): Promise<Session | null> {
  const s = await verifySession((await cookies()).get(COOKIE)?.value);
  if (!s) return null;
  const u = await loadUser(s.uid);
  if (!u || !u.active || u.sessionVersion !== s.sv) return null;
  return { ...s, role: u.role, airportId: u.airportId, name: u.fullName, mustChangePw: u.mustChangePassword };
}

/** Sahifa/amal uchun: sessiya bo'lmasa login'ga, rol mos kelmasa bosh sahifaga */
export async function requireSession(roles?: Role[]): Promise<Session> {
  const s = await getSession();
  if (!s) redirect('/login?e=session');
  if (roles && !roles.includes(s.role)) redirect('/');
  return s;
}

/** Aeroportga bog'langan rollar faqat o'z aeroportini ko'radi */
export const isScoped = (s: Session) => ['OPERATOR', 'AIRPORT_HEAD', 'ACCOUNTANT'].includes(s.role) && s.airportId !== null;

/** So'ralgan aeroportni foydalanuvchi huquqiga moslash */
export function scopeAirport(s: Session, requested: number | null): number | null {
  return isScoped(s) ? s.airportId : requested;
}
