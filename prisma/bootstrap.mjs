// Production uchun boshlang'ich ma'lumot: spravochniklar va birinchi administrator.
// Demo seed'dan farqli: hech narsani o'chirmaydi, mavjud yozuvlarga tegmaydi (qayta ishga tushirish xavfsiz).
// Ishga tushirish:  ADMIN_LOGIN=admin ADMIN_PASSWORD='...' node prisma/bootstrap.mjs
// T/Y matritsasi, rezervuarlar, shartnomalar — tizim ichida (Справочниклар) yoki ma'lumot ko'chirish orqali kiritiladi.
import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';

const prisma = new PrismaClient();
const D = (s) => new Date(s + 'T00:00:00Z');

const AIRPORTS = [
  ['TAS', 'Тошкент', 'Ташкент'], ['SKD', 'Самарқанд', 'Самарканд'], ['BHK', 'Бухоро', 'Бухара'], ['NVI', 'Навоий', 'Навои'],
  ['UGC', 'Урганч', 'Ургенч'], ['NCU', 'Нукус', 'Нукус'], ['KSQ', 'Қарши', 'Карши'], ['TMJ', 'Термиз', 'Термез'],
  ['FEG', 'Фарғона', 'Фергана'], ['NMA', 'Наманган', 'Наманган'], ['AZN', 'Андижон', 'Андижан'],
];

async function main() {
  let n = 0;
  const ensure = async (model, where, data) => {
    if (!(await prisma[model].findUnique({ where }))) { await prisma[model].create({ data: { ...where, ...data } }); n++; }
  };
  for (const [code, uz, ru] of AIRPORTS) await ensure('airport', { code }, { nameUz: uz, nameRu: ru });
  await ensure('airport', { code: 'VST' }, { nameUz: 'Восточный объекти', nameRu: 'Объект «Восточный»', kind: 'DEPOT' });
  for (const [code, name] of [['TS1', 'ТС-1'], ['RT', 'РТ'], ['JETA1', 'Jet A-1'], ['JETA1_SS', 'Jet A-1 ярим синтетик']]) await ensure('fuelGrade', { code }, { name });
  for (const [code, name, kind, ex] of [
    ['UZA', 'AO «Uzbekistan Airports»', 'COMPANY', false], ['UA', 'Uzbekistan Airways', 'AIRLINE', false],
    ['GOV', 'Ҳукумат захираси', 'GOVERNMENT_RESERVE', true], ['MO', 'МО', 'DEFENSE', true],
  ]) await ensure('owner', { code }, { name, kind, excludeFromSupply: ex });
  for (const [code, name, kind, station] of [['BNPZ', 'Бухоро НҚИЗ', 'LOCAL', 'Бухоро'], ['FNPZ', 'Фарғона НҚИЗ', 'LOCAL', 'Фарғона']])
    await ensure('supplier', { code }, { name, kind, station });

  // Stavkalar (TZ qiymatlari). Faqat shu kalit bo'yicha birorta qator bo'lmasa qo'shiladi; keyin — Справочниклар'da sanasi bilan
  const from = process.env.RATES_FROM ?? new Date().toISOString().slice(0, 10);
  for (const [key, value, note] of [
    ['BIRJA', 1.5, 'Биржа йиғими, $/тн'], ['STATION', 2.5, 'Станция, $/тн'], ['IM74', 4.5, 'ИМ-74, $/тн'], ['IM40', 5.0, 'ИМ-40, $/тн'],
    ['EXCISE_UZS', 321000, 'Акциз, сўм/тн'], ['VAT_PCT', 12, 'ҚҚС, %'],
    ['EXTRA_DUTY_PCT', 5, 'Қўшимча бож, % (ТЗ савол 3)'], ['EXTRA_DUTY_MIN_USD', 90, 'Қўшимча бож минимал, $/тн (ТЗ савол 3)'],
    ['NATURAL_LOSS_NORM_PCT', 0.5, 'Йўлдаги табиий йўқотиш нормаси, % — тасдиқлансин'],
  ]) if (!(await prisma.rate.findFirst({ where: { key } }))) { await prisma.rate.create({ data: { key, value, note, validFrom: D(from) } }); n++; }

  // Birinchi administrator (agar umuman admin bo'lmasa)
  if (!(await prisma.user.findFirst({ where: { role: 'ADMIN' } }))) {
    const login = process.env.ADMIN_LOGIN, password = process.env.ADMIN_PASSWORD;
    if (!login || !password) throw new Error('ADMIN_LOGIN va ADMIN_PASSWORD berilmagan — administrator yaratilmadi');
    if (password.length < 12 || !/\d/.test(password) || !/\D/.test(password)) throw new Error('ADMIN_PASSWORD kamida 12 belgi, harf va raqam bo\'lsin');
    await prisma.user.create({ data: { login, fullName: 'Тизим администратори', role: 'ADMIN', passwordHash: await bcrypt.hash(password, 10) } });
    n++;
    console.log(`Administrator yaratildi: ${login}. Birinchi kirishda 2FA ni yoqing.`);
  }
  console.log(`Bootstrap tayyor: ${n} ta yangi yozuv.`);
}

main().catch((e) => { console.error(e.message ?? e); process.exitCode = 1; }).finally(() => prisma.$disconnect());
