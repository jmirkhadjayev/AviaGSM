// Rezervuar kalibrovka jadvali: Excel shablon/eksport, import, sath bo'yicha hajm
import ExcelJS from 'exceljs';
import { prisma } from './prisma';
import { FormError } from './form';
import { validateCalibration, levelToVolume, type CalPoint } from './domain/calibration';
import type { TT } from './i18n/core';

export async function calibrationOf(tankId: number): Promise<CalPoint[]> {
  return prisma.tankCalibration.findMany({ where: { tankId }, orderBy: { levelMm: 'asc' }, select: { levelMm: true, volumeL: true } });
}

/** Sath bo'yicha hajm: jadval bo'lmasa null, chegaradan tashqarida — FormError */
export async function volumeByLevel(tankId: number, levelMm: number, tt: TT): Promise<{ volumeL: number; points: number } | null> {
  const pts = await calibrationOf(tankId);
  if (pts.length < 2) return null;
  const v = levelToVolume(pts, levelMm);
  if (v === null) throw new FormError(tt("Сатҳ {0} мм калибровка жадвали чегарасидан ташқарида ({1}–{2} мм)", levelMm, pts[0].levelMm, pts[pts.length - 1].levelMm));
  return { volumeL: v, points: pts.length };
}

/** Excel: 1-varaq, 1-qator sarlavha, A — sath (mm), B — hajm (l). Butun jadval tekshiriladi. */
export async function parseCalibrationXlsx(buf: Buffer, tt: TT): Promise<CalPoint[]> {
  const wb = new ExcelJS.Workbook();
  try { await wb.xlsx.load(buf as unknown as ArrayBuffer); } catch { throw new FormError(tt("Файл .xlsx форматида эмас")); }
  const ws = wb.worksheets[0];
  if (!ws) throw new FormError(tt("Файлда варақ йўқ"));
  const val = (c: ExcelJS.Cell) => { const v = c.value as unknown; return typeof v === 'object' && v && 'result' in v ? (v as { result: unknown }).result : v; };
  const points: CalPoint[] = [];
  for (let r = 2; r <= ws.rowCount; r++) {
    const row = ws.getRow(r);
    const a = val(row.getCell(1)), b = val(row.getCell(2));
    if ((a === null || a === undefined || a === '') && (b === null || b === undefined || b === '')) continue;
    const mm = Number(String(a).replace(/\s/g, '').replace(',', '.')), l = Number(String(b).replace(/\s/g, '').replace(',', '.'));
    if (!Number.isFinite(mm) || !Number.isFinite(l)) throw new FormError(tt("{0}-қатор: сатҳ ва ҳажм сон бўлиши керак", r));
    points.push({ levelMm: Math.round(mm), volumeL: Math.round(l) });
  }
  if (points.length > 20_000) throw new FormError(tt("Жадвал жуда катта (20 000 қатордан кўп)"));
  const v = validateCalibration(points);
  if (!v.ok) {
    throw new FormError({
      few: tt("Жадвалда камида 2 та нуқта бўлиши керак"),
      value: tt("Нотўғри қиймат (сатҳ {0} мм): сатҳ ва ҳажм манфий бўлмаган бутун сон", v.at ?? ''),
      dupLevel: tt("Сатҳ {0} мм икки марта ёзилган", v.at ?? ''),
      notIncreasing: tt("Сатҳ {0} мм да ҳажм олдинги қатордан катта эмас — жадвални текширинг", v.at ?? ''),
    }[v.error]);
  }
  return v.points;
}

/** Joriy jadval (yoki bo'sh bo'lsa — namunali shablon) */
export async function calibrationXlsx(tankCode: string, points: CalPoint[], tt: TT): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet(tt("Калибровка"));
  ws.columns = [{ width: 14 }, { width: 16 }, { width: 60 }];
  const h = ws.addRow([tt("Сатҳ, мм"), tt("Ҳажм, л"), tt("Резервуар {0}. Ҳар бир қатор — калибровка жадвали нуқтаси; оралиқ қийматлар чизиқли ҳисобланади.", tankCode)]);
  h.font = { bold: true };
  const rows = points.length ? points : [{ levelMm: 0, volumeL: 0 }, { levelMm: 100, volumeL: 7_850 }, { levelMm: 200, volumeL: 15_700 }];
  for (const p of rows) ws.addRow([p.levelMm, p.volumeL]);
  return Buffer.from(await wb.xlsx.writeBuffer());
}
