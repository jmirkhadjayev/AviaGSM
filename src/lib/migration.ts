// Ishga tushirishda ma'lumot ko'chirish (Excel): ochilish qoldiqlari va oldingi sarf tarixi.
// Qoidalar:
//  - Qoldiq — aeroport × marka × ega bo'yicha, ishga tushirish kuni BOSHIGA. Bir aeroport uchun bitta sana.
//  - Aeroportda operatsiya bo'lsa, qoldiqni o'zgartirib bo'lmaydi (aks holda tarix buziladi).
//  - Sarf tarixi faqat ishga tushirish sanasidan OLDINGI kunlar uchun (qoldiqqa ta'sir qilmaydi, faqat ta'minlanganlik uchun).
//  - Bitta qatorda xato bo'lsa — hech narsa yozilmaydi. Qayta import — shu aeroport/davr qatorlari almashtiriladi.
import ExcelJS from 'exceljs';
import { prisma } from './prisma';
import { D, iso } from './queries';
import { getTT } from '@/lib/i18n/server';

export const SHEET_OPEN = 'Қолдиқлар';
export const SHEET_HIST = 'Сарф';
const OPEN_COLS = ['Аэропорт (код)', 'Марка (код)', 'Мулк эгаси (код)', 'Сана (кун боши)', 'Масса, кг'];
const HIST_COLS = ['Сана', 'Аэропорт (код)', 'Марка (код)', 'Авиакомпания (код, ихтиёрий)', 'Масса, кг'];

async function refs() {
  const [airports, grades, owners, airlines] = await Promise.all([
    prisma.airport.findMany({ orderBy: { id: 'asc' } }), prisma.fuelGrade.findMany({ orderBy: { id: 'asc' } }),
    prisma.owner.findMany({ orderBy: { id: 'asc' } }), prisma.airline.findMany({ orderBy: { id: 'asc' } }),
  ]);
  return { airports, grades, owners, airlines };
}

export async function migrationTemplate(): Promise<Buffer> {
  const tt = await getTT();
  const r = await refs();
  const wb = new ExcelJS.Workbook();
  const head = (ws: ExcelJS.Worksheet, cols: string[]) => {
    ws.addRow(cols);
    ws.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
    ws.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E3A5F' } };
    ws.columns.forEach((c) => { c.width = 24; });
    ws.views = [{ state: 'frozen', ySplit: 1 }];
  };
  head(wb.addWorksheet(SHEET_OPEN), OPEN_COLS.map((c) => tt(c)));
  head(wb.addWorksheet(SHEET_HIST), HIST_COLS.map((c) => tt(c)));
  const help = wb.addWorksheet(tt("Йўриқнома"));
  help.columns = [{ width: 110 }];
  for (const l of [
    tt("AviaGMS — ишга тушириш учун маълумот кўчириш шаблони"),
    '',
    tt("«{0}»: ишга тушириш куни БОШИДАГИ қолдиқ, аэропорт × марка × мулк эгаси бўйича, кг. Бир аэропорт учун битта сана.", SHEET_OPEN),
    tt("   Аэропортда операция киритилган бўлса, қолдиқни ўзгартириб бўлмайди."),
    tt("   Қолдиқ технологик (ўлик) қолдиқсиз ёзилади — у резервуар справочнигида алоҳида юритилади."),
    tt("«{0}»: ишга туширишдан ОЛДИНГИ кунлик заправка (сарф), кг. Камида охирги 30 кун — таъминланганлик биринчи кундан тўғри ҳисобланиши учун.", SHEET_HIST),
    tt("   Бу маълумот қолдиққа таъсир қилмайди. Қайта импорт қилинса, шу аэропорт ва давр қаторлари алмаштирилади."),
    tt("Сана: КК.ОО.ЙЙЙЙ ёки Excel санаси. Масса: бутун кг. Кодлар — «Кодлар» варағида."),
    tt("Битта қаторда хато бўлса, ҳеч нарса ёзилмайди — хато қаторлар рўйхати кўрсатилади."),
  ]) help.addRow([l]);
  help.getRow(1).font = { bold: true, size: 13 };
  const codes = wb.addWorksheet(tt("Кодлар"));
  codes.addRow([tt("Аэропорт"), tt("Номи"), '', tt("Марка"), tt("Номи"), '', tt("Мулк эгаси"), tt("Номи"), '', tt("Авиакомпания"), tt("Номи")]);
  codes.getRow(1).font = { bold: true };
  const n = Math.max(r.airports.length, r.grades.length, r.owners.length, r.airlines.length);
  for (let i = 0; i < n; i++) {
    codes.addRow([r.airports[i]?.code, r.airports[i]?.nameUz, '', r.grades[i]?.code, r.grades[i]?.name, '', r.owners[i]?.code, r.owners[i]?.name, '', r.airlines[i]?.code, r.airlines[i]?.name]);
  }
  codes.columns.forEach((c) => { c.width = 16; });
  return Buffer.from(await wb.xlsx.writeBuffer());
}

