'use server';
import { prisma } from '@/lib/prisma';
import { requireSession } from '@/lib/auth';
import { runForm } from '@/lib/action';
import { D, today, audit, costRatesOn } from '@/lib/queries';
import { FormError, int, isDay, num, str } from '@/lib/form';
import { DOC_LABEL, lockDocs } from '@/lib/docs';
import type { CostInput } from '@/lib/domain/cost';
import { getTT } from '@/lib/i18n/server';

export async function addSalePrice(fd: FormData) {
  const tt = await getTT();
  const s = await requireSession(['COMMERCE', 'ADMIN']);
  return runForm(fd, '/cost', async () => {
    const usd = num(fd, 'usdPerTon'), from = str(fd, 'validFrom') || today();
    if (!usd || usd <= 0) throw new FormError(tt("Нарх мусбат бўлиши керак"));
    if (!isDay(from)) throw new FormError(tt("Сана нотўғри"));
    const row = await prisma.salePrice.create({ data: { gradeId: int(fd, 'gradeId')!, airportId: int(fd, 'airportId') || null, usdPerTon: usd, validFrom: D(from) } });
    await audit(s.uid, 'SalePrice', row.id, 'CREATE', row);
    return tt("Сотув нархи {0} $/тн ({1} дан) киритилди", usd, from);
  });
}

/** BYuD va T/Y hujjatlari kelgach: fakt raqamlar kiritiladi va tannarx qulflanadi (TZ 2.5) */
export async function saveFactAndLock(fd: FormData) {
  const tt = await getTT();
  const s = await requireSession(['LOGISTICS', 'ADMIN']);
  return runForm(fd, '/cost', async () => {
    const batchId = int(fd, 'batchId')!;
    const sheet = await prisma.costSheet.findUnique({ where: { batchId }, include: { batch: { include: { contract: { include: { supplier: true } }, documents: { select: { kind: true } } } } } });
    if (!sheet) throw new FormError(tt("Таннарх варақаси йўқ"));
    if (sheet.locked) throw new FormError(tt("Таннарх қулфланган"));
    const railUsd = num(fd, 'railUsd');
    if (railUsd === null || railUsd < 0) throw new FormError(tt("Т/Й факт қийматини киритинг"));
    const lock = fd.get('lock') === 'on';
    if (lock) {
      const have = new Set(sheet.batch.documents.map((d) => d.kind));
      const missing = lockDocs(sheet.batch.contract.supplier.kind).filter((k) => !have.has(k));
      if (missing.length) throw new FormError(tt("Қулфлаш учун ҳужжат етишмайди: {0}. Партия саҳифасида юкланг", missing.map((k) => tt(DOC_LABEL[k])).join(', ')));
    }
    const f = sheet.forecast as unknown as CostInput;
    const rateDay = str(fd, 'rateDay') || today(); // TZ savoli 4: kurs sanasi — hozircha qo'lda tanlanadi
    if (!isDay(rateDay)) throw new FormError(tt("Курс санаси нотўғри"));
    const fact: CostInput = { ...f, price: num(fd, 'price') || f.price, railUsd, hasSt1: fd.get('hasSt1') === 'on', rates: await costRatesOn(rateDay) };
    await prisma.costSheet.update({ where: { batchId }, data: { fact: fact as object, locked: lock, lockedAt: lock ? new Date() : null } });
    await audit(s.uid, 'CostSheet', batchId, lock ? 'LOCK' : 'UPDATE', fact, sheet.fact);
    return lock ? tt("Факт сақланди ва таннарх қулфланди") : tt("Факт сақланди");
  });
}
