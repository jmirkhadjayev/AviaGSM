'use server';
import { prisma } from '@/lib/prisma';
import { requireSession } from '@/lib/auth';
import { runForm } from '@/lib/action';
import { D, audit } from '@/lib/queries';
import { FormError, int, isDay, num, str, optStr } from '@/lib/form';
import { getTT } from '@/lib/i18n/server';
import { normCode, normName, nameKey, validAirlineCode, planAirlineImport } from '@/lib/domain/airline';
import { parseAirlinesXlsx } from '@/lib/airlines';

// Rezervuar sig'imi tonnada / m³ da: aviayoqilg'i zichligi (TS-1 ~0.775–0.80, Jet A-1 ~0.775–0.84) zaxira bilan
const TANK_RHO_MIN = 0.7, TANK_RHO_MAX = 0.86;

const RATE_KEYS = ['BIRJA', 'STATION', 'IM74', 'IM40', 'EXCISE_UZS', 'VAT_PCT', 'EXTRA_DUTY_PCT', 'EXTRA_DUTY_MIN_USD', 'NATURAL_LOSS_NORM_PCT'];

/** Yangi stavka qiymati sanasi bilan. Eski qiymat o'chmaydi — eski partiyalar o'zgarmaydi. */
export async function addRate(fd: FormData) {
  const tt = await getTT();
  const s = await requireSession(['ADMIN']);
  return runForm(fd, '/settings', async () => {
    const key = str(fd, 'key'), value = num(fd, 'value'), from = str(fd, 'validFrom');
    if (!RATE_KEYS.includes(key)) throw new FormError(tt("Ставка калити нотўғри"));
    if (value === null || value < 0) throw new FormError(tt("Қиймат манфий бўлмаслиги керак"));
    if (!isDay(from)) throw new FormError(tt("Сана нотўғри"));
    const prev = await prisma.rate.findFirst({ where: { key }, orderBy: { validFrom: 'desc' } });
    const row = await prisma.rate.create({ data: { key, value, validFrom: D(from), note: optStr(fd, 'note') ?? prev?.note } });
    await audit(s.uid, 'Rate', row.id, 'CREATE', row);
    return tt("{0} = {1} ({2} дан)", key, value, from);
  });
}

/** MB kursi API ishlamasa — qo'lda kiritish (TZ 3-bo'lim) */
export async function setExchangeRate(fd: FormData) {
  const tt = await getTT();
  const s = await requireSession(['ADMIN']);
  return runForm(fd, '/settings', async () => {
    const date = str(fd, 'date'), rate = num(fd, 'rate');
    if (!isDay(date)) throw new FormError(tt("Сана нотўғри"));
    if (!rate || rate < 1000 || rate > 100000) throw new FormError(tt("Курс 1 000 – 100 000 оралиғида бўлиши керак"));
    const before = await prisma.exchangeRate.findUnique({ where: { date_currency: { date: D(date), currency: 'USD' } } });
    const row = await prisma.exchangeRate.upsert({
      where: { date_currency: { date: D(date), currency: 'USD' } },
      create: { date: D(date), rate, source: 'MANUAL' },
      update: { rate, source: 'MANUAL' },
    });
    await audit(s.uid, 'ExchangeRate', date, before ? 'UPDATE' : 'CREATE', row, before);
    return tt("МБ курси {0}: {1}", date, rate.toLocaleString('ru-RU'));
  });
}

export async function syncCbuNow(fd: FormData) {
  const tt = await getTT();
  const s = await requireSession(['ADMIN']);
  return runForm(fd, '/settings', async () => {
    const { syncCbuUsd } = await import('@/lib/cbu');
    let r;
    try { r = await syncCbuUsd(); } catch (e) { throw new FormError(tt("МБ дан олиб бўлмади: {0}. Курсни қўлда киритинг", (e as Error).message)); }
    await audit(s.uid, 'ExchangeRate', r.date, 'CBU_SYNC', r);
    return r.saved ? tt("МБ курси {0}: {1} сақланди", r.date, r.rate.toLocaleString('ru-RU')) : tt("МБ: {0} — сақланмади ({1})", r.rate, r.reason);
  });
}

