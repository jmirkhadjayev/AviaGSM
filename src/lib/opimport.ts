// Kunlik operatsiyalarni Excel'dan ommaviy kiritish (masalan, yoqilg'i quyish jurnali yoki pilotda qog'ozdan ko'chirish).
// Qoida: bitta xato bo'lsa ham hech narsa yozilmaydi. Qatorlar «Тасдиқланмаган» (SUBMITTED) bo'lib tushadi — rahbar odatdagidek tasdiqlaydi.
import ExcelJS from 'exceljs';
import { prisma } from './prisma';
import { D, today, monthClosed } from './queries';
import { checkOp } from './domain/opcheck';
import { OP_LABEL, type OpType } from './domain/balance';
import { FormError, opCheckText } from './form';
import { ttFor } from '@/lib/i18n/server';
import type { TT } from '@/lib/i18n/core';

export const IMPORT_MAX_ROWS = 2000;
/** Sliv vagon bilan bog'lanadi (vagon qabul qilinadi) — faqat formadan */
const IMPORT_TYPES = (Object.keys(OP_LABEL) as OpType[]).filter((t) => t !== 'DRAIN');

const COLS = ['Сана', 'Вақт', 'Тури', 'Марка', 'Мулк эгаси', 'Резервуар', 'Авиакомпания', 'Борт / ВС', 'Ҳужжат №', 'Ҳажм, л', 'Зичлик, кг/м³', 'Ҳарорат, °C', 'Масса, кг (ҳажмсиз турлар)', 'Контрагент (аэропорт ёки мулк эгаси)', 'Изоҳ'];

export interface ImportRow {
  airportId: number; day: string; at: Date; type: OpType; gradeId: number; ownerId: number; tankId: number | null;
  airlineId: number | null; counterAirportId: number | null; counterOwnerId: number | null;
  aircraft: string | null; docNo: string | null; volumeL: number | null; densityKgM3: number | null; temperatureC: number | null; massKg: number; note: string | null;
}

