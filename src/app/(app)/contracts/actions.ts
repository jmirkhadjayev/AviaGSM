'use server';
import { prisma } from '@/lib/prisma';
import { requireSession } from '@/lib/auth';
import { runForm } from '@/lib/action';
import { D, audit, costRatesOn, railTariffOn } from '@/lib/queries';
import { FormError, int, isDay, num, str } from '@/lib/form';
import type { CostInput } from '@/lib/domain/cost';
import { getTT } from '@/lib/i18n/server';

const ROLES = ['ADMIN', 'LOGISTICS'] as const;

export async function createContract(fd: FormData) {
  const tt = await getTT();
  const s = await requireSession([...ROLES]);
  return runForm(fd, '/contracts', async () => {
    const number = str(fd, 'number'), date = str(fd, 'date');
    const supplierId = int(fd, 'supplierId'), gradeId = int(fd, 'gradeId'), ownerId = int(fd, 'ownerId');
    const volumeT = num(fd, 'volumeT'), price = num(fd, 'price');
    if (!number) throw new FormError(tt("Шартнома рақами керак"));
    if (!isDay(date)) throw new FormError(tt("Сана нотўғри"));
    if (!supplierId || !gradeId || !ownerId) throw new FormError(tt("Етказиб берувчи, марка ва эгани танланг"));
    if (!volumeT || volumeT <= 0) throw new FormError(tt("Ҳажм мусбат бўлиши керак"));
    if (!price || price <= 0) throw new FormError(tt("Нарх мусбат бўлиши керак"));
    const supplier = await prisma.supplier.findUniqueOrThrow({ where: { id: supplierId } });
    const currency = supplier.kind === 'IMPORT_USD' ? 'USD' : 'UZS';
    // Mahalliy narx odatda QQS bilan; import USD — QQSsiz. Formada o'zgartirish mumkin.
    const row = await prisma.contract.create({
      data: { number, date: D(date), supplierId, gradeId, ownerId, volumeKg: Math.round(volumeT * 1000), price, currency, priceWithVat: fd.get('priceWithVat') === 'on' },
    });
    await audit(s.uid, 'Contract', row.id, 'CREATE', row);
    return tt("Шартнома {0} яратилди", number);
  });
}

export async function updateContract(fd: FormData) {
  const tt = await getTT();
  const s = await requireSession([...ROLES]);
  return runForm(fd, '/contracts', async () => {
    const id = int(fd, 'id')!;
    const status = str(fd, 'paymentStatus');
    if (!['UNPAID', 'PARTIAL', 'PAID'].includes(status)) throw new FormError(tt("Тўлов ҳолати нотўғри"));
    const before = await prisma.contract.findUniqueOrThrow({ where: { id } });
    const row = await prisma.contract.update({ where: { id }, data: { paymentStatus: status as 'PAID', closed: fd.get('closed') === 'on' } });
    await audit(s.uid, 'Contract', id, 'UPDATE', { paymentStatus: row.paymentStatus, closed: row.closed }, { paymentStatus: before.paymentStatus, closed: before.closed });
    return tt("{0} янгиланди", row.number);
  });
}

/** Partiya = shartnoma x manzil aeroport. Prognoz tannarx bugungi stavkalar va T/Y matritsasidan avtomatik tuziladi. */
export async function createBatch(fd: FormData) {
  const tt = await getTT();
  const s = await requireSession([...ROLES]);
  return runForm(fd, '/contracts', async () => {
    const contractId = int(fd, 'contractId')!, airportId = int(fd, 'airportId');
    if (!airportId) throw new FormError(tt("Аэропортни танланг"));
    const [c, ap] = await Promise.all([
      prisma.contract.findUniqueOrThrow({ where: { id: contractId }, include: { supplier: true } }),
      prisma.airport.findUniqueOrThrow({ where: { id: airportId } }),
    ]);
    if (c.closed) throw new FormError(tt("Шартнома ёпилган"));
    if (!c.supplier.station) throw new FormError(tt("Етказиб берувчининг жўнатиш станцияси кўрсатилмаган"));
    const rail = await railTariffOn(c.supplier.station, airportId);
    if (!rail) throw new FormError(tt("Т/Й матрицасида {0} → {1} тарифи йўқ. Аввал Справочникларга қўшинг", tt(c.supplier.station), tt(ap.nameUz)));
    const forecast: CostInput = {
      kind: c.supplier.kind, price: Number(c.price), priceWithVat: c.priceWithVat,
      railUsd: rail.usdPerTon, hasSt1: fd.get('hasSt1') === 'on', rates: await costRatesOn(),
    };
    const code = `${c.number}·${ap.code}`;
    const b = await prisma.batch.create({ data: { code, contractId, airportId, cost: { create: { forecast: forecast as object } } } });
    await audit(s.uid, 'Batch', b.id, 'CREATE', { code, forecast });
    return tt("Партия {0} яратилди, прогноз таннарх ҳисобланди", code);
  });
}