export async function addRailTariff(fd: FormData) {
  const tt = await getTT();
  const s = await requireSession(['ADMIN', 'LOGISTICS']);
  return runForm(fd, '/settings?tab=rail', async () => {
    const fromStation = str(fd, 'fromStation'), airportId = int(fd, 'airportId'), usd = num(fd, 'usdPerTon'), days = int(fd, 'transitDays'), from = str(fd, 'validFrom');
    if (!fromStation || !airportId) throw new FormError(tt("Станция ва аэропортни танланг"));
    if (usd === null || usd < 0 || usd > 500) throw new FormError(tt("Тариф 0–500 $/тн оралиғида бўлиши керак"));
    if (days === null || days < 0 || days > 60) throw new FormError(tt("Йўл кунлари 0–60"));
    if (!isDay(from)) throw new FormError(tt("Сана нотўғри"));
    const row = await prisma.railTariff.upsert({
      where: { fromStation_airportId_validFrom: { fromStation, airportId, validFrom: D(from) } },
      create: { fromStation, airportId, usdPerTon: usd, transitDays: days, validFrom: D(from) },
      update: { usdPerTon: usd, transitDays: days },
    });
    await audit(s.uid, 'RailTariff', row.id, 'UPSERT', row);
    return tt("Т/Й тариф сақланди: {0} → {1} $/тн, {2} кун", fromStation, usd, days);
  });
}

export async function saveTank(fd: FormData) {
  const tt = await getTT();
  const s = await requireSession(['ADMIN']);
  return runForm(fd, '/settings?tab=tanks', async () => {
    const id = int(fd, 'id');
    const capT = num(fd, 'capacityT'), techT = num(fd, 'techT'), m3 = int(fd, 'capacityM3');
    if (capT === null || capT <= 0 || techT === null || techT < 0 || techT >= capT) throw new FormError(tt("Сиғим мусбат, технологик қолдиқ сиғимдан кичик бўлиши керак"));
    if (!m3 || m3 <= 0) throw new FormError(tt("Ҳажм (м³) мусбат бўлиши керак"));
    // м³ va tonna alohida kiritiladi — nisbati (zichlik) aviayoqilg'i oralig'ida bo'lishi shart, aks holda bitta maydon xato
    const rho = capT / m3;
    if (rho < TANK_RHO_MIN || rho > TANK_RHO_MAX)
      throw new FormError(tt("Сиғим {0} тн ÷ {1} м³ = {2} т/м³ — авиаёқилғи зичлиги {3}–{4} оралиғида бўлиши керак. м³ ёки тоннани текширинг", capT.toLocaleString('ru-RU'), m3.toLocaleString('ru-RU'), rho.toFixed(3), TANK_RHO_MIN, TANK_RHO_MAX));
    const data = {
      code: str(fd, 'code'), gradeId: int(fd, 'gradeId'), capacityM3: m3,
      capacityKg: Math.round(capT * 1000), techKg: Math.round(techT * 1000), inService: fd.get('inService') === 'on',
    };
    if (!data.code) throw new FormError(tt("Резервуар коди керак"));
    if (id) {
      const before = await prisma.tank.findUnique({ where: { id } });
      const row = await prisma.tank.update({ where: { id }, data });
      await audit(s.uid, 'Tank', id, 'UPDATE', row, before);
      return tt("{0} сақланди", row.code);
    }
    const airportId = int(fd, 'airportId');
    if (!airportId) throw new FormError(tt("Аэропорт танланмаган"));
    const row = await prisma.tank.create({ data: { ...data, airportId } });
    await audit(s.uid, 'Tank', row.id, 'CREATE', row);
    return tt("{0} қўшилди", row.code);
  });
}

