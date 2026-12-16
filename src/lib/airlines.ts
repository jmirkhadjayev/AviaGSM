// Aviakompaniyalar: foydalanish statistikasi, Excel shablon/eksport va import
import ExcelJS from 'exceljs';
import { prisma } from './prisma';
import { FormError } from './form';
import { COUNTED, D, today } from './queries';
import { normCode, normName, type ImportRow } from './domain/airline';
import type { TT } from './i18n/core';

export interface AirlineUsage { ops: number; lastDay: Date | null; monthKg: number }

/** Har bir aviakompaniya bo'yicha: jami operatsiyalar, oxirgi zapravka kuni, joriy oydagi zapravka (kg) */
export async function airlineUsage(): Promise<Map<number, AirlineUsage>> {
  const monthStart = D(today().slice(0, 8) + '01');
  const [all, month] = await Promise.all([
    prisma.operation.groupBy({ by: ['airlineId'], where: { airlineId: { not: null } }, _count: true, _max: { day: true } }),
    prisma.operation.groupBy({ by: ['airlineId'], where: { airlineId: { not: null }, type: 'REFUEL', status: { in: [...COUNTED] }, day: { gte: monthStart } }, _sum: { massKg: true } }),
  ]);
  const out = new Map<number, AirlineUsage>();
  for (const r of all) out.set(r.airlineId!, { ops: r._count, lastDay: r._max.day, monthKg: 0 });
  for (const r of month) { const u = out.get(r.airlineId!); if (u) u.monthKg = r._sum.massKg ?? 0; }
  return out;
}

/** Joriy ro'yxat Excel'da — o'zgartirib, qayta yuklash mumkin (A — kod, B — nom, C — faol) */
export async function airlinesXlsx(tt: TT): Promise<Buffer> {
  const list = await prisma.airline.findMany({ orderBy: { code: 'asc' } });
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet(tt("Авиакомпаниялар"));
  ws.columns = [{ width: 12 }, { width: 36 }, { width: 10 }, { width: 70 }];
  ws.addRow([tt("Код"), tt("Номи"), tt("Фаол"), tt("Код: IATA (2 белги) ёки ICAO (3 ҳарф). Фаол: 1 — ҳа, 0 — йўқ. Кодда бор ёзув янгиланади, янги код қўшилади. Рўйхатда йўқ авиакомпаниялар ўзгармайди.")]).font = { bold: true };
  for (const a of list) ws.addRow([a.code, a.name, a.active ? 1 : 0]);
  return Buffer.from(await wb.xlsx.writeBuffer());
}

const cellText = (c: ExcelJS.Cell) => {
  const v = c.value as unknown;
  const x = typeof v === 'object' && v && 'result' in v ? (v as { result: unknown }).result : typeof v === 'object' && v && 'richText' in v ? (v as { richText: { text: string }[] }).richText.map((t) => t.text).join('') : v;
  return x === null || x === undefined ? '' : String(x);
};

// «Faol» ustunidagi «yo'q» qiymatlari (kirillchasi kod nuqtalarida: tarjima kaliti emas)
const cp = (...c: number[]) => String.fromCharCode(...c);
const NO_WORDS = ['0', 'false', 'no', "yo'q", cp(0x439, 0x45e, 0x49b), cp(0x43d, 0x435, 0x442)];

export async function parseAirlinesXlsx(buf: Buffer, tt: TT): Promise<ImportRow[]> {
  const wb = new ExcelJS.Workbook();
  try { await wb.xlsx.load(buf as unknown as ArrayBuffer); } catch { throw new FormError(tt("Файл .xlsx форматида эмас")); }
  const ws = wb.worksheets[0];
  if (!ws) throw new FormError(tt("Файлда варақ йўқ"));
  const rows: ImportRow[] = [];
  for (let r = 2; r <= ws.rowCount; r++) {
    const row = ws.getRow(r);
    const code = normCode(cellText(row.getCell(1))), name = normName(cellText(row.getCell(2))), act = cellText(row.getCell(3)).trim().toLowerCase();
    if (!code && !name) continue;
    const active = !NO_WORDS.includes(act);
    rows.push({ row: r, code, name, active });
  }
  if (!rows.length) throw new FormError(tt("Файлда маълумот йўқ"));
  if (rows.length > 2000) throw new FormError(tt("Рўйхат жуда катта (2 000 қатордан кўп)"));
  return rows;
}