const cellStr = (v: ExcelJS.CellValue) =>
  (v === null || v === undefined ? '' : v instanceof Date ? iso(v) : typeof v === 'object' && 'result' in v ? String(v.result ?? '') : typeof v === 'object' && 'text' in v ? String(v.text) : String(v)).trim();
const toDay = (v: ExcelJS.CellValue) => {
  if (v instanceof Date) return iso(v);
  const s = cellStr(v);
  const m = s.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/);
  const d = m ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : s;
  return /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(D(d).getTime()) && iso(D(d)) === d ? d : null;
};
const toKg = (v: ExcelJS.CellValue) => {
  const s = cellStr(v).replace(/\s/g, '').replace(',', '.');
  const n = Number(s);
  return s && Number.isFinite(n) && Number.isInteger(n) ? n : null;
};

export interface MigrationResult { openings: number; openingAirports: string[]; history: number; historyAirports: string[] }

export class MigrationError extends Error {}

export async function importMigration(buf: Buffer, userId: number): Promise<MigrationResult> {
  const tt = await getTT();
  const wb = new ExcelJS.Workbook();
  try { await wb.xlsx.load(buf as unknown as ArrayBuffer); } catch { throw new MigrationError(tt("Файл .xlsx форматида эмас")); }
  const wsOpen = wb.getWorksheet(SHEET_OPEN), wsHist = wb.getWorksheet(SHEET_HIST);
  if (!wsOpen && !wsHist) throw new MigrationError(tt("«{0}» ёки «{1}» варағи топилмади. Шаблондан фойдаланинг", SHEET_OPEN, SHEET_HIST));
  const r = await refs();
  const errors: string[] = [];
  const err = (sheet: string, row: number, msg: string) => { if (errors.length < 10) errors.push(tt("{0}, {1}-қатор: {2}", sheet, row, msg)); };

  // ── Qoldiqlar
  const openings: { airportId: number; gradeId: number; ownerId: number; asOf: string; massKg: number }[] = [];
  const seen = new Set<string>();
  wsOpen?.eachRow((row, i) => {
    if (i === 1) return;
    const [apC, gC, oC] = [1, 2, 3].map((c) => cellStr(row.getCell(c).value));
    if (!apC && !gC && !oC) return;
    const ap = r.airports.find((x) => x.code === apC), g = r.grades.find((x) => x.code === gC), o = r.owners.find((x) => x.code === oC);
    const asOf = toDay(row.getCell(4).value), kg = toKg(row.getCell(5).value);
    if (!ap) return err(SHEET_OPEN, i, tt("аэропорт «{0}» топилмади", apC));
    if (!g) return err(SHEET_OPEN, i, tt("марка «{0}» топилмади", gC));
    if (!o) return err(SHEET_OPEN, i, tt("мулк эгаси «{0}» топилмади", oC));
    if (!asOf) return err(SHEET_OPEN, i, tt("сана нотўғри"));
    if (kg === null || kg < 0) return err(SHEET_OPEN, i, tt("масса манфий бўлмаган бутун кг бўлиши керак"));
    const k = `${ap.id}:${g.id}:${o.id}`;
    if (seen.has(k)) return err(SHEET_OPEN, i, tt("{0}/{1}/{2} такрорланган", apC, gC, oC));
    seen.add(k);
    openings.push({ airportId: ap.id, gradeId: g.id, ownerId: o.id, asOf, massKg: kg });
  });
  const openAps = [...new Set(openings.map((o) => o.airportId))];
  const goLive = new Map<number, string>();
  for (const apId of openAps) {
    const dates = [...new Set(openings.filter((o) => o.airportId === apId).map((o) => o.asOf))];
    const code = r.airports.find((a) => a.id === apId)!.code;
    if (dates.length > 1) errors.push(tt("{0}: {1} учун бир нечта сана ({2}) — битта бўлиши керак", SHEET_OPEN, code, dates.join(', ')));
    goLive.set(apId, dates[0]);
  }
  if (openAps.length) {
    const withOps = await prisma.operation.groupBy({ by: ['airportId'], where: { airportId: { in: openAps } }, _count: true });
    for (const w of withOps) errors.push(tt("{0}: операциялар киритилган ({1} та) — қолдиқни ўзгартириб бўлмайди", r.airports.find((a) => a.id === w.airportId)!.code, w._count));
    // Yopilgan oy bo'lsa — qoldiq snapshot'i allaqachon saqlangan, boshlang'ich qoldiq o'zgarmaydi
    const withClose = await prisma.monthClose.groupBy({ by: ['airportId'], where: { airportId: { in: openAps } }, _count: true });
    for (const w of withClose) errors.push(tt("{0}: ёпилган ой бор — қолдиқни ўзгартириб бўлмайди", r.airports.find((a) => a.id === w.airportId)!.code));
  }
  // Fayldagi qoldig'i yo'q aeroportlar uchun bazadagi ishga tushirish sanasi
  for (const o of await prisma.openingBalance.findMany({ where: { airportId: { notIn: openAps } } })) {
    const d = iso(o.asOf);
    if (!goLive.has(o.airportId) || d < goLive.get(o.airportId)!) goLive.set(o.airportId, d);
  }

  // ── Sarf tarixi
  const history: { airportId: number; gradeId: number; airlineId: number | null; day: string; massKg: number }[] = [];
  const seenH = new Set<string>();
  wsHist?.eachRow((row, i) => {
    if (i === 1) return;
    const [apC, gC, alC] = [2, 3, 4].map((c) => cellStr(row.getCell(c).value));
    const dayRaw = cellStr(row.getCell(1).value);
    if (!dayRaw && !apC && !gC) return;
    const day = toDay(row.getCell(1).value), kg = toKg(row.getCell(5).value);
    const ap = r.airports.find((x) => x.code === apC), g = r.grades.find((x) => x.code === gC);
    const al = alC ? r.airlines.find((x) => x.code === alC) : null;
    if (!day) return err(SHEET_HIST, i, tt("сана нотўғри"));
    if (!ap) return err(SHEET_HIST, i, tt("аэропорт «{0}» топилмади", apC));
    if (!g) return err(SHEET_HIST, i, tt("марка «{0}» топилмади", gC));
    if (alC && !al) return err(SHEET_HIST, i, tt("авиакомпания «{0}» топилмади", alC));
    if (kg === null || kg <= 0) return err(SHEET_HIST, i, tt("масса мусбат бутун кг бўлиши керак"));
    const gl = goLive.get(ap.id);
    if (!gl) return err(SHEET_HIST, i, tt("{0} учун ишга тушириш қолдиғи йўқ — аввал «{1}» варағини тўлдиринг", apC, SHEET_OPEN));
    if (day >= gl) return err(SHEET_HIST, i, tt("сана ишга тушириш санасидан ({0}) олдин бўлиши керак — кейинги кунлар операция сифатида киритилади", gl));
    const k = `${ap.id}:${g.id}:${al?.id ?? '-'}:${day}`;
    if (seenH.has(k)) return err(SHEET_HIST, i, tt("шу кун, аэропорт, марка ва авиакомпания такрорланган"));
    seenH.add(k);
    history.push({ airportId: ap.id, gradeId: g.id, airlineId: al?.id ?? null, day, massKg: kg });
  });

  if (errors.length) throw new MigrationError(tt("Импорт бекор қилинди. {0}", errors.slice(0, 10).join('; ')));
  if (!openings.length && !history.length) throw new MigrationError(tt("Файлда маълумот топилмади"));

  const histAps = [...new Set(history.map((h) => h.airportId))];
  await prisma.$transaction(async (tx) => {
    for (const apId of openAps) {
      await tx.openingBalance.deleteMany({ where: { airportId: apId } });
    }
    if (openings.length) await tx.openingBalance.createMany({ data: openings.map((o) => ({ ...o, asOf: D(o.asOf) })) });
    for (const apId of histAps) {
      const days = history.filter((h) => h.airportId === apId).map((h) => h.day).sort();
      await tx.consumptionHistory.deleteMany({ where: { airportId: apId, day: { gte: D(days[0]), lte: D(days[days.length - 1]) } } });
    }
    if (history.length) await tx.consumptionHistory.createMany({ data: history.map((h) => ({ ...h, day: D(h.day) })) });
    await tx.auditLog.create({ data: { userId, entity: 'Migration', entityId: 'import', action: 'IMPORT', after: {
      openings: openings.length, openingAirports: openAps, history: history.length, historyAirports: histAps,
    } } });
  });
  const code = (id: number) => r.airports.find((a) => a.id === id)!.code;
  return { openings: openings.length, openingAirports: openAps.map(code), history: history.length, historyAirports: histAps.map(code) };
}

