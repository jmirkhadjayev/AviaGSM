'use server';
import bcrypt from 'bcryptjs';
import { prisma } from '@/lib/prisma';
import { requireSession } from '@/lib/auth';
import { runForm } from '@/lib/action';
import { audit } from '@/lib/queries';
import { FormError, int, str } from '@/lib/form';
import type { Role } from '@/lib/session';
import { getTT } from '@/lib/i18n/server';
import type { TT } from '@/lib/i18n/core';

const ROLES: Role[] = ['ADMIN', 'MANAGEMENT', 'LOGISTICS', 'OPERATOR', 'AIRPORT_HEAD', 'ACCOUNTANT', 'COMMERCE'];
const SCOPED: Role[] = ['OPERATOR', 'AIRPORT_HEAD', 'ACCOUNTANT'];

function checkPassword(p: string, tt: TT) {
  if (p.length < 8 || !/\d/.test(p) || !/[A-Za-zА-Яа-яЎўҚқҒғҲҳ]/.test(p)) throw new FormError(tt('Пароль камида 8 белги, ҳарф ва рақам бўлиши керак'));
}

export async function saveUser(fd: FormData) {
  const tt = await getTT();
  const s = await requireSession(['ADMIN']);
  return runForm(fd, '/users', async () => {
    const id = int(fd, 'id');
    const role = str(fd, 'role') as Role;
    if (!ROLES.includes(role)) throw new FormError(tt("Рол нотўғри"));
    const airportId = int(fd, 'airportId');
    if (SCOPED.includes(role) && !airportId) throw new FormError(tt("Бу рол учун аэропорт мажбурий"));
    const fullName = str(fd, 'fullName');
    if (!fullName) throw new FormError(tt("Ф.И.Ш. керак"));
    const data = { fullName, role, airportId: SCOPED.includes(role) ? airportId : null, telegramChat: str(fd, 'telegramChat') || null };

    if (id) {
      if (id === s.uid && (role !== 'ADMIN' || fd.get('active') !== 'on')) throw new FormError(tt("Ўзингизни админликдан чиқара олмайсиз"));
      const before = await prisma.user.findUnique({ where: { id }, select: { role: true, airportId: true, active: true, fullName: true } });
      const active = fd.get('active') === 'on';
      // Rol, aeroport yoki faollik o'zgarsa — ochiq sessiyalari darhol bekor (eski huquq bilan ishlamasin)
      const revoke = !before || before.role !== data.role || before.airportId !== data.airportId || before.active !== active;
      const row = await prisma.user.update({ where: { id }, data: { ...data, active, ...(revoke ? { sessionVersion: { increment: 1 } } : {}) } });
      await audit(s.uid, 'User', id, 'UPDATE', { ...data, active: row.active }, before);
      return tt("{0} сақланди", row.login);
    }
    const login = str(fd, 'login').toLowerCase();
    if (!/^[a-z0-9._-]{3,32}$/.test(login)) throw new FormError(tt("Логин: 3–32 лотин ҳарф, рақам, . _ -"));
    const password = str(fd, 'password');
    checkPassword(password, tt);
    const row = await prisma.user.create({ data: { ...data, login, passwordHash: await bcrypt.hash(password, 10), mustChangePassword: true } });
    await audit(s.uid, 'User', row.id, 'CREATE', { login, ...data });
    return tt("{0} яратилди", login);
  });
}

/** Telefon yo'qolganda: admin 2FA ni o'chiradi, foydalanuvchi keyingi kirishda qayta yoqadi */
export async function reset2fa(fd: FormData) {
  const tt = await getTT();
  const s = await requireSession(['ADMIN']);
  return runForm(fd, '/users', async () => {
    const row = await prisma.user.update({ where: { id: int(fd, 'id')! }, data: { totpEnabled: false, totpSecret: null, sessionVersion: { increment: 1 } } });
    await audit(s.uid, 'User', row.id, '2FA_RESET');
    return tt("{0}: 2FA ўчирилди", row.login);
  });
}

export async function resetPassword(fd: FormData) {
  const tt = await getTT();
  const s = await requireSession(['ADMIN']);
  return runForm(fd, '/users', async () => {
    const id = int(fd, 'id');
    const password = str(fd, 'password');
    checkPassword(password, tt);
    // Barcha sessiyalari yopiladi; keyingi kirishda o'z parolini qo'yadi
    const row = await prisma.user.update({ where: { id: id! }, data: { passwordHash: await bcrypt.hash(password, 10), sessionVersion: { increment: 1 }, mustChangePassword: true } });
    await audit(s.uid, 'User', row.id, 'RESET_PASSWORD');
    return tt("{0}: пароль янгиланди", row.login);
  });
}
