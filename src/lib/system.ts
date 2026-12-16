// «Тизим ҳолати» (admin): ilova, baza, fon vazifalari, MB kursi, Telegram, zaxira nusxalar va ma'lumot intizomi.
// Har bir tekshiruv OK / WARN / BAD darajasi bilan; matnlar sahifada tarjima qilinadi.
import { readdir, stat } from 'node:fs/promises';
import path from 'node:path';
import { prisma } from './prisma';
import { D, iso, today, addDays } from './queries';
import { telegramEnabled } from './telegram';
import { trainingMode } from './mode';

export type Level = 'OK' | 'WARN' | 'BAD';
export interface Check { key: string; level: Level; title: string; value: string; args?: unknown[]; hint?: string }

const HOUR = 3600_000;
const ago = (d: Date) => Date.now() - d.getTime();

export interface BackupFile { name: string; sizeMb: number; at: Date }

/** Zaxira papkasi: docker compose'da ilova konteyneriga faqat o'qish uchun ulanadi (BACKUP_DIR, standart /backups) */
export async function backupFiles(): Promise<BackupFile[] | null> {
  const dir = process.env.BACKUP_DIR || '/backups';
  try {
    const names = (await readdir(dir)).filter((n) => /^aviagms-\d{8}-\d{4}\.dump$/.test(n));
    const files = await Promise.all(names.map(async (n) => { const s = await stat(path.join(dir, n)); return { name: n, sizeMb: Math.round((s.size / 1048576) * 10) / 10, at: s.mtime }; }));
    return files.sort((a, b) => b.at.getTime() - a.at.getTime());
  } catch {
    return null;
  }
}

