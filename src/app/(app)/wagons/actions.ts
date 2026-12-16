'use server';
import ExcelJS from 'exceljs';
import { prisma } from '@/lib/prisma';
import { requireSession } from '@/lib/auth';
import { runForm } from '@/lib/action';
import { D, audit, today } from '@/lib/queries';
import { FormError, int, num, str } from '@/lib/form';
import { prepareWagon, redirectTarget, batchForRedirect } from '@/lib/wagons';
import { getTT } from '@/lib/i18n/server';

const ROLES = ['ADMIN', 'LOGISTICS'] as const;

export async function createWagon(fd: FormData) {
  const tt = await getTT();
  const s = await requireSession([...ROLES]);
  return runForm(fd, '/wagons', async () => {
    const t = num(fd, 'weightT');
    const data = await prepareWagon({
      number: str(fd, 'number'), enakl: str(fd, 'enakl') || null, batchId: int(fd, 'batchId') ?? 0,
      weightKg: t === null ? 0 : Math.round(t * 1000), shippedAt: str(fd, 'shippedAt'), hasSt1: fd.get('hasSt1') === 'on',
    });
    const row = await prisma.wagon.create({ data });
    await audit(s.uid, 'Wagon', row.id, 'CREATE', row);
    return tt("Вагон {0} қўшилди, прогноз: {1}", row.number, row.expectedAt.toISOString().slice(0, 10));
  });
}

const NEXT: Record<string, string[]> = {
  PLANNED: ['IN_TRANSIT'],
  IN_TRANSIT: ['ARRIVED', 'REDIRECTED', 'REJECTED'],
  ARRIVED: ['UNLOADING', 'REJECTED', 'REDIRECTED'],
  UNLOADING: ['REJECTED'],
  REDIRECTED: ['ARRIVED'],
};

export async function changeWagonStatus(fd: FormData) {
  const tt = await getTT();
  const s = await requireSession([...ROLES, 'AIRPORT_HEAD', 'OPERATOR']);
  return runForm(fd, '/wagons', async () => {
    const id = int(fd, 'id')!;
    const to = str(fd, 'status');
    const w = await prisma.wagon.findUniqueOrThrow({ where: { id } });
    // Aeroport xodimlari faqat o'z aeroportiga kelgan vagonni "keldi/slivga tayyor/rad" qiladi
    if ((s.role === 'OPERATOR' || s.role === 'AIRPORT_HEAD') && (w.airportId !== s.airportId || to === 'REDIRECTED')) throw new FormError(tt("Ҳуқуқ йўқ"));
    if (!NEXT[w.status]?.includes(to)) throw new FormError(tt("Бу ҳолатдан ({0}) {1} га ўтиб бўлмайди", w.status, to));
    let data: Record<string, unknown> = { status: to };
    let redirectMsg = '';
    if (to === 'ARRIVED') data.arrivedAt = D(today());
    if (to === 'REDIRECTED') {
      const ap = int(fd, 'airportId');
      if (!ap || ap === w.airportId) throw new FormError(tt("Янги аэропортни танланг"));
      // Yo'lda davom etadi: manzil, ETA va partiya (T/Y prognozi yangi manzil bo'yicha) yangilanadi
      const target = await redirectTarget(id, ap);
      const batch = await batchForRedirect(id, ap);
      data = { ...data, ...target, batchId: batch.id, status: 'IN_TRANSIT' };
      if (batch.created) await audit(s.uid, 'Batch', batch.id, 'CREATE', { code: batch.code, fromWagon: id });
      redirectMsg = tt(" → партия {0}{1}", batch.code, batch.created ? tt(" (янги, прогноз таннарх ҳисобланди)") : '');
    }
    if (to === 'REJECTED' && !str(fd, 'reason')) throw new FormError(tt("Рад этиш сабабини ёзинг (сифат паспорти ва б.)"));
    const row = await prisma.wagon.update({ where: { id }, data });
    await audit(s.uid, 'Wagon', id, to === 'REDIRECTED' ? 'REDIRECT' : 'STATUS', { ...data, reason: str(fd, 'reason') || undefined }, { status: w.status, airportId: w.airportId, batchId: w.batchId });
    return tt("Вагон {0}: ҳолат янгиланди", row.number) + redirectMsg;
  });
}

