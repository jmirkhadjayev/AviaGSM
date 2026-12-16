// Ogohlantirishlar (TZ 2.3). Telegram matnida narx va tannarx raqamlari bo'lmaydi (TZ 3-bo'lim).
import { prisma } from './prisma';
import { airportSupply, balances, today, iso, D } from './queries';
import { delayDays } from './domain/wagon';
import { evaluateBatches } from './batches';
import { alertKind, alertRecipients, type NotifyUser } from './domain/notify';
import { sendTelegram } from './telegram';
import { supplyPlan, stockoutDate, PLAN_DEFAULTS } from './plan';
import { getTT, ttFor } from '@/lib/i18n/server';
import { isLang, type TT } from '@/lib/i18n/core';

export interface AlertItem { key: string; level: 'RED' | 'YELLOW' | 'INFO'; text: string; airportId?: number; /** Telegram'ga yuboriladimi (qabul qiluvchilar — domain/notify.ts ALERT_ROLES) */ telegram: boolean }

const t1 = (kg: number) => Math.round(kg / 1000).toLocaleString('ru-RU');

/** tt berilmasa — joriy so'rov tili (sahifa); fon vazifasida — o'zbekcha */
export async function computeAlerts(airportId?: number | null, ttArg?: TT): Promise<AlertItem[]> {
  const tt = ttArg ?? await getTT();
  const day = today();
  const out: AlertItem[] = [];

  for (const a of await airportSupply(airportId)) {
    const d = a.supply.days;
    if (a.supply.level === 'RED') out.push({ key: `supply:${a.code}:${day}`, level: 'RED', airportId: a.airportId, telegram: true, text: tt("{0}: захира {1} кунга етади", tt(a.name), d!.toFixed(1)) });
    else if (a.supply.level === 'YELLOW') out.push({ key: `supply:${a.code}:${day}`, level: 'YELLOW', airportId: a.airportId, telegram: false, text: tt("{0}: захира {1} кунга етади", tt(a.name), d!.toFixed(1)) });
  }

  // Bo'sh joy < yo'ldagi yuk (aeroport x marka)
  const [tanks, wagons, bal, grades, airports] = await Promise.all([
    prisma.tank.findMany({ where: { inService: true, ...(airportId ? { airportId } : {}) } }),
    prisma.wagon.findMany({ where: { status: { in: ['IN_TRANSIT', 'ARRIVED', 'UNLOADING'] }, ...(airportId ? { airportId } : {}) }, include: { batch: { include: { contract: true } } } }),
    balances({ airportId }),
    prisma.fuelGrade.findMany(),
    prisma.airport.findMany(),
  ]);
  const apName = (id: number) => airports.find((a) => a.id === id)?.nameUz ?? '';
  const pairs = new Set(tanks.map((t) => `${t.airportId}:${t.gradeId}`));
  for (const p of pairs) {
    const [ap, g] = p.split(':').map(Number);
    const usable = tanks.filter((t) => t.airportId === ap && t.gradeId === g).reduce((s, t) => s + t.capacityKg - t.techKg, 0);
    const fact = bal.filter((b) => b.airportId === ap && b.gradeId === g).reduce((s, b) => s + b.massKg, 0);
    const transit = wagons.filter((w) => w.airportId === ap && w.batch.contract.gradeId === g).reduce((s, w) => s + w.enaklWeightKg, 0);
    const free = usable - fact;
    if (transit > 0 && transit > free) {
      out.push({ key: `space:${ap}:${g}:${day}`, level: 'YELLOW', airportId: ap, telegram: true,
        text: tt("{0}, {1}: резервуарда {2} тн жой, йўлда {3} тн", tt(apName(ap)), tt(grades.find((x) => x.id === g)?.name), t1(free), t1(transit)) });
    }
  }

  for (const w of wagons.filter((w) => w.status === 'IN_TRANSIT')) {
    const late = delayDays(iso(w.expectedAt), day);
    if (late > 0) out.push({ key: `late:${w.id}`, level: 'YELLOW', airportId: w.airportId, telegram: true, text: tt("Вагон № {0}: {1} кун кечикмоқда ({2})", w.number, late, tt(apName(w.airportId))) });
  }

  if (!airportId) {
    // faqat ochiq shartnomalar: yopilgan (tarixiy) partiyalar haqida signal berish kech va panelni to'ldirib yuboradi
    for (const b of await evaluateBatches({ contract: { closed: false } })) {
      if (b.profit && b.profit.level === 'RED') out.push({ key: `margin:${b.id}`, level: 'RED', telegram: true, text: tt("Партия {0}: рентабеллик {1}%", b.code, b.profit.marginPct.toFixed(1)) });
    }
  }

  // Ta'minot rejasi: yo'ldagi vagonlar bilan ham yangi buyurtma yetib kelguncha tugaydi (aeroport × marka) — logistikaga
  if (!airportId) {
    for (const p of (await supplyPlan(PLAN_DEFAULTS)).filter((r) => r.level === 'RED')) {
      out.push({ key: `plan:${p.airportId}:${p.gradeId}:${day}`, level: 'RED', airportId: p.airportId, telegram: true,
        text: tt("{0}, {1}: йўлдаги вагонлар билан ҳам {2} тугайди (етказиш {3} кун) — шошилинч етказиш ёки переброска керак", tt(p.airport), tt(p.grade), stockoutDate(p)?.split('-').reverse().join('.') ?? '—', p.leadDays) });
    }
  }

  const pending = await prisma.dayApproval.findMany({ where: { status: { not: 'APPROVED' }, day: { lt: D(day) }, ...(airportId ? { airportId } : {}) }, include: { airport: true } });
  for (const p of pending) out.push({ key: `approve:${p.airportId}:${iso(p.day)}`, level: 'INFO', airportId: p.airportId, telegram: true, text: tt("{0}: {1} маълумоти тасдиқланмаган", tt(p.airport.nameUz), iso(p.day)) });

  const corr = await prisma.correctionRequest.findMany({ where: { status: 'PENDING', ...(airportId ? { airportId } : {}) }, include: { operation: { include: { airport: true } } } });
  for (const c of corr) out.push({ key: `correction:${c.id}`, level: 'INFO', airportId: c.airportId, telegram: true, text: tt("{0}: {1} кунги операцияни тузатиш сўрови #{2} кутилмоқда", tt(c.operation.airport.nameUz), iso(c.operation.day), c.id) });

  const order = { RED: 0, YELLOW: 1, INFO: 2 };
  return out.sort((a, b) => order[a.level] - order[b.level]);
}