export async function saveAirline(fd: FormData) {
  const tt = await getTT();
  const s = await requireSession(['ADMIN']);
  return runForm(fd, '/settings?tab=airlines', async () => {
    const id = int(fd, 'id'), code = normCode(str(fd, 'code')), name = normName(str(fd, 'name'));
    if (!code || !name) throw new FormError(tt("Код ва номи керак"));
    if (!validAirlineCode(code)) throw new FormError(tt("Код нотўғри: «{0}». IATA — 2 белги (HY, 6E), ICAO — 3 ҳарф (UZB)", code));
    // Nom takrorlanmaydi: oylik hisobot ustunlari nom bo'yicha tuziladi, takror nom ikki aviakompaniyani birlashtirib yuboradi
    const others = await prisma.airline.findMany({ where: id ? { id: { not: id } } : {}, select: { code: true, name: true } });
    const clash = others.find((o) => nameKey(o.name) === nameKey(name));
    if (clash) throw new FormError(tt("«{0}» номли авиакомпания аллақачон бор (код {1})", name, clash.code));
    const before = id ? await prisma.airline.findUnique({ where: { id } }) : null;
    if (id && !before) throw new FormError(tt("Авиакомпания топилмади"));
    // Ishlatilgan kod o'zgarmaydi: u Excel importi, 1C eksporti va ko'chirilgan tarixda kalit
    if (before && before.code !== code) {
      const used = await prisma.operation.count({ where: { airlineId: before.id } }) + await prisma.consumptionHistory.count({ where: { airlineId: before.id } });
      if (used) throw new FormError(tt("{0} кодида {1} та ёзув бор — кодни ўзгартириб бўлмайди (1С ва Excel шаблонлари бузилади). Янги код билан алоҳида авиакомпания қўшинг, эскисини нофаол қилинг", before.code, used.toLocaleString('ru-RU')));
    }
    const data = { code, name, active: id ? fd.get('active') === 'on' : true };
    const row = id ? await prisma.airline.update({ where: { id }, data }) : await prisma.airline.create({ data });
    await audit(s.uid, 'Airline', row.id, id ? 'UPDATE' : 'CREATE', row, before);
    return tt("{0} сақланди", tt(row.name));
  });
}

/** Excel'dan ro'yxatni bir yo'la yuklash: kod bo'yicha yangilash yoki qo'shish. Bitta xato — hech narsa yozilmaydi. */
export async function importAirlines(fd: FormData) {
  const tt = await getTT();
  const s = await requireSession(['ADMIN']);
  return runForm(fd, '/settings?tab=airlines', async () => {
    const file = fd.get('file');
    if (!(file instanceof File) || file.size === 0) throw new FormError(tt("Файл танланмаган"));
    if (file.size > 5 * 1024 * 1024) throw new FormError(tt("Файл 5 МБ дан катта"));
    const rows = await parseAirlinesXlsx(Buffer.from(await file.arrayBuffer()), tt);
    const existing = await prisma.airline.findMany({ select: { id: true, code: true, name: true, active: true } });
    const plan = planAirlineImport(rows, existing);
    if (!plan.ok) {
      const msg = (e: (typeof plan.errors)[number]) => ({
        code: tt("{0}-қатор: код нотўғри «{1}»", e.row, e.value),
        name: tt("{0}-қатор: {1} учун ном ёзилмаган", e.row, e.value),
        dupCode: tt("{0}-қатор: {1} коди файлда икки марта", e.row, e.value),
        dupName: tt("{0}-қатор: «{1}» номи файлда икки марта", e.row, e.value),
        nameTaken: tt("{0}-қатор: «{1}» номи бошқа авиакомпанияда бор", e.row, e.value),
      }[e.error]);
      throw new FormError(tt("Импорт бекор қилинди, ҳеч нарса ёзилмади. {0}", plan.errors.slice(0, 10).map(msg).join('; ')));
    }
    const done = await prisma.$transaction(async (tx) => {
      const out: { action: string; row: { id: number }; before?: unknown }[] = [];
      for (const r of plan.create) out.push({ action: 'IMPORT_CREATE', row: await tx.airline.create({ data: { code: r.code, name: r.name, active: r.active } }) });
      for (const r of plan.update) out.push({ action: 'IMPORT_UPDATE', row: await tx.airline.update({ where: { id: r.id }, data: { name: r.name, active: r.active } }), before: existing.find((e) => e.id === r.id) });
      return out;
    });
    for (const d of done) await audit(s.uid, 'Airline', d.row.id, d.action, d.row, d.before);
    return tt("Импорт: {0} та қўшилди, {1} та янгиланди, {2} та ўзгаришсиз", plan.create.length, plan.update.length, plan.same);
  });
}