/** Holat: har bir obyekt bo'yicha ishga tushirish sanasi, qoldiqlar, sarf tarixi, operatsiyalar */
export async function migrationStatus() {
  const [airports, open, hist, ops] = await Promise.all([
    prisma.airport.findMany({ where: { active: true }, orderBy: { id: 'asc' } }),
    prisma.openingBalance.groupBy({ by: ['airportId'], _sum: { massKg: true }, _count: true, _min: { asOf: true } }),
    prisma.consumptionHistory.groupBy({ by: ['airportId'], _sum: { massKg: true }, _min: { day: true }, _max: { day: true }, _count: true }),
    prisma.operation.groupBy({ by: ['airportId'], _count: true }),
  ]);
  return airports.map((a) => {
    const o = open.find((x) => x.airportId === a.id), h = hist.find((x) => x.airportId === a.id);
    return {
      id: a.id, code: a.code, name: a.nameUz,
      goLive: o?._min.asOf ? iso(o._min.asOf) : null, openRows: o?._count ?? 0, openKg: o?._sum.massKg ?? 0,
      histFrom: h?._min.day ? iso(h._min.day) : null, histTo: h?._max.day ? iso(h._max.day) : null, histKg: h?._sum.massKg ?? 0,
      ops: ops.find((x) => x.airportId === a.id)?._count ?? 0,
    };
  });
}