/**
 * Yangi ogohlantirishlarni saqlaydi va Telegram'ga yuboradi: har bir foydalanuvchining shaxsiy chatiga
 * rol va aeroport bo'yicha (ALERT_ROLES), hamda umumiy chatga (TELEGRAM_CHAT_ID, sozlangan bo'lsa). Takror yubormaydi.
 */
export async function dispatchAlerts(): Promise<{ created: number; sent: number }> {
  // Bazaga va umumiy guruhga — o'zbekcha; shaxsiy chatga — foydalanuvchi tilida
  const items = await computeAlerts(null, ttFor('uz'));
  const ruText = new Map((await computeAlerts(null, ttFor('ru'))).map((a) => [a.key, a.text]));
  const dbUsers = await prisma.user.findMany({ where: { active: true, telegramChat: { not: null } } });
  const langOf = new Map(dbUsers.map((u) => [u.telegramChat!, isLang(u.lang) ? u.lang : 'uz']));
  const users: NotifyUser[] = dbUsers.map((u) => ({ id: u.id, role: u.role, airportId: u.airportId, chat: u.telegramChat, active: u.active }));
  const group = process.env.TELEGRAM_CHAT_ID;
  let created = 0, sent = 0;
  for (const a of items) {
    const exists = await prisma.alert.findUnique({ where: { key: a.key } });
    if (exists) continue;
    const row = await prisma.alert.create({ data: { key: a.key, level: a.level, text: a.text, airportId: a.airportId } });
    created++;
    if (!a.telegram) continue;
    const chats = new Set(alertRecipients(alertKind(a.key), a.airportId, users).map((u) => u.chat!));
    if (group) chats.add(group);
    const icon = a.level === 'RED' ? '🔴' : a.level === 'YELLOW' ? '🟠' : 'ℹ️';
    let ok = 0;
    for (const c of chats) {
      const body = langOf.get(c) === 'ru' ? ruText.get(a.key) ?? a.text : a.text;
      if (await sendTelegram(c, `${icon} AviaGMS: ${body}`)) ok++;
    }
    if (ok) {
      await prisma.alert.update({ where: { id: row.id }, data: { sentAt: new Date(), recipients: ok } });
      sent++;
    }
  }
  return { created, sent };
}
