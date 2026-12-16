'use server';
import bcrypt from 'bcryptjs';
import { randomBytes } from 'node:crypto';
import { findChatByStartCode, sendTelegram, telegramEnabled } from '@/lib/telegram';
import { cookies } from 'next/headers';
import { prisma } from '@/lib/prisma';
import { requireSession } from '@/lib/auth';
import { runForm } from '@/lib/action';
import { audit } from '@/lib/queries';
import { FormError, str } from '@/lib/form';
import { newTotpSecret, verifyTotp } from '@/lib/domain/totp';
import { COOKIE, signSession, cookieOptions, type Session } from '@/lib/session';

const setSessionCookie = async (s: Session) => (await cookies()).set(COOKIE, await signSession(s), cookieOptions(10 * 3600));
import { getTT } from '@/lib/i18n/server';

/** Yangi sir yaratiladi (hali yoqilmagan) — foydalanuvchi QR ni skanerlab, kod bilan tasdiqlaydi */
export async function start2fa(fd: FormData) {
  const tt = await getTT();
  const s = await requireSession();
  return runForm(fd, '/profile', async () => {
    const u = await prisma.user.findUniqueOrThrow({ where: { id: s.uid } });
    if (u.totpEnabled) throw new FormError(tt("2FA аллақачон ёқилган"));
    await prisma.user.update({ where: { id: s.uid }, data: { totpSecret: newTotpSecret() } });
    return tt("QR кодни Authenticator иловасида сканерланг ва кодни киритинг");
  });
}

export async function confirm2fa(fd: FormData) {
  const tt = await getTT();
  const s = await requireSession();
  return runForm(fd, '/profile', async () => {
    const u = await prisma.user.findUniqueOrThrow({ where: { id: s.uid } });
    if (!u.totpSecret || u.totpEnabled) throw new FormError(tt("Аввал «2FA ни ёқиш» тугмасини босинг"));
    if (!verifyTotp(u.totpSecret, str(fd, 'code'))) throw new FormError(tt("Код нотўғри. Телефон вақти тўғрилигини текширинг"));
    await prisma.user.update({ where: { id: s.uid }, data: { totpEnabled: true } });
    await audit(s.uid, 'User', s.uid, '2FA_ENABLED');
    // Sessiyani yangilash: majburiy sozlash cheklovi olib tashlanadi
    await setSessionCookie({ ...s, needs2faSetup: false });
    return tt("2 босқичли текширув ёқилди");
  });
}

export async function disable2fa(fd: FormData) {
  const tt = await getTT();
  const s = await requireSession();
  return runForm(fd, '/profile', async () => {
    if ((process.env.REQUIRE_2FA_ROLES ?? '').split(',').includes(s.role)) throw new FormError(tt("Сизнинг ролингиз учун 2FA мажбурий"));
    const u = await prisma.user.findUniqueOrThrow({ where: { id: s.uid } });
    if (!u.totpEnabled || !u.totpSecret || !verifyTotp(u.totpSecret, str(fd, 'code'))) throw new FormError(tt("Код нотўғри"));
    await prisma.user.update({ where: { id: s.uid }, data: { totpEnabled: false, totpSecret: null } });
    await audit(s.uid, 'User', s.uid, '2FA_DISABLED');
    return tt("2FA ўчирилди");
  });
}

export async function changeOwnPassword(fd: FormData) {
  const tt = await getTT();
  const s = await requireSession();
  return runForm(fd, '/profile', async () => {
    const u = await prisma.user.findUniqueOrThrow({ where: { id: s.uid } });
    if (!(await bcrypt.compare(str(fd, 'current'), u.passwordHash))) throw new FormError(tt("Жорий пароль нотўғри"));
    const p = str(fd, 'password');
    if (p.length < 8 || !/\d/.test(p) || !/\D/.test(p)) throw new FormError(tt("Янги пароль камида 8 белги, ҳарф ва рақам бўлиши керак"));
    if (p !== str(fd, 'password2')) throw new FormError(tt("Пароллар мос эмас"));
    if (await bcrypt.compare(p, u.passwordHash)) throw new FormError(tt("Янги пароль жорий пароль билан бир хил"));
    // Boshqa qurilmalardagi sessiyalar yopiladi, joriy sessiya yangi versiya bilan davom etadi
    const row = await prisma.user.update({ where: { id: s.uid }, data: { passwordHash: await bcrypt.hash(p, 10), sessionVersion: { increment: 1 }, mustChangePassword: false } });
    await setSessionCookie({ ...s, sv: row.sessionVersion, mustChangePw: false });
    await audit(s.uid, 'User', s.uid, 'PASSWORD_CHANGED');
    return tt("Пароль ўзгартирилди. Бошқа қурилмалардаги сессиялар ёпилди");
  });
}