/**
 * E-nakl Excel importi (API bo'lmasa — TZ 3-bo'lim).
 * Ustunlar (1-qator sarlavha): Вагон | E-nakl | Вазн, кг | Жўнатилган сана | Партия | СТ-1
 * Hamma qator tekshiriladi; bitta xato bo'lsa ham hech narsa yozilmaydi.
 */
export async function importEnakl(fd: FormData) {
  const tt = await getTT();
  const s = await requireSession([...ROLES]);
  return runForm(fd, '/wagons', async () => {
    const file = fd.get('file');
    if (!(file instanceof File) || file.size === 0) throw new FormError(tt("Файл танланмаган"));
    if (file.size > 5 * 1024 * 1024) throw new FormError(tt("Файл 5 МБ дан катта"));
    const wb = new ExcelJS.Workbook();
    try { await wb.xlsx.load(Buffer.from(await file.arrayBuffer()) as unknown as ArrayBuffer); } catch { throw new FormError(tt("Файл .xlsx форматида эмас")); }
    const ws = wb.worksheets[0];
    if (!ws) throw new FormError(tt("Варақ топилмади"));

    const batches = await prisma.batch.findMany({ select: { id: true, code: true } });
    const cellStr = (v: ExcelJS.CellValue) => (v === null || v === undefined ? '' : v instanceof Date ? v.toISOString().slice(0, 10) : typeof v === 'object' && 'text' in v ? String(v.text) : String(v)).trim();
    const toDay = (v: ExcelJS.CellValue) => {
      if (v instanceof Date) return v.toISOString().slice(0, 10);
      const m = cellStr(v).match(/^(\d{2})\.(\d{2})\.(\d{4})$/);
      return m ? `${m[3]}-${m[2]}-${m[1]}` : cellStr(v);
    };

    const rows: Awaited<ReturnType<typeof prepareWagon>>[] = [];
    const errors: string[] = [];
    for (let r = 2; r <= ws.rowCount; r++) {
      const row = ws.getRow(r);
      const number = cellStr(row.getCell(1).value);
      if (!number) continue;
      const batch = batches.find((b) => b.code === cellStr(row.getCell(5).value));
      try {
        if (!batch) throw new FormError(tt("партия «{0}» топилмади", cellStr(row.getCell(5).value)));
        rows.push(await prepareWagon({
          number, enakl: cellStr(row.getCell(2).value) || null, batchId: batch.id,
          weightKg: Math.round(Number(cellStr(row.getCell(3).value).replace(/\s/g, '').replace(',', '.'))),
          shippedAt: toDay(row.getCell(4).value), hasSt1: /^(ha|ҳа|бор|1|yes|да)$/i.test(cellStr(row.getCell(6).value)),
        }));
      } catch (e) {
        if (!(e instanceof FormError)) throw e;
        errors.push(tt("{0}-қатор: {1}", r, e.message));
      }
      if (errors.length >= 5) break;
    }
    if (errors.length) throw new FormError(tt("Импорт бекор қилинди. {0}", errors.join('; ')));
    if (!rows.length) throw new FormError(tt("Файлда вагон топилмади"));
    const dup = await prisma.wagon.findMany({ where: { OR: rows.map((w) => ({ number: w.number, shippedAt: w.shippedAt })) }, select: { number: true } });
    if (dup.length) throw new FormError(tt("Аллақачон киритилган: {0}", dup.map((d) => d.number).join(', ')));
    await prisma.wagon.createMany({ data: rows });
    await audit(s.uid, 'Wagon', 'import', 'IMPORT', { file: file.name, count: rows.length, numbers: rows.map((w) => w.number) });
    return tt("E-nakl: {0} та вагон импорт қилинди", rows.length);
  });
}
