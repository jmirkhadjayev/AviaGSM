// AviaGMS demo ma'lumotlari. Ishga tushirish: npm run db:reset
// Raqamlar TZ maketlariga yaqin qilib tanlangan; T/Y matritsasi va tariflar — DEMO (TZ ilovasi kutilmoqda).
// Davr: ishga tushirish 2025-12-01 → bugun (≈1 yil). Bugungi qoldiqlar TZ maketlaridagidek (teskari hisob bilan).
import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';

const prisma = new PrismaClient();
const D = (s) => new Date(s + 'T00:00:00Z');
const addDays = (s, n) => { const d = D(s); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const at = (day, hour, min = 0) => new Date(D(day).getTime() + (hour * 60 + min) * 60_000 - 5 * 3600_000); // Toshkent vaqti UTC+5
// Demo 2026-12-14 atrofida tuzilgan. O'quv muhitida (AVIAGMS_TRAINING=1) yoki SEED_TODAY berilsa — barcha sanalar shu kunga siljiydi
const BASE_DAY = '2026-12-14';
const tasToday = () => new Date(Date.now() + 5 * 3600_000).toISOString().slice(0, 10);
const TARGET = process.env.SEED_TODAY || (process.env.AVIAGMS_TRAINING === '1' ? tasToday() : BASE_DAY);
if (!/^\d{4}-\d{2}-\d{2}$/.test(TARGET)) throw new Error('SEED_TODAY: YYYY-MM-DD');
const SHIFT = Math.round((D(TARGET) - D(BASE_DAY)) / 86_400_000);
const sh = (s) => addDays(s, SHIFT);
const TODAY = sh(BASE_DAY);
const FROM = sh('2025-12-01').slice(0, 8) + '01'; // ishga tushirish sanasi — doim oy boshi (ochilish qoldig'i shu kun boshiga)
const HIST_FROM = addDays(FROM, -365); // ishga tushirishgacha bo'lgan 12 oylik sarf tarixi (ma'lumot ko'chirish)

// Deterministik tasodif (har safar bir xil demo)
let seed = 20261214;
const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
const between = (a, b) => a + (b - a) * rnd();
const pick = (arr) => arr[Math.floor(rnd() * arr.length)];
const month = (day) => day.slice(0, 7);
const lastDayOf = (m) => new Date(Date.UTC(+m.slice(0, 4), +m.slice(5, 7), 0)).toISOString().slice(0, 10);
const nextMonth = (m) => addDays(lastDayOf(m), 1).slice(0, 7);
// Mavsumiylik: yozda sarf ko'proq (dekabr/noyabr = joriy daraja, TZ 4-rasm raqamlari)
const SEASON = { '01': 0.9, '02': 0.88, '03': 0.94, '04': 1.0, '05': 1.06, '06': 1.17, '07': 1.25, '08': 1.22, '09': 1.1, '10': 1.02, '11': 0.97, '12': 0.97 };
const season = (day) => SEASON[day.slice(5, 7)] / 0.97;

const AIRPORTS = [
  // code, uz, ru, qoldiq (tn), kunlik sarf (tn), TS-1 ulushi, login qo'shimchasi
  ['TAS', 'Тошкент', 'Ташкент', 9820, 1034, 0.86, 'tas'],
  ['SKD', 'Самарқанд', 'Самарканд', 1960, 140, 0.7, 'skd'],
  ['BHK', 'Бухоро', 'Бухара', 1080, 90, 0.7, 'bhk'],
  ['NVI', 'Навоий', 'Навои', 900, 35, 0.7, 'nvi'],
  ['UGC', 'Урганч', 'Ургенч', 520, 80, 0.75, 'ugc'],
  ['NCU', 'Нукус', 'Нукус', 210, 50, 0.8, 'ncu'],
  ['KSQ', 'Қарши', 'Карши', 420, 30, 0.8, 'ksq'],
  ['TMJ', 'Термиз', 'Термез', 380, 35, 0.8, 'tmj'],
  ['FEG', 'Фарғона', 'Фергана', 180, 50, 0.8, 'fer'],
  ['NMA', 'Наманган', 'Наманган', 340, 30, 0.8, 'nma'],
  ['AZN', 'Андижон', 'Андижан', 360, 30, 0.8, 'azn'],
];
const VALLEY = new Set(['FEG', 'NMA', 'AZN']); // TS-1 Farg'ona NQIZ dan

// T/Y matritsasi ($/tn, transit kun) — DEMO. TZ misollari: Termiz 20, Toshkent 23, Farg'ona 37.
const RAIL = {
  'Саракс': { TAS: [23, 7], SKD: [19, 4], BHK: [15, 3], NVI: [17, 4], UGC: [14, 3], NCU: [16, 4], KSQ: [16, 3], TMJ: [20, 4], FEG: [37, 9], NMA: [36, 9], AZN: [38, 9] },
  'Бухоро': { TAS: [18, 4], SKD: [12, 2], BHK: [6, 1], NVI: [8, 1], UGC: [14, 3], NCU: [17, 3], KSQ: [9, 2], TMJ: [14, 3], FEG: [26, 6], NMA: [25, 6], AZN: [27, 6] },
  'Фарғона': { TAS: [16, 3], SKD: [20, 4], BHK: [24, 5], NVI: [22, 5], UGC: [30, 6], NCU: [33, 7], KSQ: [24, 5], TMJ: [27, 6], FEG: [5, 1], NMA: [8, 1], AZN: [8, 1] },
};
const RAIL_2026 = sh('2026-01-01'); // shu kundan joriy tariflar; undan oldin — eski (arzonroq)
const railUsd = (st, ap, day) => (day < RAIL_2026 ? RAIL[st][ap][0] - (RAIL[st][ap][0] >= 20 ? 2 : 1) : RAIL[st][ap][0]);

// Oddiy PDF (hujjatlar namunasi uchun; matn — lotin, standart shrift)
function demoPdf(lines) {
  const esc = (s) => s.replace(/[()\\]/g, '\\$&');
  const stream = `BT /F1 13 Tf 60 770 Td 16 TL ${lines.map((l) => `(${esc(l)}) '`).join(' ')} ET`;
  const objs = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>',
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ];
  let out = '%PDF-1.4\n';
  const offs = [];
  objs.forEach((o, i) => { offs.push(out.length); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const x = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offs.map((o) => String(o).padStart(10, '0') + ' 00000 n \n').join('')}`;
  out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${x}\n%%EOF\n`;
  return Buffer.from(out, 'latin1');
}

async function chunked(model, rows, size = 2000) {
  for (let i = 0; i < rows.length; i += size) await prisma[model].createMany({ data: rows.slice(i, i + size) });
}

async function main() {
  // Demo seed qayta ishga tushirilsa — eski demo ma'lumotlar tozalanadi (faqat dev bazada ishlating!)
  if (process.env.NODE_ENV === 'production' && process.env.AVIAGMS_TRAINING !== '1') throw new Error('Seed production bazada ishga tushirilmaydi (o‘quv muhiti: AVIAGMS_TRAINING=1)');
  const tables = await prisma.$queryRaw`SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`;
  if (tables.length) await prisma.$executeRawUnsafe(`TRUNCATE ${tables.map((t) => `"${t.tablename}"`).join(', ')} RESTART IDENTITY CASCADE`);
  const audits = []; // audit jurnali (oxirida bir yo'la yoziladi)

  // ── Spravochniklar
  const airports = {};
  for (const [code, uz, ru] of AIRPORTS) airports[code] = await prisma.airport.create({ data: { code, nameUz: uz, nameRu: ru } });
  await prisma.airport.create({ data: { code: 'VST', nameUz: 'Восточный объекти', nameRu: 'Объект «Восточный»', kind: 'DEPOT' } });
  const apByCode = (c) => airports[c];

  const grades = {};
  for (const [code, name] of [['TS1', 'ТС-1'], ['RT', 'РТ'], ['JETA1', 'Jet A-1'], ['JETA1_SS', 'Jet A-1 ярим синтетик']])
    grades[code] = await prisma.fuelGrade.create({ data: { code, name } });

  const owners = {};
  for (const [code, name, kind, ex] of [
    ['UZA', 'AO «Uzbekistan Airports»', 'COMPANY', false],
    ['UA', 'Uzbekistan Airways', 'AIRLINE', false],
    ['SEG', 'SEG', 'OTHER', false],
    ['GOV', 'Ҳукумат захираси', 'GOVERNMENT_RESERVE', true],
    ['MO', 'МО', 'DEFENSE', true],
  ]) owners[code] = await prisma.owner.create({ data: { code, name, kind, excludeFromSupply: ex } });

  const airlines = {};
  for (const [code, name, active = true] of [
    ['HY', 'Uzbekistan Airways'], ['C6', 'Centrum Air'], ['HH', 'Qanot Sharq'], ['SU', 'Аэрофлот'], ['TK', 'Turkish Airlines'],
    ['KC', 'Air Astana'], ['FZ', 'flydubai'], ['S7', 'S7 Airlines'], ['U6', 'Уральские авиалинии'], ['CZ', 'China Southern'],
    ['SZ', 'Somon Air'], ['J2', 'AZAL'], ['PC', 'Pegasus'], ['W6', 'Wizz Air'], ['5W', 'Silk Avia'],
    // Qo'shimcha (demo): Toshkent va Samarqandga qatnaydigan aviakompaniyalar
    ['QR', 'Qatar Airways'], ['EK', 'Emirates'], ['KE', 'Korean Air'], ['OZ', 'Asiana Airlines'], ['G9', 'Air Arabia'],
    ['MU', 'China Eastern'], ['CA', 'Air China'], ['6E', 'IndiGo'], ['LH', 'Lufthansa'], ['LO', 'LOT Polish Airlines'],
    ['DP', 'Победа'], ['WZ', 'Red Wings'], ['N4', 'Nordwind'], ['FS', 'FlyArystan'], ['DV', 'SCAT'],
    ['T5', 'Turkmenistan Airlines'], ['7J', 'Tajik Air', false],
  ]) airlines[code] = await prisma.airline.create({ data: { code, name, active } });

  const suppliers = {};
  for (const [code, name, kind, station] of [
    ['BNPZ', 'Бухоро НҚИЗ', 'LOCAL', 'Бухоро'],
    ['FNPZ', 'Фарғона НҚИЗ', 'LOCAL', 'Фарғона'],
    ['IMP1', 'Импорт етказиб берувчи №1', 'IMPORT_USD', 'Саракс'],
    ['IMP2', 'Импорт етказиб берувчи №2', 'IMPORT_UZS', 'Саракс'],
  ]) suppliers[code] = await prisma.supplier.create({ data: { code, name, kind, station } });

  // ── Foydalanuvchilar (demo parol: Avia2026!). Birinchi 9 tasi — oldingi demo bilan bir xil tartibda
  const hash = await bcrypt.hash('Avia2026!', 10);
  const users = {};
  const userDefs = [
    ['admin', 'Тизим администратори', 'ADMIN', null],
    ['rais', 'Раҳбарият', 'MANAGEMENT', null],
    ['logist', 'Логистика мутахассиси', 'LOGISTICS', null],
    ['tijorat', 'Тижорат бўлими', 'COMMERCE', null],
    ['op.fer', 'Оператор (Фарғона)', 'OPERATOR', 'FEG'],
    ['head.fer', 'Аэропорт раҳбари (Фарғона)', 'AIRPORT_HEAD', 'FEG'],
    ['buh.fer', 'Бухгалтер (Фарғона)', 'ACCOUNTANT', 'FEG'],
    ['op.tas', 'Оператор (Тошкент)', 'OPERATOR', 'TAS'],
    ['head.tas', 'Аэропорт раҳбари (Тошкент)', 'AIRPORT_HEAD', 'TAS'],
  ];
  for (const [code, uz, , , , , sfx] of AIRPORTS)
    for (const [p, role, label] of [['op', 'OPERATOR', 'Оператор'], ['head', 'AIRPORT_HEAD', 'Аэропорт раҳбари'], ['buh', 'ACCOUNTANT', 'Бухгалтер']])
      if (!userDefs.some((u) => u[0] === `${p}.${sfx}`)) userDefs.push([`${p}.${sfx}`, `${label} (${uz})`, role, code]);
  for (const [login, fullName, role, ap] of userDefs) {
    users[login] = await prisma.user.create({ data: { login, fullName, role, passwordHash: hash, airportId: ap ? airports[ap].id : null, createdAt: at(addDays(FROM, -10), 10) } });
    audits.push({ userId: null, entity: 'User', entityId: String(users[login].id), action: 'CREATE', after: { login, role }, at: at(addDays(FROM, -10), 10) });
  }
  const sfxOf = Object.fromEntries(AIRPORTS.map((a) => [a[0], a[6]]));
  const opUser = (code) => users[`op.${sfxOf[code]}`];
  const headUser = (code) => users[`head.${sfxOf[code]}`];
  const buhUser = (code) => users[`buh.${sfxOf[code]}`];

  // ── Stavkalar (sanasi bilan; o'zgarsa yangi qator qo'shiladi, eskisi qoladi)
  const RATES = [
    ['BIRJA', 1.5, 1.5, 'Биржа йиғими, $/тн'], ['STATION', 2.3, 2.5, 'Станция, $/тн'], ['IM74', 4.5, 4.5, 'ИМ-74, $/тн'], ['IM40', 5.0, 5.0, 'ИМ-40, $/тн'],
    ['EXCISE_UZS', 300000, 321000, 'Акциз, сўм/тн'], ['VAT_PCT', 12, 12, 'ҚҚС, %'],
    ['EXTRA_DUTY_PCT', 5, 5, 'Қўшимча бож, % (базаси аниқланмаган — ТЗ савол 3)'], ['EXTRA_DUTY_MIN_USD', 90, 90, 'Қўшимча бож минимал, $/тн (ТЗ савол 3)'],
    ['NATURAL_LOSS_NORM_PCT', 0.5, 0.5, 'Йўлдаги табиий йўқотиш нормаси, % (DEMO)'],
  ];
  for (const [key, old, cur, note] of RATES) {
    await prisma.rate.create({ data: { key, value: old, note, validFrom: D(FROM) } });
    await prisma.rate.create({ data: { key, value: cur, note, validFrom: D(RAIL_2026) } });
    audits.push({ userId: users.admin.id, entity: 'Rate', entityId: key, action: 'CREATE', after: { key, value: cur, validFrom: RAIL_2026 }, at: at(addDays(RAIL_2026, -3), 11) });
  }
  const rateSnapAt = (day, usdRate) => ({ usdRate, vatPct: 12, birja: 1.5, station: day < RAIL_2026 ? 2.3 : 2.5, im74: 4.5, im40: 5, exciseUzs: day < RAIL_2026 ? 300000 : 321000, extraDutyPct: 5, extraDutyMinUsd: 90 });

  // MB kursi: kunlik. Oxirgi 60 kun — oldingi demodagidek (11 915 eski kurs → 12 300); undan oldin 12 080 dan sekin pasayish
  const fx = {};
  const fxStart = addDays(FROM, -10);
  const totalDays = Math.round((D(TODAY) - D(fxStart)) / 86_400_000);
  const fxRows = [];
  for (let i = totalDays; i >= 0; i--) {
    const day = addDays(TODAY, -i);
    let rate;
    if (i > 60) { const t = (totalDays - i) / Math.max(1, totalDays - 60); rate = Math.round(12080 - 165 * t + between(-8, 8)); }
    else rate = i > 40 ? 11915 : Math.round(12300 - i * 4 + between(-6, 6));
    if (i === 0) rate = 12300;
    fx[day] = rate;
    fxRows.push({ date: D(day), rate });
    if (day >= FROM) audits.push({ userId: null, entity: 'ExchangeRate', entityId: day, action: 'CBU_SYNC', after: { rate }, at: at(day, 9, 5) });
  }
  await chunked('exchangeRate', fxRows);
  const fxAt = (day) => fx[day] ?? fx[fxStart];

  for (const [station, row] of Object.entries(RAIL))
    for (const [code, [usd, days]] of Object.entries(row)) {
      await prisma.railTariff.create({ data: { fromStation: station, airportId: airports[code].id, usdPerTon: railUsd(station, code, FROM), transitDays: days, validFrom: D(FROM) } });
      await prisma.railTariff.create({ data: { fromStation: station, airportId: airports[code].id, usdPerTon: usd, transitDays: days, validFrom: D(RAIL_2026) } });
    }
  audits.push({ userId: users.logist.id, entity: 'RailTariff', entityId: 'matrix', action: 'UPSERT', after: { validFrom: RAIL_2026, rows: 33 }, at: at(addDays(RAIL_2026, -2), 15) });

  // ── Rezervuarlar
  const tanks = {}; // `${code}:${grade}` -> birinchi rezervuar
  for (const [code, , , stockT, , ts1Share] of AIRPORTS) {
    const ap = airports[code];
    let defs;
    if (code === 'TAS') {
      defs = [
        ['Р-1', 'TS1', 3000, 2_400_000, 60_000], ['Р-2', 'TS1', 3000, 2_400_000, 60_000],
        ['Р-3', 'TS1', 3000, 2_400_000, 60_000], ['Р-4', 'TS1', 3000, 2_400_000, 60_000],
        ['Р-5', 'JETA1', 1000, 800_000, 40_000], ['Р-6', 'JETA1', 1000, 800_000, 40_000],
        ['Р-7', 'JETA1', 1000, 800_000, 40_000, false],
      ];
    } else {
      const ts = Math.ceil((stockT * ts1Share * 1.6) / 2 / 50) * 50; // tn, har bir TS-1 rezervuari
      const jet = Math.max(150, Math.ceil((stockT * (1 - ts1Share) * 1.6) / 50) * 50); // kamida 150 tn: vagon (55–61 tn) to'kilganda sig'sin
      defs = [
        ['Р-1', 'TS1', Math.round(ts / 0.8), ts * 1000, 20_000], ['Р-2', 'TS1', Math.round(ts / 0.8), ts * 1000, 20_000],
        ['Р-3', 'JETA1', Math.round(jet / 0.8), jet * 1000, 15_000],
      ];
    }
    for (const [tc, g, m3, kg, tech, inService = true] of defs) {
      const t = await prisma.tank.create({ data: { airportId: ap.id, code: tc, gradeId: grades[g].id, capacityM3: m3, capacityKg: kg, techKg: tech, inService } });
      tanks[`${code}:${g}`] ??= t;
    }
  }
  const allTanks = await prisma.tank.findMany({ orderBy: [{ airportId: 'asc' }, { code: 'asc' }] });

  // ── Joriy (TZ maketlaridagi) shartnomalar, partiyalar, yo'ldagi vagonlar
  const c1 = await prisma.contract.create({ data: { number: 'БНПЗ-24/31', date: D(sh('2026-11-01')), supplierId: suppliers.BNPZ.id, gradeId: grades.TS1.id, ownerId: owners.UZA.id, volumeKg: 6_000_000, price: 10_000_000, currency: 'UZS', priceWithVat: true } });
  const c2 = await prisma.contract.create({ data: { number: 'Импорт-07', date: D(sh('2026-11-05')), supplierId: suppliers.IMP1.id, gradeId: grades.JETA1.id, ownerId: owners.UZA.id, volumeKg: 3_000_000, price: 780, currency: 'USD', priceWithVat: false, paymentStatus: 'PARTIAL' } });
  const c3 = await prisma.contract.create({ data: { number: 'ФНПЗ-118', date: D(sh('2026-11-20')), supplierId: suppliers.FNPZ.id, gradeId: grades.TS1.id, ownerId: owners.UZA.id, volumeKg: 1_500_000, price: 10_900_000, currency: 'UZS', priceWithVat: true, paymentStatus: 'PAID' } });
  for (const c of [c1, c2, c3]) audits.push({ userId: users.logist.id, entity: 'Contract', entityId: String(c.id), action: 'CREATE', after: { number: c.number }, at: at(c.date.toISOString().slice(0, 10), 11) });

  const b = {};
  for (const [code, c, ap] of [['БНПЗ-24/31·TAS', c1, 'TAS'], ['БНПЗ-24/31·NCU', c1, 'NCU'], ['Импорт-07·TAS', c2, 'TAS'], ['Импорт-07·SKD', c2, 'SKD'], ['ФНПЗ-118·NMA', c3, 'NMA']])
    b[code] = await prisma.batch.create({ data: { code, contractId: c.id, airportId: airports[ap].id } });

  const wagonDefs = [
    ['74125530', 'EN-881204', 'БНПЗ-24/31·TAS', 'Бухоро', 'TAS', 58200, sh('2026-12-09'), 'IN_TRANSIT', null, false],
    ['74128812', 'EN-881377', 'Импорт-07·TAS', 'Саракс', 'TAS', 60100, sh('2026-12-04'), 'IN_TRANSIT', null, true],
    ['51190274', 'EN-880951', 'ФНПЗ-118·NMA', 'Фарғона', 'NMA', 54700, sh('2026-12-12'), 'ARRIVED', null, false],
    ['74120017', 'EN-880702', 'Импорт-07·SKD', 'Саракс', 'SKD', 59800, sh('2026-12-03'), 'ACCEPTED', 59640, false],
    ['51194410', 'EN-881530', 'БНПЗ-24/31·NCU', 'Бухоро', 'NCU', 57900, sh('2026-12-13'), 'IN_TRANSIT', null, false],
    // Farg'ona Jet A-1: yo'ldagi ikki vagon rezervuarga sig'maydi — «жой етмайди» ogohlantirishi namunasi
    ['74128890', 'EN-881390', 'Импорт-07·TAS', 'Саракс', 'FEG', 59300, sh('2026-12-08'), 'IN_TRANSIT', null, true],
  ];
  // Qo'shimcha yo'ldagi vagonlar (panel uchun)
  for (let i = 0; i < 14; i++) {
    const ap = ['TAS', 'TAS', 'SKD', 'NVI', 'UGC', 'NCU', 'FEG'][i % 7];
    const jet = i % 3 === 0;
    wagonDefs.push([String(74130000 + i * 37), `EN-88${2000 + i}`, jet ? 'Импорт-07·TAS' : 'БНПЗ-24/31·TAS', jet ? 'Саракс' : 'Бухоро', ap, Math.round(between(54, 61) * 1000), addDays(TODAY, -Math.floor(between(0, 4))), 'IN_TRANSIT', null, jet]);
  }
  const wagons = {};
  for (const [number, enakl, bc, from, ap, w, shipped, status, fact, st1] of wagonDefs) {
    const [, transit] = RAIL[from][ap];
    wagons[number] = await prisma.wagon.create({
      data: {
        number, enakl, batchId: b[bc].id, airportId: airports[ap].id, fromStation: from, enaklWeightKg: w, factWeightKg: fact,
        shippedAt: D(shipped), expectedAt: D(addDays(shipped, transit + 1)), status, hasSt1: st1,
        arrivedAt: status === 'ACCEPTED' || status === 'ARRIVED' ? D(addDays(shipped, transit + 1)) : null,
      },
    });
    audits.push({ userId: users.logist.id, entity: 'Wagon', entityId: String(wagons[number].id), action: 'CREATE', after: { number, enakl }, at: at(shipped, 12) });
  }

  // ── Operatsiyalar: FROM..TODAY, har bir aeroport × marka
  const airlineCodes = Object.keys(airlines).filter((c) => airlines[c].active);
  const ops = [];
  const openings = [];
  const IN_TYPES = new Set(['DRAIN', 'TRANSFER_IN', 'LOAN_RETURN_IN', 'INVENTORY_SURPLUS']);
  const counted = (o) => o.status !== 'CANCELLED';
  const sign = (o) => (IN_TYPES.has(o.type) ? 1 : -1);
  const extras = {
    // Perebroska: Farg'ona -> Namangan 40 tn (3 dekabr), ikki tomonlama yozuv
    'FEG:TS1': [{ day: sh('2026-12-03'), hour: 14, type: 'TRANSFER_OUT', counterAirportId: airports.NMA.id, massKg: 40_000, docNo: 'ПБ-2026-031' }],
    'NMA:TS1': [{ day: sh('2026-12-03'), hour: 16, type: 'TRANSFER_IN', counterAirportId: airports.FEG.id, massKg: 40_000, docNo: 'ПБ-2026-031' }],
    // Qarz: Toshkent SEG ga 6 tn berdi, 2 dekabrda qaytarildi
    'TAS:TS1': [
      { day: sh('2026-11-28'), hour: 12, type: 'LOAN_OUT', counterOwnerId: owners.SEG.id, massKg: 6_000, docNo: 'ҚР-114' },
      { day: sh('2026-12-02'), hour: 12, type: 'LOAN_RETURN_IN', counterOwnerId: owners.SEG.id, massKg: 6_000, docNo: 'ҚР-114/1' },
    ],
    // Qabul qilingan vagon slivi (Samarqand)
    'SKD:JETA1': [{ day: sh('2026-12-08'), hour: 11, type: 'DRAIN', wagonId: wagons['74120017'].id, volumeL: 74_550, densityKgM3: 800.0, temperatureC: 3, massKg: 59_640, docNo: 'СЛ-74120017' }],
  };
  const addExtra = (k, o) => (extras[k] ??= []).push(o);
  const curMonth = month(TODAY);
  const months = [];
  for (let m = month(FROM); m <= curMonth; m = nextMonth(m)) months.push(m);
  const closedMonths = months.filter((m) => m < curMonth); // joriy oydan oldingilar yopilgan (buxgalteriya oyning 5–8 kunida yopadi)

  // Har oyda perebroskalar (joriy oydan tashqari — u yerda yuqoridagi namuna bor)
  const TRANSFER_ROUTES = [['TAS', 'SKD', 'TS1', 35, 60], ['TAS', 'NCU', 'TS1', 20, 40], ['BHK', 'NVI', 'JETA1', 10, 20], ['FEG', 'NMA', 'TS1', 15, 35], ['SKD', 'KSQ', 'TS1', 15, 30], ['TAS', 'UGC', 'JETA1', 15, 30], ['BHK', 'TMJ', 'TS1', 15, 30]];
  let pbNo = 1;
  for (const m of closedMonths) {
    for (let k = 0; k < 2; k++) {
      const [fromAp, toAp, g, lo, hi] = pick(TRANSFER_ROUTES);
      const day = `${m}-${String(Math.floor(between(4, 26))).padStart(2, '0')}`;
      const massKg = Math.round(between(lo, hi)) * 1000;
      const docNo = `ПБ-${m.slice(0, 4)}-${String(pbNo++).padStart(3, '0')}`;
      addExtra(`${fromAp}:${g}`, { day, hour: 13, type: 'TRANSFER_OUT', counterAirportId: airports[toAp].id, massKg, docNo });
      addExtra(`${toAp}:${g}`, { day, hour: 18, type: 'TRANSFER_IN', counterAirportId: airports[fromAp].id, massKg, docNo });
    }
  }
  // Qarzlar: har 2 oyda SEG/UA bilan; oktyabrda Buxoro SEG ga bergan 8 tn hali qaytmagan (qarzdorlik namunasi)
  let qrNo = 60;
  for (const [i, m] of closedMonths.entries()) {
    if (i % 2) continue;
    const [ap, g, cp] = pick([['TAS', 'TS1', 'SEG'], ['TAS', 'JETA1', 'UA'], ['SKD', 'TS1', 'SEG'], ['UGC', 'TS1', 'SEG']]);
    const day = `${m}-${String(Math.floor(between(3, 15))).padStart(2, '0')}`;
    const massKg = Math.round(between(4, 12)) * 1000;
    const docNo = `ҚР-${qrNo++}`;
    addExtra(`${ap}:${g}`, { day, hour: 12, type: 'LOAN_OUT', counterOwnerId: owners[cp].id, massKg, docNo });
    addExtra(`${ap}:${g}`, { day: addDays(day, Math.floor(between(3, 10))), hour: 12, type: 'LOAN_RETURN_IN', counterOwnerId: owners[cp].id, massKg, docNo: `${docNo}/1` });
  }
  addExtra('BHK:TS1', { day: sh('2026-10-20'), hour: 12, type: 'LOAN_OUT', counterOwnerId: owners.SEG.id, massKg: 8_000, docNo: 'ҚР-108' });
  // Oy oxiri inventarizatsiyasi (yopilgan oylar): kichik ortiqcha/kamomad akti
  const invPlan = []; // { code, g, day, diffKg }
  for (const [code, , , stockT, , ts1Share] of AIRPORTS)
    for (const [g, share] of [['TS1', ts1Share], ['JETA1', 1 - ts1Share]])
      for (const m of closedMonths) {
        const day = lastDayOf(m);
        let diffKg = Math.round(stockT * share * 1000 * between(-0.0007, 0.0004));
        if (!diffKg) diffKg = -37;
        invPlan.push({ code, g, day, diffKg });
        addExtra(`${code}:${g}`, { day, hour: 21, type: diffKg > 0 ? 'INVENTORY_SURPLUS' : 'INVENTORY_SHORTAGE', massKg: Math.abs(diffKg), docNo: `ИНВ-${code}-${m.replace('-', '')}`, note: 'Ой охири инвентаризацияси', inv: true });
      }

  // Toshkent: jami Jet A-1 1 400 tn (3-rasm), shundan UA 184 tn; TS-1 dan 500 tn Hukumat zaxirasi
  const targetOverride = { 'TAS:JETA1': 1_400_000 - 184_120, 'TAS:TS1': 8_420_000 - 500_000 };
  const genDrains = []; // vagoni keyin yaratiladigan slivlar
  for (const [code, , , stockT, dailyT, ts1Share] of AIRPORTS) {
    const ap = airports[code];
    const myAirlines = code === 'TAS' ? airlineCodes.slice(0, 10).concat(['QR', 'EK', 'KE', 'LH', 'MU']) : code === 'SKD' ? ['HY', 'C6', 'TK', 'SU', 'DP'] : ['HY', 'C6', airlineCodes[2 + (ap.id % 10)]];
    for (const [g, share] of [['TS1', ts1Share], ['JETA1', 1 - ts1Share]]) {
      const tank = tanks[`${code}:${g}`];
      const target = targetOverride[`${code}:${g}`] ?? Math.round(stockT * share * 1000);
      const dailyBase = dailyT * share * 1000;
      const list = [...(extras[`${code}:${g}`] ?? [])];
      // Taxminiy qoldiq simulyatsiyasi (sliv qachon kerakligini aniqlash uchun): qoldiq maqsaddan pastga tushsa vagon to'kiladi
      let sim = target;
      const extraNet = (d) => list.filter((o) => o.day === d).reduce((s, o) => s + sign(o) * o.massKg, 0);
      let day = FROM;
      let dayIdx = 0;
      while (day <= TODAY) {
        sim += extraNet(day);
        const isToday = day === TODAY;
        const dayTotal = dailyBase * season(day) * between(0.85, 1.15) * (isToday ? 0.4 : 1);
        const n = Math.min(myAirlines.length, code === 'TAS' ? 6 : 2 + Math.floor(between(0, 2)));
        for (let k = 0; k < n; k++) {
          const density = Math.round(between(788, 802) * 10) / 10;
          const mass = dayTotal / n * between(0.7, 1.3);
          const volumeL = Math.round(mass / density * 1000);
          const al = myAirlines[(k + dayIdx) % myAirlines.length];
          const winter = ['12', '01', '02'].includes(day.slice(5, 7)), summer = ['06', '07', '08'].includes(day.slice(5, 7));
          list.push({ day, type: 'REFUEL', volumeL, densityKgM3: density, temperatureC: Math.round(between(winter ? -4 : summer ? 22 : 8, winter ? 6 : summer ? 36 : 20) * 10) / 10,
            massKg: Math.round(volumeL * density / 1000), airlineId: airlines[al].id, docNo: `${code}-${day.slice(2).replaceAll('-', '')}-${g === 'TS1' ? 'T' : 'J'}${k + 1}`,
            aircraft: ['A-320', 'A-321', 'B-767', 'B-787', 'A-320neo'][k % 5], hour: 6 + k * 2 });
          sim -= list[list.length - 1].massKg;
        }
        if (!isToday) {
          const loss = Math.max(1, Math.round(target * 0.00015 * season(day) + between(0, 10)));
          list.push({ day, type: 'NATURAL_LOSS', massKg: loss, hour: 23 });
          sim -= loss;
        }
        // Sliv: qoldiq maqsaddan pastga tushsa, yetishmovchilikni qoplaydigan vagonlar
        let w = 0;
        while (!isToday && sim < target - 30000) {
          const density = Math.round(between(790, 800) * 10) / 10;
          const volumeL = Math.round(between(56000, 61000) / density * 1000);
          const massKg = Math.round(volumeL * density / 1000);
          const station = g === 'JETA1' ? 'Саракс' : VALLEY.has(code) || (code === 'TAS' && w % 3 === 2) ? 'Фарғона' : 'Бухоро';
          const o = { day, type: 'DRAIN', volumeL, densityKgM3: density, temperatureC: 4, massKg, docNo: `СЛ-${code}-${day.slice(2).replaceAll('-', '')}-${g === 'TS1' ? 'T' : 'J'}${++w}`, hour: 10, station, code, g };
          list.push(o);
          genDrains.push(o);
          sim += massKg;
        }
        day = addDays(day, 1);
        dayIdx++;
      }
      // Tasdiqlangan kunlarni tuzatish tarixi (yopilgan oylarda, har biri oy ichida hal qilingan)
      if (['TAS:TS1', 'SKD:TS1', 'FEG:TS1', 'BHK:JETA1', 'UGC:TS1', 'NCU:TS1'].includes(`${code}:${g}`)) {
        const refuels = list.filter((o) => o.type === 'REFUEL' && o.day < sh('2026-11-01') && Number(o.day.slice(8)) <= 24);
        for (const kind of code === 'TAS' ? ['REPLACE', 'CANCEL', 'REJECT'] : code === 'FEG' ? ['REPLACE', 'REJECT'] : ['REPLACE']) {
          const o = pick(refuels);
          if (o.corr) continue;
          if (kind === 'REPLACE') {
            o.status = 'CANCELLED'; o.corr = 'REPLACE';
            const dv = Math.round(between(3, 8)) * 100 * (rnd() < 0.5 ? -1 : 1);
            const volumeL = o.volumeL + dv;
            list.push({ ...o, status: undefined, corr: 'NEW', volumeL, massKg: Math.round(volumeL * o.densityKgM3 / 1000), hour: o.hour + 0.5, note: 'Тузатиш (тасдиқланган сўров)' });
          } else if (kind === 'CANCEL') {
            // ikki marta kiritilgan order: nusxa storno qilinadi
            list.push({ ...o, docNo: o.docNo, status: 'CANCELLED', corr: 'CANCEL', hour: o.hour + 0.25, dupOf: o });
            o.corr = 'DUP-ORIG';
          } else o.corr = 'REJECT';
        }
      }
      // Qoldiq oxiridan teskari hisoblanadi (bugun = maqsad). Yil oxiriga yaqin ortiqcha sliv butun yo'lni pastga suradi —
      // biror kunda qoldiq juda kamayib ketsa (manfiy), eng oxirgi slivlar olib tashlanadi
      const floor = Math.max(5_000, Math.round(target * 0.15));
      for (;;) {
        const byDay = {};
        for (const o of list) if (counted(o)) byDay[o.day] = (byDay[o.day] ?? 0) + sign(o) * o.massKg;
        const days = Object.keys(byDay).sort();
        let bal = target, min = Infinity;
        for (let i = days.length - 1; i >= 0; i--) { min = Math.min(min, bal); bal -= byDay[days[i]]; } // bal — kun boshidagi qoldiq
        min = Math.min(min, bal);
        if (min >= floor) break;
        const lastDrain = list.map((o, i) => [o, i]).filter(([o]) => o.type === 'DRAIN' && o.station).pop();
        if (!lastDrain) break;
        list.splice(lastDrain[1], 1);
        genDrains.splice(genDrains.indexOf(lastDrain[0]), 1);
      }
      // Ochilish qoldig'i: oxirgi qoldiq aynan maqsadga teng bo'lishi uchun teskari hisob
      const net = list.filter(counted).reduce((s, o) => s + sign(o) * o.massKg, 0);
      const opening = target - net;
      openings.push({ airportId: ap.id, gradeId: grades[g].id, ownerId: owners.UZA.id, asOf: D(FROM), massKg: opening });
      for (const o of list) ops.push({ tankId: tank.id, ...o, airportId: ap.id, gradeId: grades[g].id, ownerId: owners.UZA.id, _code: code, _g: g, _opening: opening });
    }
  }
  // Boshqa egalar: Toshkentda UA Jet A-1 va Hukumat zaxirasi TS-1 (ta'minlanganlikdan ayiriladi)
  const otherOwners = { 'TAS:JETA1': 184_120, 'TAS:TS1': 500_000, 'SKD:TS1': 120_000 };
  openings.push({ airportId: airports.TAS.id, gradeId: grades.JETA1.id, ownerId: owners.UA.id, asOf: D(FROM), massKg: 184_120 });
  openings.push({ airportId: airports.TAS.id, gradeId: grades.TS1.id, ownerId: owners.GOV.id, asOf: D(FROM), massKg: 500_000 });
  openings.push({ airportId: airports.SKD.id, gradeId: grades.TS1.id, ownerId: owners.MO.id, asOf: D(FROM), massKg: 120_000 });
  await prisma.openingBalance.createMany({ data: openings });

  // Ishga tushirishgacha 12 oylik sarf tarixi (ta'minlanganlik birinchi kundan to'g'ri)
  const hist = [];
  for (const [code, , , , dailyT, ts1Share] of AIRPORTS)
    for (const [g, share] of [['TS1', ts1Share], ['JETA1', 1 - ts1Share]])
      for (let d = HIST_FROM; d < FROM; d = addDays(d, 1))
        hist.push({ airportId: airports[code].id, gradeId: grades[g].id, day: D(d), massKg: Math.round(dailyT * share * 1000 * season(d) * between(0.85, 1.15) * 0.96) });
  await chunked('consumptionHistory', hist);

  // ── Oylik shartnomalar va partiyalar: har bir slivga vagon (E-nakl bo'yicha)
  const supplierFor = (o) => (o.g === 'JETA1' ? (Number(month(o.day).slice(5)) % 2 ? suppliers.IMP1 : suppliers.IMP2) : o.station === 'Фарғона' ? suppliers.FNPZ : suppliers.BNPZ);
  const contractKey = (o) => `${month(o.day)}|${supplierFor(o).code}`;
  const shippedBy = {};
  for (const o of genDrains) shippedBy[contractKey(o)] = (shippedBy[contractKey(o)] ?? 0) + Math.round(o.massKg * 1.012); // E-nakl vazni fakt vazndan biroz ko'p + rad etilganlar
  const prevMonth = closedMonths[closedMonths.length - 1];
  const contracts = {};
  let fnpzNo = 100;
  const priceOf = (sup, k) => sup.code === 'BNPZ' ? 9_800_000 + k * 20_000 : sup.code === 'FNPZ' ? 10_400_000 + k * 40_000
    : sup.code === 'IMP1' ? [755, 760, 770, 790, 800, 815, 830, 820, 800, 790, 780, 780, 775][k % 13] : 9_650_000 + k * 25_000;
  for (const [k, m] of months.entries()) {
    for (const sup of [suppliers.BNPZ, suppliers.FNPZ, suppliers.IMP1, suppliers.IMP2]) {
      const shipped = shippedBy[`${m}|${sup.code}`];
      if (!shipped) continue;
      const yy = m.slice(2, 4), mm = m.slice(5, 7);
      const number = sup.code === 'BNPZ' ? `БНПЗ-${yy}/${mm}` : sup.code === 'FNPZ' ? `ФНПЗ-${++fnpzNo}` : sup.code === 'IMP1' ? `Импорт-${yy}/${mm}` : `Импорт-С-${yy}/${mm}`;
      const done = m < (prevMonth ?? m);
      const volumeKg = done ? Math.ceil(shipped / 100_000) * 100_000 : Math.ceil((shipped * 1.3) / 1_000_000) * 1_000_000;
      const date = addDays(`${m}-01`, -7);
      const row = await prisma.contract.create({ data: {
        number, date: D(date), supplierId: sup.id, gradeId: sup.kind === 'LOCAL' ? grades.TS1.id : grades.JETA1.id, ownerId: owners.UZA.id, volumeKg,
        price: priceOf(sup, k), currency: sup.kind === 'IMPORT_USD' ? 'USD' : 'UZS', priceWithVat: sup.kind === 'LOCAL',
        paymentStatus: done ? 'PAID' : m === prevMonth ? 'PARTIAL' : 'UNPAID', closed: done,
      } });
      contracts[`${m}|${sup.code}`] = { row, sup, k, m, done, batches: {} };
      audits.push({ userId: users.logist.id, entity: 'Contract', entityId: String(row.id), action: 'CREATE', after: { number, volumeKg }, at: at(date, 11) });
    }
  }
  // Vagonlar
  const wagonRows = [];
  const wagonOfDoc = {}; // sliv hujjati → vagon raqami
  let wn = 0;
  for (const o of genDrains) {
    const c = contracts[contractKey(o)];
    let batch = c.batches[o.code];
    if (!batch) {
      batch = await prisma.batch.create({ data: { code: `${c.row.number}·${o.code}`, contractId: c.row.id, airportId: airports[o.code].id } });
      c.batches[o.code] = batch;
      audits.push({ userId: users.logist.id, entity: 'Batch', entityId: String(batch.id), action: 'CREATE', after: { code: batch.code }, at: at(c.row.date.toISOString().slice(0, 10), 11, 30) });
    }
    const [, transit] = RAIL[o.station][o.code];
    const shipped = addDays(o.day, -(transit + 1));
    const number = String(52_000_000 + (wn++) * 13);
    const enakl = Math.round(o.massKg * (1 + between(0.0005, 0.0045)));
    wagonOfDoc[o.docNo] = number;
    wagonRows.push({ number, enakl: `EN-${String(700_000 + wn).padStart(6, '0')}`, batchId: batch.id, airportId: airports[o.code].id, fromStation: o.station,
      enaklWeightKg: enakl, factWeightKg: o.massKg, shippedAt: D(shipped), expectedAt: D(addDays(shipped, transit + 1)), arrivedAt: D(o.day),
      status: 'ACCEPTED', hasSt1: o.g === 'JETA1' && rnd() < 0.75 });
    // har ~150 vagondan biri sifat bo'yicha rad etilgan (sliv qilinmagan)
    if (rnd() < 0.007) wagonRows.push({ number: String(52_000_000 + (wn++) * 13), enakl: `EN-${String(700_000 + wn).padStart(6, '0')}`, batchId: batch.id, airportId: airports[o.code].id,
      fromStation: o.station, enaklWeightKg: Math.round(between(55, 61) * 1000), factWeightKg: null, shippedAt: D(addDays(shipped, -1)), expectedAt: D(addDays(shipped, transit)),
      arrivedAt: D(addDays(o.day, -1)), status: 'REJECTED', hasSt1: false });
  }
  const wagonId = {};
  for (let i = 0; i < wagonRows.length; i += 2000) {
    const rows = await prisma.wagon.createManyAndReturn({ data: wagonRows.slice(i, i + 2000), select: { id: true, number: true } });
    for (const r of rows) wagonId[r.number] = r.id;
  }
  for (const w of wagonRows) audits.push({ userId: users.logist.id, entity: 'Wagon', entityId: String(wagonId[w.number]), action: w.status === 'REJECTED' ? 'REJECT' : 'IMPORT', after: { number: w.number, status: w.status }, at: new Date(w.shippedAt.getTime() + 9 * 3600_000) });

  // ── Tannarx varaqlari va hujjatlar
  const rateSnap = rateSnapAt(TODAY, 12300);
  const docs = [];
  const docRow = (batch, kind, day, extra = {}) => {
    const number = `${kind.slice(0, 3)}-${batch.id}-${day.replaceAll('-', '')}`;
    const data = demoPdf(['AviaGMS - DEMO hujjat', `Turi: ${kind}`, `Raqami: ${number}`, `Partiya ID: ${batch.id}`, `Sana: ${day}`, 'Namuna fayl: haqiqiy hujjat emas.']);
    docs.push({ batchId: batch.id, kind, number, fileName: `${kind.toLowerCase()}-${batch.id}.pdf`, mime: 'application/pdf', size: data.length, data, uploadedById: users.logist.id, createdAt: at(day, 15), ...extra });
  };
  await prisma.costSheet.create({ data: {
    batchId: b['Импорт-07·TAS'].id,
    forecast: { kind: 'IMPORT_USD', price: 780, priceWithVat: false, railUsd: 23, hasSt1: true, rates: rateSnap },
    fact: { kind: 'IMPORT_USD', price: 780, priceWithVat: false, railUsd: 24.8, hasSt1: true, rates: rateSnap },
    locked: true, lockedAt: D(sh('2026-12-10')),
  } });
  for (const kind of ['INVOICE', 'QUALITY_PASSPORT', 'CUSTOMS_DECL', 'RAIL_INVOICE', 'ST1']) docRow(b['Импорт-07·TAS'], kind, sh('2026-12-09'));
  await prisma.costSheet.create({ data: {
    batchId: b['ФНПЗ-118·NMA'].id,
    forecast: { kind: 'LOCAL', price: 10_900_000, priceWithVat: true, railUsd: 8, hasSt1: false, rates: rateSnap },
  } });
  await prisma.costSheet.create({ data: {
    batchId: b['БНПЗ-24/31·TAS'].id,
    forecast: { kind: 'LOCAL', price: 10_000_000, priceWithVat: true, railUsd: 18, hasSt1: false, rates: rateSnap },
  } });
  docRow(b['БНПЗ-24/31·TAS'], 'INVOICE', sh('2026-11-03'));
  const costRows = [];
  for (const c of Object.values(contracts)) {
    const cDay = c.row.date.toISOString().slice(0, 10);
    const endDay = lastDayOf(c.m);
    for (const [code, batch] of Object.entries(c.batches)) {
      const st = c.sup.station;
      const hasSt1 = c.sup.kind === 'IMPORT_USD' && wagonRows.filter((w) => w.batchId === batch.id && w.hasSt1).length * 2 >= wagonRows.filter((w) => w.batchId === batch.id).length;
      const base = { kind: c.sup.kind, price: Number(c.row.price), priceWithVat: c.row.priceWithVat, hasSt1 };
      const forecast = { ...base, railUsd: railUsd(st, code, cDay), rates: rateSnapAt(cDay, fxAt(cDay)) };
      const isPrev = c.m === prevMonth;
      const fact = c.done || isPrev ? { ...base, railUsd: Math.round((railUsd(st, code, endDay) + between(0, 2.2)) * 10) / 10, rates: rateSnapAt(endDay, fxAt(endDay)) } : undefined;
      const lockDay = addDays(endDay, 12);
      costRows.push({ batchId: batch.id, forecast, fact, locked: c.done, lockedAt: c.done ? at(lockDay, 16) : null });
      // Hujjatlar: yopilganlarda to'liq; o'tgan oyda T/Y hisob-fakturasi hali yo'q; joriy oyda — faqat invoys
      const kinds = c.done
        ? (c.sup.kind === 'IMPORT_USD' ? ['INVOICE', 'QUALITY_PASSPORT', 'CUSTOMS_DECL', 'RAIL_INVOICE', ...(hasSt1 ? ['ST1'] : [])] : ['INVOICE', 'QUALITY_PASSPORT', 'WAYBILL', 'RAIL_INVOICE'])
        : isPrev ? (c.sup.kind === 'IMPORT_USD' ? ['INVOICE', 'QUALITY_PASSPORT', 'CUSTOMS_DECL'] : ['INVOICE', 'QUALITY_PASSPORT', 'WAYBILL']) : ['INVOICE'];
      for (const [i, kind] of kinds.entries()) docRow(batch, kind, addDays(kind === 'RAIL_INVOICE' || kind === 'CUSTOMS_DECL' ? endDay : cDay, kind === 'RAIL_INVOICE' ? 8 : i + 1));
      if (c.done) audits.push({ userId: users.logist.id, entity: 'CostSheet', entityId: String(batch.id), action: 'LOCK', after: { railUsd: fact.railUsd }, at: at(lockDay, 16) });
    }
  }
  await chunked('costSheet', costRows, 500);
  await chunked('document', docs, 200);
  for (const d of docs) audits.push({ userId: d.uploadedById, entity: 'Document', entityId: String(d.batchId), action: 'UPLOAD', after: { kind: d.kind, fileName: d.fileName }, at: d.createdAt });

  // Sotuv narxlari ($/tn, QQSsiz) — Tijorat har oy kiritadi
  for (const [k, m] of months.entries()) {
    if (m === curMonth) continue;
    const validFrom = D(`${m}-01`);
    await prisma.salePrice.create({ data: { gradeId: grades.TS1.id, usdPerTon: Math.round((850 + k * 2.5) * 100) / 100, validFrom } });
    await prisma.salePrice.create({ data: { gradeId: grades.JETA1.id, usdPerTon: Math.round((872 + k * 2) * 100) / 100, validFrom } });
    await prisma.salePrice.create({ data: { gradeId: grades.JETA1.id, airportId: airports.TAS.id, usdPerTon: Math.round((888 + k * 1.4) * 100) / 100, validFrom } });
    audits.push({ userId: users.tijorat.id, entity: 'SalePrice', entityId: m, action: 'CREATE', after: { month: m }, at: at(addDays(`${m}-01`, -2), 14) });
  }
  await prisma.salePrice.create({ data: { gradeId: grades.JETA1.id, airportId: airports.TAS.id, usdPerTon: 905, validFrom: D(sh('2026-12-01')) } });
  await prisma.salePrice.create({ data: { gradeId: grades.TS1.id, usdPerTon: 880, validFrom: D(sh('2026-12-01')) } });
  await prisma.salePrice.create({ data: { gradeId: grades.TS1.id, airportId: airports.NMA.id, usdPerTon: 789, validFrom: D(sh('2026-12-01')) } });

  // ── Operatsiyalarni yozish. Holatlar: bugun — yuborilgan; kecha Urganch — tasdiqlanmagan; qolgani — tasdiqlangan
  const yesterday = addDays(TODAY, -1);
  const strip = ({ hour, station, code, g, wagonNumber, corr, dupOf, inv, _code, _g, _opening, status, ...o }) => o;
  const opRows = ops.map((o) => {
    const pending = o.day === TODAY || (o.day === yesterday && o.airportId === airports.UGC.id);
    const hour = o.hour ?? 9;
    return {
      ...strip(o), day: D(o.day), at: new Date(D(o.day).getTime() + Math.round(hour * 60) * 60_000 - 5 * 3600_000),
      wagonId: o.wagonId ?? (o.type === 'DRAIN' && wagonOfDoc[o.docNo] ? wagonId[wagonOfDoc[o.docNo]] : null),
      status: o.status ?? (pending ? 'SUBMITTED' : 'APPROVED'), createdById: opUser(o._code).id,
      createdAt: new Date(D(o.day).getTime() + Math.round(hour * 60 + 10) * 60_000 - 5 * 3600_000),
    };
  });
  await chunked('operation', opRows);

  // Tuzatish so'rovlari (tarix) + joriy kutilayotgan so'rov
  for (const o of ops.filter((x) => x.corr && x.corr !== 'NEW' && x.corr !== 'DUP-ORIG')) {
    const code = o._code;
    const target = await prisma.operation.findFirst({ where: { airportId: o.airportId, docNo: o.docNo, status: o.corr === 'REJECT' ? 'APPROVED' : 'CANCELLED', gradeId: o.gradeId } });
    const reqDay = addDays(o.day, Math.floor(between(1, 4)));
    let newOp = null;
    if (o.corr === 'REPLACE') {
      newOp = await prisma.operation.findFirst({ where: { airportId: o.airportId, docNo: o.docNo, status: 'APPROVED', gradeId: o.gradeId } });
      await prisma.operation.update({ where: { id: newOp.id }, data: { correctsId: target.id, createdAt: at(reqDay, 15) } });
    }
    const reason = o.corr === 'REPLACE' ? `Ордер ${o.docNo}: ҳажм хато киритилган, тўғриси — ордер нусхаси бўйича`
      : o.corr === 'CANCEL' ? `Ордер ${o.docNo} икки марта киритилган — нусхасини сторно қилиш`
      : `Ордер ${o.docNo}: зичлик 795 бўлиши керак (лаборатория паспорти)`;
    const req = await prisma.correctionRequest.create({ data: {
      operationId: target.id, airportId: o.airportId, kind: o.corr === 'CANCEL' ? 'CANCEL' : 'REPLACE', reason,
      proposed: o.corr === 'CANCEL' ? null : { volumeL: newOp?.volumeL ?? target.volumeL, densityKgM3: o.corr === 'REJECT' ? 795 : Number(target.densityKgM3), temperatureC: target.temperatureC === null ? null : Number(target.temperatureC), massKg: newOp?.massKg ?? target.massKg, ownerId: target.ownerId, airlineId: target.airlineId, docNo: target.docNo, aircraft: target.aircraft },
      status: o.corr === 'REJECT' ? 'REJECTED' : 'APPROVED', requestedById: opUser(code).id, requestedAt: at(reqDay, 10),
      decidedById: headUser(code).id, decidedAt: at(reqDay, 15), newOperationId: newOp?.id ?? null,
      decisionComment: o.corr === 'REJECT' ? 'Паспортда зичлик тўғри — ўзгартириш керак эмас' : 'Ордер нусхаси билан солиштирилди',
    } });
    audits.push({ userId: opUser(code).id, entity: 'CorrectionRequest', entityId: String(req.id), action: 'CREATE', after: { reason }, at: at(reqDay, 10) });
    audits.push({ userId: headUser(code).id, entity: 'CorrectionRequest', entityId: String(req.id), action: o.corr === 'REJECT' ? 'REJECT' : 'APPROVE', after: { newOperationId: newOp?.id ?? null }, at: at(reqDay, 15) });
    if (o.corr !== 'REJECT') audits.push({ userId: headUser(code).id, entity: 'Operation', entityId: String(target.id), action: o.corr === 'CANCEL' ? 'CANCEL' : 'CORRECTION', after: { status: 'CANCELLED' }, at: at(reqDay, 15) });
  }
  {
    // Farg'ona, oxirgi tasdiqlangan zapravka — ordenda hajm 500 l kam (hali hal qilinmagan)
    const op = await prisma.operation.findFirst({ where: { airportId: airports.FEG.id, type: 'REFUEL', status: 'APPROVED' }, orderBy: [{ day: 'desc' }, { at: 'desc' }] });
    if (op) {
      await prisma.correctionRequest.create({
        data: {
          operationId: op.id, airportId: op.airportId, kind: 'REPLACE', requestedById: users['op.fer'].id,
          reason: `Ордер ${op.docNo ?? ''}: ҳажм ${(op.volumeL - 500).toLocaleString('ru-RU')} л, хато ${op.volumeL.toLocaleString('ru-RU')} л киритилган`,
          proposed: { volumeL: op.volumeL - 500, densityKgM3: Number(op.densityKgM3), temperatureC: op.temperatureC === null ? null : Number(op.temperatureC), massKg: op.massKg, ownerId: op.ownerId, airlineId: op.airlineId, docNo: op.docNo, aircraft: op.aircraft },
        },
      });
    }
  }

  // Kunlarni tasdiqlash: har kuni aeroport rahbari ertasi kuni ertalab tasdiqlaydi
  const approvals = [];
  for (const [code] of AIRPORTS) {
    for (let d = FROM; d < TODAY; d = addDays(d, 1)) {
      const pending = d === yesterday && code === 'UGC';
      approvals.push({ airportId: airports[code].id, day: D(d), status: pending ? 'PENDING' : 'APPROVED', userId: pending ? null : headUser(code).id, decidedAt: pending ? null : at(addDays(d, 1), 9, Math.floor(between(0, 50))) });
      audits.push({ userId: opUser(code).id, entity: 'Operation', entityId: `${airports[code].id}:${d}`, action: 'SUBMIT', after: { day: d }, at: at(d, 20, 30) });
      if (!pending) audits.push({ userId: headUser(code).id, entity: 'DayApproval', entityId: `${airports[code].id}:${d}`, action: 'APPROVE', after: { comment: null }, at: approvals[approvals.length - 1].decidedAt });
    }
    approvals.push({ airportId: airports[code].id, day: D(TODAY), status: 'PENDING' });
  }
  await chunked('dayApproval', approvals);

  // ── Rezervuar o'lchovlari. Oy oxiri inventarizatsiyasi: o'lchov = hisob qoldig'i + farq + texnologik qoldiq
  {
    const key = (o) => `${o.airportId}:${o.gradeId}`;
    const byKey = {};
    for (const o of opRows) if (o.status !== 'CANCELLED' && o.ownerId === owners.UZA.id) (byKey[key(o)] ??= []).push(o);
    const openingOf = (apId, gId) => openings.filter((x) => x.airportId === apId && x.gradeId === gId).reduce((s, x) => s + x.massKg, 0);
    const meas = [];
    for (const p of invPlan) {
      const apId = airports[p.code].id, gId = grades[p.g].id;
      const cutoff = at(p.day, 20);
      const book = openingOf(apId, gId) + (byKey[`${apId}:${gId}`] ?? []).filter((o) => o.at < cutoff).reduce((s, o) => s + (IN_TYPES.has(o.type) ? 1 : -1) * o.massKg, 0);
      const ts = allTanks.filter((t) => t.airportId === apId && t.gradeId === gId && t.inService);
      const physical = book + p.diffKg + ts.reduce((s, t) => s + t.techKg, 0);
      const cap = ts.reduce((s, t) => s + t.capacityKg, 0);
      let left = physical;
      const summer = ['06', '07', '08'].includes(p.day.slice(5, 7));
      for (const [i, t] of ts.entries()) {
        const want = i === ts.length - 1 ? left : Math.round((physical * t.capacityKg) / cap);
        const density = Math.round(between(792, 800) * 10) / 10;
        let volumeL = Math.round((want * 1000) / density), massKg = Math.round((volumeL * density) / 1000);
        while (massKg < want) { volumeL++; massKg = Math.round((volumeL * density) / 1000); }
        while (massKg > want) { volumeL--; massKg = Math.round((volumeL * density) / 1000); }
        left -= massKg;
        meas.push({ tankId: t.id, airportId: apId, at: cutoff, volumeL, densityKgM3: density, temperatureC: Math.round(between(summer ? 24 : 2, summer ? 32 : 12) * 10) / 10, massKg, createdById: opUser(p.code).id, note: 'Ой охири инвентаризацияси' });
      }
      audits.push({ userId: headUser(p.code).id, entity: 'Operation', entityId: `${apId}:${p.day}`, action: 'INVENTORY_ACT', after: { grade: p.g, diffKg: p.diffKg }, at: at(p.day, 21) });
    }
    await chunked('tankMeasurement', meas);

    // Toshkent Jet A-1, bugun 20:00 — inventarizatsiya namunasi (−420 kg kamomad)
    const apId = airports.TAS.id, gId = grades.JETA1.id;
    const book = openings.filter((o) => o.airportId === apId && o.gradeId === gId).reduce((s, o) => s + o.massKg, 0)
      + opRows.filter((o) => o.airportId === apId && o.gradeId === gId && o.status !== 'CANCELLED').reduce((s, o) => s + (IN_TYPES.has(o.type) ? 1 : -1) * o.massKg, 0);
    const jt = allTanks.filter((t) => t.airportId === apId && t.gradeId === gId && t.inService);
    const cap = jt.reduce((s, t) => s + t.capacityKg, 0);
    const physical = book + jt.reduce((s, t) => s + t.techKg, 0) - 420;
    let left = physical;
    for (const [i, t] of jt.entries()) {
      const target = i === jt.length - 1 ? left : Math.round((physical * t.capacityKg) / cap);
      const density = 798.0;
      // massa hajmdan hisoblanadi (1 kg aniqlik): oxirgi rezervuarda yaxlitlash farqi hajm orqali tuzatiladi
      let volumeL = Math.round((target * 1000) / density), massKg = Math.round((volumeL * density) / 1000);
      while (massKg < target) { volumeL++; massKg = Math.round((volumeL * density) / 1000); }
      while (massKg > target) { volumeL--; massKg = Math.round((volumeL * density) / 1000); }
      left -= massKg;
      await prisma.tankMeasurement.create({ data: { tankId: t.id, airportId: apId, at: new Date(D(TODAY).getTime() + 15 * 3600_000), volumeL, densityKgM3: density, temperatureC: 6.5, massKg, createdById: users['op.tas'].id } });
    }
  }

  // ── Kalibrovka jadvali (DEMO): Toshkent Р-5, Р-6 — vertikal silindr, balandligi 12 000 mm,
  // pastki 300 mm konussimon (kvadratik), yuqorisi chiziqli. Haqiqiy jadvallar — aeroport metrologiyasidan.
  for (const code of ['Р-5', 'Р-6']) {
    const t = await prisma.tank.findFirst({ where: { airportId: airports.TAS.id, code } });
    const H = 12_000, V = t.capacityM3 * 1000, v300 = (V * 300) / H;
    const data = [];
    for (let mm = 0; mm <= H; mm += 100) data.push({ tankId: t.id, levelMm: mm, volumeL: Math.round(mm <= 300 ? v300 * (mm / 300) ** 2 : (V * mm) / H) });
    await prisma.tankCalibration.createMany({ data });
    audits.push({ userId: users.admin.id, entity: 'TankCalibration', entityId: String(t.id), action: 'REPLACE', after: { rows: data.length }, at: at(addDays(FROM, -3), 12) });
  }

  // ── Oylarni yopish (ketma-ket) va oy oxiri qoldiqlari (snapshot)
  // Vostochniy (TZ savoli 6) hali ishga tushmagan — u yerda oylar yopilmaydi
  const allAirports = await prisma.airport.findMany({ where: { kind: 'AIRPORT' } });
  const closes = [];
  for (const m of closedMonths)
    for (const a of allAirports) {
      const code = a.code;
      const closedAt = at(addDays(lastDayOf(m), Math.floor(between(5, 8))), 17);
      closes.push({ airportId: a.id, month: m, closedById: buhUser(code).id, closedAt });
      audits.push({ userId: buhUser(code).id, entity: 'MonthClose', entityId: `${a.id}:${m}`, action: 'CLOSE', after: { month: m }, at: closedAt });
    }
  await chunked('monthClose', closes);
  if (closedMonths.length)
    await prisma.$executeRawUnsafe(`
      INSERT INTO "BalanceSnapshot" ("airportId", "gradeId", "ownerId", month, "massKg")
      SELECT k."airportId", k."gradeId", k."ownerId", m.month,
        COALESCE((SELECT sum("massKg") FROM "OpeningBalance" ob WHERE ob."airportId" = k."airportId" AND ob."gradeId" = k."gradeId" AND ob."ownerId" = k."ownerId" AND ob."asOf" <= m.last), 0)
        + COALESCE((SELECT sum(CASE WHEN o.type IN ('DRAIN','TRANSFER_IN','LOAN_RETURN_IN','INVENTORY_SURPLUS') THEN o."massKg" ELSE -o."massKg" END) FROM "Operation" o
            WHERE o."airportId" = k."airportId" AND o."gradeId" = k."gradeId" AND o."ownerId" = k."ownerId" AND o.status IN ('SUBMITTED','APPROVED') AND o.day <= m.last), 0)
      FROM (SELECT DISTINCT "airportId", "gradeId", "ownerId" FROM "Operation" UNION SELECT "airportId", "gradeId", "ownerId" FROM "OpeningBalance") k
      CROSS JOIN (SELECT to_char(d, 'YYYY-MM') AS month, (d + interval '1 month - 1 day')::date AS last
                  FROM generate_series('${closedMonths[0]}-01'::date, '${closedMonths[closedMonths.length - 1]}-01'::date, interval '1 month') d) m`);

  // ── Ogohlantirishlar tarixi (Telegram'ga yuborilgan)
  const alerts = [];
  const alertKeys = new Set();
  for (const m of closedMonths)
    for (let k = 0; k < 4; k++) {
      const day = `${m}-${String(Math.floor(between(2, 27))).padStart(2, '0')}`;
      const kind = pick(['supply', 'supply', 'late', 'space']);
      let key, text, level, airportId;
      if (kind === 'supply') {
        const [code, uz] = pick(AIRPORTS.filter((a) => ['NCU', 'FEG', 'KSQ', 'UGC'].includes(a[0])));
        key = `supply:${code}:${day}`; level = 'RED'; airportId = airports[code].id; text = `${uz}: захира ${between(3, 4.9).toFixed(1)} кунга етади`;
      } else if (kind === 'late') {
        const w = pick(wagonRows.filter((x) => month(x.arrivedAt.toISOString()) === m));
        if (!w) continue;
        key = `late:${wagonId[w.number]}`; level = 'YELLOW'; airportId = w.airportId; text = `Вагон № ${w.number}: ${Math.floor(between(1, 3))} кун кечикмоқда (${AIRPORTS.find((a) => airports[a[0]].id === w.airportId)[1]})`;
      } else {
        key = `space:${airports.TAS.id}:${grades.JETA1.id}:${day}`; level = 'YELLOW'; airportId = airports.TAS.id; text = `Тошкент, Jet A-1: резервуарда ${Math.round(between(90, 160))} тн жой, йўлда ${Math.round(between(200, 320))} тн`;
      }
      if (alertKeys.has(key)) continue;
      alertKeys.add(key);
      alerts.push({ key, level, text, airportId, createdAt: at(day, 9, 15), sentAt: at(day, 9, 15), recipients: Math.floor(between(2, 6)) });
    }
  await chunked('alert', alerts);

  // ── Fon vazifalari (oxirgi 30 kun, har 30 daqiqada; MB kursi har kuni birinchi ishga tushishda)
  const runs = [];
  const now = Date.now();
  for (let t = now - 30 * 86_400_000; t < now - 30 * 60_000; t += 30 * 60_000) {
    const local = new Date(t + 5 * 3600_000);
    const day = local.toISOString().slice(0, 10);
    const first = local.getUTCHours() === 9 && local.getUTCMinutes() < 30;
    const fail = rnd() < 0.01;
    runs.push({ job: 'scheduler', startedAt: new Date(t), durationMs: Math.round(between(first ? 400 : 40, first ? 1800 : 220)), ok: !fail,
      message: fail ? 'MB: fetch failed (cbu.uz javob bermadi)' : first ? `MB ${day}: ${fxAt(day) ?? 12300}; alerts: 0/0` : 'alerts: 0/0' });
  }
  await chunked('jobRun', runs);

  // ── Kirishlar (oxirgi 45 kun, ish kunlari) — audit jurnalida
  for (let d = addDays(TODAY, -45); d <= TODAY; d = addDays(d, 1)) {
    const wd = D(d).getUTCDay();
    if (wd === 0 || wd === 6) continue;
    for (const u of Object.values(users)) if (rnd() < 0.55) audits.push({ userId: u.id, entity: 'User', entityId: String(u.id), action: 'LOGIN', after: null, at: at(d, Math.floor(between(8, 10)), Math.floor(between(0, 59))) });
    if (rnd() < 0.3) { const u = pick(Object.values(users)); audits.push({ userId: u.id, entity: 'User', entityId: String(u.id), action: 'LOGIN_FAILED', after: null, at: at(d, 8, 5) }); }
  }
  for (const a of audits) { if (a.after === null) delete a.after; }
  audits.sort((x, y) => x.at - y.at);
  await chunked('auditLog', audits, 3000);

  console.log(`Seed tayyor (${FROM} — ${TODAY}): ${opRows.length} operatsiya, ${wagonDefs.length + wagonRows.length} vagon, ${Object.keys(contracts).length + 3} shartnoma, ${docs.length} hujjat, ${closes.length} oy yopilishi, ${audits.length} audit yozuvi. Kirish: admin / Avia2026!`);
}

main().catch((e) => { console.error(e); process.exit(1); }).finally(() => prisma.$disconnect());