/** Telefon/kompyuter yo'qolganda: boshqa barcha qurilmalardagi sessiyalarni yopish (joriy qoladi) */
export async function logoutOtherSessions(fd: FormData) {
  const tt = await getTT();
  const s = await requireSession();
  return runForm(fd, '/profile', async () => {
    const row = await prisma.user.update({ where: { id: s.uid }, data: { sessionVersion: { increment: 1 } } });
    await setSessionCookie({ ...s, sv: row.sessionVersion });
    await audit(s.uid, 'User', s.uid, 'LOGOUT_OTHERS');
    return tt("Бошқа барча қурилмалардаги сессиялар ёпилди");
  });
}

// ── Telegram: shaxsiy chatni bog'lash (bot orqali "/start KOD")

export async function startTelegramLink(fd: FormData) {
  const tt = await getTT();
  const s = await requireSession();
  return runForm(fd, '/profile', async () => {
    if (!telegramEnabled()) throw new FormError(tt("Telegram бот созланмаган (администраторга мурожаат қилинг)"));
    const code = randomBytes(5).toString('hex').toUpperCase();
    await prisma.user.update({ where: { id: s.uid }, data: { telegramLinkCode: code } });
    return tt("Ботга кодни юборинг, сўнг «Текшириш» тугмасини босинг");
  });
}

export async function checkTelegramLink(fd: FormData) {
  const tt = await getTT();
  const s = await requireSession();
  return runForm(fd, '/profile', async () => {
    const u = await prisma.user.findUniqueOrThrow({ where: { id: s.uid } });
    if (!u.telegramLinkCode) throw new FormError(tt("Аввал «Telegram боғлаш» тугмасини босинг"));
    const chat = await findChatByStartCode(u.telegramLinkCode);
    if (!chat) throw new FormError(tt("Ботда бу код топилмади. Ботга «/start {0}» юборилганини текширинг", u.telegramLinkCode));
    await prisma.user.update({ where: { id: s.uid }, data: { telegramChat: chat, telegramLinkCode: null } });
    await audit(s.uid, 'User', s.uid, 'TELEGRAM_LINKED', { chat });
    await sendTelegram(chat, tt("AviaGMS: {0}, огоҳлантиришлар шу чатга юборилади.", u.fullName));
    return tt("Telegram боғланди");
  });
}

export async function unlinkTelegram(fd: FormData) {
  const tt = await getTT();
  const s = await requireSession();
  return runForm(fd, '/profile', async () => {
    await prisma.user.update({ where: { id: s.uid }, data: { telegramChat: null, telegramLinkCode: null } });
    await audit(s.uid, 'User', s.uid, 'TELEGRAM_UNLINKED');
    return tt("Telegram узилди");
  });
}

export async function testTelegram(fd: FormData) {
  const tt = await getTT();
  const s = await requireSession();
  return runForm(fd, '/profile', async () => {
    const u = await prisma.user.findUniqueOrThrow({ where: { id: s.uid } });
    if (!u.telegramChat) throw new FormError(tt("Telegram боғланмаган"));
    if (!(await sendTelegram(u.telegramChat, tt("AviaGMS: синов хабари ✅")))) throw new FormError(tt("Хабар юборилмади: бот токени ёки chat ID нотўғри, ёки бот блокланган"));
    return tt("Синов хабари юборилди");
  });
}