const norm = (s: string) => s.trim().toLowerCase().replace(/[\s\-–_.«»"']/g, '');

/** Nom bo'yicha qidirish: o'zbekcha, ruscha tarjima yoki kod */
function lookup<T extends { id: number }>(items: T[], keys: (x: T) => (string | null | undefined)[]) {
  const ru = ttFor('ru');
  const m = new Map<string, number>();
  for (const x of items) for (const k of keys(x)) if (k) { m.set(norm(k), x.id); m.set(norm(ru(k)), x.id); }
  return (v: string) => (v ? m.get(norm(v)) ?? null : null);
}

export async function opTemplateXlsx(airportId: number, tt: TT): Promise<Buffer> {
  const [ap, grades, owners, airlines, tanks, airports] = await Promise.all([
    prisma.airport.findUniqueOrThrow({ where: { id: airportId } }),
    prisma.fuelGrade.findMany({ orderBy: { id: 'asc' } }),
    prisma.owner.findMany({ orderBy: { id: 'asc' } }),
    prisma.airline.findMany({ where: { active: true }, orderBy: { name: 'asc' } }),
    prisma.tank.findMany({ where: { airportId, inService: true }, include: { grade: true }, orderBy: { code: 'asc' } }),
    prisma.airport.findMany({ where: { active: true, id: { not: airportId } }, orderBy: { id: 'asc' } }),
  ]);
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet(tt("Операциялар"));
  const h = ws.addRow(COLS.map((c) => tt(c)));
  h.font = { bold: true }; h.alignment = { wrapText: true, vertical: 'top' };
  const g0 = tanks[0]?.grade ?? grades[0];
  const d = today().split('-').reverse().join('.');
  ws.addRow([d, '09:15', tt(OP_LABEL.REFUEL), g0?.name, owners[0]?.name, tanks[0]?.code ?? '', airlines[0]?.name ?? '', 'A320 UK32021', 'ЗП-0001', 12500, 796.4, -3, null, null, null]);
  ws.addRow([d, '20:00', tt(OP_LABEL.NATURAL_LOSS), g0?.name, owners[0]?.name, '', '', '', 'АКТ-1', null, null, null, 35, null, tt("намуна — ўчиринг")]);
  ws.columns.forEach((c, i) => { c.width = [12, 8, 22, 12, 26, 11, 24, 16, 12, 10, 10, 10, 14, 24, 20][i]; });
  ws.views = [{ state: 'frozen', ySplit: 1 }];

  const ref = wb.addWorksheet(tt("Маълумотнома"));
  ref.addRow([tt("{0}: импорт шаблони. Биринчи варақ тўлдирилади, 1-қатор — сарлавҳа. Намуна қаторларни ўчиринг.", tt(ap.nameUz))]).font = { bold: true };
  ref.addRow([tt("Сана: КК.ОО.ЙЙЙЙ, вақт: СС:ДД (Тошкент). Слив — фақат формадан (вагон билан боғланади)")]);
  ref.addRow([]);
  const block = (title: string, vals: string[]) => { ref.addRow([title]).font = { bold: true }; for (const v of vals) ref.addRow([v]); ref.addRow([]); };
  block(tt("Тури"), IMPORT_TYPES.map((t) => tt(OP_LABEL[t])));
  block(tt("Марка"), grades.map((g) => g.name));
  block(tt("Мулк эгаси"), owners.map((o) => tt(o.name)));
  block(tt("Резервуар"), tanks.map((t) => `${t.code} (${tt(t.grade?.name) ?? '—'})`));
  block(tt("Авиакомпания"), airlines.map((a) => `${a.name} (${a.code})`));
  block(tt("Контрагент: аэропорт (переброска)"), airports.map((a) => `${tt(a.nameUz)} (${a.code})`));
  ref.getColumn(1).width = 60;
  return Buffer.from(await wb.xlsx.writeBuffer());
}

const cellStr = (v: ExcelJS.CellValue): string => {
  if (v === null || v === undefined) return '';
  if (v instanceof Date) return v.toISOString();
  if (typeof v === 'object') {
    if ('result' in v) return cellStr(v.result as ExcelJS.CellValue);
    if ('text' in v) return String(v.text);
    if ('richText' in v) return v.richText.map((r) => r.text).join('');
  }
  return String(v).trim();
};
const cellNum = (v: ExcelJS.CellValue): number | null => {
  if (typeof v === 'number') return v;
  const s = cellStr(v).replace(/\s/g, '').replace(',', '.');
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : NaN;
};
function cellDay(v: ExcelJS.CellValue): string | null {
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  const s = cellStr(v);
  let m = s.match(/^(\d{1,2})[./](\d{1,2})[./](\d{4})$/);
  if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return m ? s : null;
}
function cellTime(v: ExcelJS.CellValue): string | null {
  if (v instanceof Date) return v.toISOString().slice(11, 16); // Excel vaqti UTC sifatida o'qiladi
  if (typeof v === 'number' && v >= 0 && v < 1) { const min = Math.round(v * 1440); return `${String(Math.floor(min / 60) % 24).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`; }
  const m = cellStr(v).match(/^(\d{1,2})[:.](\d{2})$/);
  if (!m || Number(m[1]) > 23 || Number(m[2]) > 59) return null;
  return `${m[1].padStart(2, '0')}:${m[2]}`;
}

/** Faylni o'qiydi va to'liq tekshiradi. Xato bo'lsa FormError (birinchi 10 tasi, qator raqami bilan). */
export async function parseOpsXlsx(buf: Buffer, airportId: number, tt: TT): Promise<ImportRow[]> {
  const wb = new ExcelJS.Workbook();
  try { await wb.xlsx.load(buf as unknown as ArrayBuffer); } catch { throw new FormError(tt("Файл .xlsx форматида эмас")); }
  const ws = wb.worksheets[0];
  if (!ws) throw new FormError(tt("Варақ топилмади"));

  const [grades, owners, airlines, tanks, airports] = await Promise.all([
    prisma.fuelGrade.findMany(), prisma.owner.findMany(), prisma.airline.findMany({ where: { active: true } }),
    prisma.tank.findMany({ where: { airportId } }), prisma.airport.findMany({ where: { active: true } }),
  ]);
  const typeOf = lookup(IMPORT_TYPES.map((t, i) => ({ id: i, t })), (x) => [OP_LABEL[x.t], x.t]);
  const gradeOf = lookup(grades, (g) => [g.name, g.code]);
  const ownerOf = lookup(owners, (o) => [o.name, o.code]);
  const airlineOf = lookup(airlines, (a) => [a.name, a.code]);
  const tankOf = lookup(tanks, (t) => [t.code]);
  const airportOf = lookup(airports.filter((a) => a.id !== airportId), (a) => [a.nameUz, a.nameRu, a.code]);
  // "Nom (KOD)" ko'rinishi (ma'lumotnoma varag'idan nusxa) ham qabul qilinadi
  const withCode = (f: (v: string) => number | null) => (v: string) => f(v) ?? f(v.match(/\(([^)]+)\)\s*$/)?.[1] ?? '') ?? f(v.replace(/\s*\([^)]*\)\s*$/, ''));

  const t = today();
  const rows: ImportRow[] = [];
  const errors: string[] = [];
  const err = (r: number, m: string) => { errors.push(tt("{0}-қатор: {1}", r, m)); };
  const docs = new Map<string, number>();
  for (let r = 2; r <= ws.rowCount && errors.length < 10; r++) {
    const row = ws.getRow(r);
    const c = (i: number) => row.getCell(i).value;
    if (COLS.every((_, i) => cellStr(c(i + 1)) === '')) continue;
    if (rows.length >= IMPORT_MAX_ROWS) { errors.push(tt("Бир файлда кўпи билан {0} қатор", IMPORT_MAX_ROWS)); break; }

    const day = cellDay(c(1)), time = cellTime(c(2));
    if (!day) { err(r, tt("сана нотўғри («{0}»), КК.ОО.ЙЙЙЙ", cellStr(c(1)))); continue; }
    if (!time) { err(r, tt("вақт нотўғри («{0}»), СС:ДД", cellStr(c(2)))); continue; }
    if (day > t) { err(r, tt("келажак санаси: {0}", day)); continue; }
    const ti = typeOf(cellStr(c(3)));
    if (ti === null) { err(r, cellStr(c(3)) && /слив/i.test(cellStr(c(3))) ? tt("Слив — фақат формадан (вагон билан боғланади)") : tt("тури топилмади: «{0}»", cellStr(c(3)))); continue; }
    const type = IMPORT_TYPES[ti];
    const gradeId = gradeOf(cellStr(c(4)));
    if (!gradeId) { err(r, tt("марка топилмади: «{0}»", cellStr(c(4)))); continue; }
    const ownerId = ownerOf(cellStr(c(5)));
    if (!ownerId) { err(r, tt("мулк эгаси топилмади: «{0}»", cellStr(c(5)))); continue; }
    let tankId: number | null = null;
    if (cellStr(c(6))) {
      tankId = withCode(tankOf)(cellStr(c(6)).replace(/\s*\(.*$/, ''));
      if (!tankId) { err(r, tt("резервуар топилмади: «{0}»", cellStr(c(6)))); continue; }
      const tank = tanks.find((x) => x.id === tankId)!;
      if (tank.gradeId && tank.gradeId !== gradeId) { err(r, tt("{0} резервуари бошқа марка учун", tank.code)); continue; }
    }
    const airlineId = cellStr(c(7)) ? withCode(airlineOf)(cellStr(c(7))) : null;
    if (cellStr(c(7)) && !airlineId) { err(r, tt("авиакомпания топилмади: «{0}»", cellStr(c(7)))); continue; }
    const cp = cellStr(c(14));
    const counterAirportId = type.startsWith('TRANSFER') && cp ? withCode(airportOf)(cp) : null;
    const counterOwnerId = type.startsWith('LOAN') && cp ? withCode(ownerOf)(cp) : null;
    if (cp && type.startsWith('TRANSFER') && !counterAirportId) { err(r, tt("контрагент аэропорт топилмади: «{0}»", cp)); continue; }
    if (cp && type.startsWith('LOAN') && !counterOwnerId) { err(r, tt("контрагент мулк эгаси топилмади: «{0}»", cp)); continue; }
    if (counterOwnerId && counterOwnerId === ownerId) { err(r, tt("контрагент мулк эгасининг ўзи бўлмаслиги керак")); continue; }

    const volumeL = cellNum(c(10)), density = cellNum(c(11)), temperature = cellNum(c(12)), mass = cellNum(c(13));
    if ([volumeL, density, temperature, mass].some((n) => Number.isNaN(n))) { err(r, tt("сон нотўғри ёзилган")); continue; }
    if (volumeL !== null && !Number.isInteger(volumeL)) { err(r, tt("ҳажм бутун литрда бўлиши керак")); continue; }
    if (temperature !== null && (temperature < -50 || temperature > 60)) { err(r, tt("ҳарорат −50…60 °C оралиғида бўлиши керак")); continue; }
    const vol = volumeL !== null && density !== null;
    const chk = checkOp({ type, volumeL: vol ? volumeL : null, density: vol ? density : null, massKg: vol ? null : mass === null ? null : Math.round(mass), airlineId: type === 'REFUEL' ? airlineId : null, counterAirportId, counterOwnerId });
    if (!chk.ok) { err(r, opCheckText(chk.error, tt)); continue; }

    const docNo = cellStr(c(9)) || null;
    if (docNo) {
      const k = `${type}:${docNo}`;
      if (docs.has(k)) { err(r, tt("ҳужжат № {0} файлда такрорланган ({1}-қатор)", docNo, docs.get(k))); continue; }
      docs.set(k, r);
    }
    rows.push({
      airportId, day, at: new Date(`${day}T${time}:00+05:00`), type, gradeId, ownerId, tankId,
      airlineId: type === 'REFUEL' ? airlineId : null, counterAirportId, counterOwnerId,
      aircraft: cellStr(c(8)) || null, docNo, volumeL: vol ? volumeL : null, densityKgM3: vol ? density : null,
      temperatureC: temperature, massKg: chk.mass, note: cellStr(c(15)) || null,
    });
  }
  if (errors.length) throw new FormError(tt("Импорт бекор қилинди, ҳеч нарса ёзилмади. {0}", errors.join('; ')));
  if (rows.length === 0) throw new FormError(tt("Файлда операция қатори йўқ"));

  // Kunlar: yopilgan oy yoki tasdiqlangan kunga kiritilmaydi
  const days = [...new Set(rows.map((x) => x.day))].sort();
  const approved = await prisma.dayApproval.findMany({ where: { airportId, day: { in: days.map(D) }, status: 'APPROVED' } });
  if (approved.length) throw new FormError(tt("Импорт бекор қилинди: {0} кун(лар) тасдиқланган. Раҳбар кунни қайтаргач киритинг", approved.map((a) => a.day.toISOString().slice(0, 10)).join(', ')));
  for (const d of days) if (await monthClosed(airportId, d)) throw new FormError(tt("Импорт бекор қилинди: {0} — ой ёпилган", d));

  // Takror: shu aeroportda shu tur va hujjat raqami bilan operatsiya bor (storno qilinganidan tashqari)
  const withDoc = rows.filter((x) => x.docNo);
  if (withDoc.length) {
    const dup = await prisma.operation.findFirst({
      where: { airportId, status: { not: 'CANCELLED' }, OR: withDoc.map((x) => ({ type: x.type, docNo: x.docNo })) },
      select: { docNo: true, day: true },
    });
    if (dup) throw new FormError(tt("Импорт бекор қилинди: ҳужжат № {0} аввал киритилган ({1})", dup.docNo, dup.day.toISOString().slice(0, 10)));
  }
  return rows;
}