export async function systemStatus() {
  const t = today();
  const [dbInfo, migrations, counts, jobs, rate, alerts24, failedSends, chats, pendingDays, corrections, failedLogins, mustChange, closes, airports, backups] = await Promise.all([
    prisma.$queryRaw<{ version: string; size: bigint }[]>`SELECT version() AS version, pg_database_size(current_database()) AS size`,
    prisma.$queryRaw<{ migration_name: string; finished_at: Date | null; rolled_back_at: Date | null }[]>`SELECT migration_name, finished_at, rolled_back_at FROM "_prisma_migrations" ORDER BY started_at`.catch(() => null),
    Promise.all([prisma.operation.count(), prisma.user.count({ where: { active: true } }), prisma.document.count().catch(() => 0)]),
    prisma.jobRun.findMany({ where: { job: 'scheduler' }, orderBy: { startedAt: 'desc' }, take: 10 }),
    prisma.exchangeRate.findFirst({ where: { currency: 'USD' }, orderBy: { date: 'desc' } }),
    prisma.alert.count({ where: { createdAt: { gte: new Date(Date.now() - 24 * HOUR) } } }),
    prisma.alert.count({ where: { createdAt: { gte: new Date(Date.now() - 24 * HOUR) }, sentAt: null, level: { in: ['RED', 'YELLOW'] } } }),
    prisma.user.count({ where: { active: true, telegramChat: { not: null } } }),
    prisma.dayApproval.findMany({ where: { status: { not: 'APPROVED' }, day: { lt: D(addDays(t, -2)) } }, include: { airport: true }, orderBy: { day: 'asc' } }),
    prisma.correctionRequest.count({ where: { status: 'PENDING', requestedAt: { lt: new Date(Date.now() - 48 * HOUR) } } }),
    prisma.auditLog.count({ where: { action: 'LOGIN_FAILED', at: { gte: new Date(Date.now() - 24 * HOUR) } } }),
    prisma.user.count({ where: { active: true, mustChangePassword: true } }),
    prisma.monthClose.groupBy({ by: ['airportId'], where: { reopenReason: null }, _max: { month: true } }),
    prisma.airport.findMany({ where: { active: true }, orderBy: { id: 'asc' } }),
    backupFiles(),
  ]);
  const checks: Check[] = [];
  const schedulerOn = process.env.SCHEDULER !== 'off';

  // Fon vazifalari
  const last = jobs[0];
  if (!schedulerOn) checks.push({ key: 'scheduler', level: 'WARN', title: 'Фон вазифалари', value: 'ўчирилган (SCHEDULER=off)', hint: 'Бир нечта сервер нусхаси бўлса — фақат биттасида ёқинг' });
  else if (!last) checks.push({ key: 'scheduler', level: 'WARN', title: 'Фон вазифалари', value: 'ҳали ишга тушмаган', hint: 'Сервер ёқилгандан 15 сония кейин биринчи марта ишлайди' });
  else {
    const stale = ago(last.startedAt) > 65 * 60_000;
    checks.push({ key: 'scheduler', level: !last.ok ? 'BAD' : stale ? 'WARN' : 'OK', title: 'Фон вазифалари',
      value: '{0} дақиқа олдин, {1} мс{2}', args: [Math.round(ago(last.startedAt) / 60_000), last.durationMs, last.ok ? '' : ' — XATO'], hint: last.message ?? undefined });
  }
  // MB kursi
  const rateDay = rate ? iso(rate.date) : null;
  checks.push({ key: 'cbu', level: !rateDay ? 'BAD' : rateDay === t ? 'OK' : rateDay >= addDays(t, -3) ? 'WARN' : 'BAD', title: 'ЦБ курси (USD)',
    value: rate ? '{0}: {1} ({2})' : 'йўқ', args: rate ? [rateDay, Number(rate.rate).toLocaleString('ru-RU'), rate.source] : [],
    hint: rateDay === t ? undefined : 'Таннарх эски курс билан ҳисобланади. Справочниклар → ЦБ курси (қўлда ёки «cbu.uz дан олиш»)' });
  // Telegram
  checks.push({ key: 'telegram', level: trainingMode() || !telegramEnabled() ? 'WARN' : failedSends ? 'WARN' : 'OK', title: 'Telegram',
    value: trainingMode() ? 'ўқув муҳитида ўчиқ' : !telegramEnabled() ? 'бот созланмаган' : '{0} фойдаланувчи уланган; 24 соатда {1} огоҳлантириш, {2} та етказилмаган', args: [chats, alerts24, failedSends] });
  // Zaxira nusxa
  if (backups === null) checks.push({ key: 'backup', level: 'WARN', title: 'Захира нусха', value: 'папка кўринмайди ({0})', args: [process.env.BACKUP_DIR || '/backups'], hint: 'docker-compose.yml: app хизматига ./backups:/backups:ro уланганини текширинг' });
  else if (!backups.length) checks.push({ key: 'backup', level: 'BAD', title: 'Захира нусха', value: 'бирорта нусха йўқ', hint: 'docker compose run --rm -e BACKUP_NOW=1 backup' });
  else {
    const b = backups[0], h = ago(b.at) / HOUR;
    checks.push({ key: 'backup', level: h > 49 ? 'BAD' : h > 26 ? 'WARN' : 'OK', title: 'Захира нусха', value: '{0} соат олдин, {1} МБ ({2} та нусха)', args: [Math.round(h), b.sizeMb, backups.length],
      hint: h > 26 ? 'Кундалик нусха олинмаяпти — backup хизмати логини текширинг' : undefined });
  }
  // Migratsiyalar
  if (migrations === null) checks.push({ key: 'migrations', level: 'WARN', title: 'Миграциялар', value: 'жадвал йўқ (db push билан ўрнатилган)', hint: 'docs/DEPLOY.md, 6-бўлим: migrate resolve --applied 0001_init' });
  else {
    const bad = migrations.filter((m) => !m.finished_at || m.rolled_back_at);
    checks.push({ key: 'migrations', level: bad.length ? 'BAD' : 'OK', title: 'Миграциялар', value: bad.length ? 'тугалланмаган: {0}' : '{0} та, охиргиси {1}', args: bad.length ? [bad.map((m) => m.migration_name).join(', ')] : [migrations.length, migrations[migrations.length - 1]?.migration_name ?? '—'] });
  }
  // Ma'lumot intizomi: tasdiqlanmagan kunlar, tuzatish so'rovlari, yopilmagan oylar
  checks.push({ key: 'days', level: pendingDays.length ? 'WARN' : 'OK', title: 'Тасдиқланмаган кунлар (2 кундан эски)',
    value: pendingDays.length ? '{0} та: {1}' : 'йўқ', args: [pendingDays.length, [...new Set(pendingDays.map((p) => p.airport.code))].join(', ')] });
  checks.push({ key: 'corrections', level: corrections ? 'WARN' : 'OK', title: 'Тузатиш сўровлари (48 соатдан эски)', value: corrections ? '{0} та кутилмоқда' : 'йўқ', args: [corrections] });
  const prevMonth = addDays(t.slice(0, 7) + '-01', -1).slice(0, 7);
  const lastClosed = new Map(closes.map((c) => [c.airportId, c._max.month!]));
  const hasOps = new Set((await prisma.operation.groupBy({ by: ['airportId'], where: { day: { lte: D(addDays(t.slice(0, 7) + '-01', -1)) } } })).map((g) => g.airportId));
  const unclosed = airports.filter((a) => hasOps.has(a.id) && (lastClosed.get(a.id) ?? '') < prevMonth);
  const lateClose = Number(t.slice(8, 10)) > 10; // oyning 10-sanasigacha yopish odatiy
  checks.push({ key: 'close', level: unclosed.length && lateClose ? 'WARN' : 'OK', title: 'Ёпилмаган ойлар',
    value: unclosed.length ? '{0}: {1} аэропорт' : '{0}: ҳаммаси ёпилган', args: unclosed.length ? [prevMonth, unclosed.length] : [prevMonth],
    hint: unclosed.length ? unclosed.map((a) => a.code).join(', ') : undefined });
  // Xavfsizlik
  checks.push({ key: 'logins', level: failedLogins > 20 ? 'WARN' : 'OK', title: 'Нотўғри кириш уринишлари (24 соат)', value: String(failedLogins) });
  checks.push({ key: 'mustchange', level: 'OK', title: 'Паролини ҳали алмаштирмаганлар', value: String(mustChange) });

  return {
    app: {
      version: process.env.APP_VERSION ?? '—', node: process.version, uptimeH: Math.round((process.uptime() / 3600) * 10) / 10,
      env: process.env.NODE_ENV ?? '—', training: trainingMode(), schedulerOn, serverTime: new Date(), today: t,
    },
    db: { version: dbInfo[0]?.version.split(' ').slice(0, 2).join(' ') ?? '—', sizeMb: Math.round(Number(dbInfo[0]?.size ?? 0) / 1048576), ops: counts[0], users: counts[1], docs: counts[2], migrations: migrations ?? [] },
    jobs, backups: backups ?? [], checks,
  };
}
