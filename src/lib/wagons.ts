// Vagon yaratish/yo'naltirish — forma va E-nakl importi uchun umumiy mantiq
import { prisma } from './prisma';
import { D, railTariffOn, costRatesOn } from './queries';
import type { CostInput } from './domain/cost';
import { expectedArrival } from './domain/wagon';
import { FormError } from './form';
import { getTT } from '@/lib/i18n/server';

export interface NewWagon {
  number: string; enakl: string | null; batchId: number; weightKg: number; shippedAt: string; hasSt1: boolean;
}

export async function prepareWagon(w: NewWagon) {
  const tt = await getTT();
  if (!/^\d{8}$/.test(w.number)) throw new FormError(tt("Вагон рақами 8 рақамдан иборат бўлиши керак: «{0}»", w.number));
  if (!(w.weightKg >= 10_000 && w.weightKg <= 80_000)) throw new FormError(tt("Вагон {0}: вазн 10–80 тн оралиғида бўлиши керак", w.number));
  if (!/^\d{4}-\d{2}-\d{2}$/.test(w.shippedAt)) throw new FormError(tt("Вагон {0}: жўнатилган сана нотўғри", w.number));
  const batch = await prisma.batch.findUnique({ where: { id: w.batchId }, include: { contract: { include: { supplier: true } }, airport: true } });
  if (!batch) throw new FormError(tt("Вагон {0}: партия топилмади", w.number));
  if (batch.contract.closed) throw new FormError(tt("Вагон {0}: шартнома {1} ёпилган", w.number, batch.contract.number));
  const station = batch.contract.supplier.station;
  if (!station) throw new FormError(tt("Етказиб берувчи станцияси кўрсатилмаган"));
  const rail = await railTariffOn(station, batch.airportId, w.shippedAt);
  if (!rail) throw new FormError(tt("Т/Й матрицасида {0} → {1} йўқ", tt(station), tt(batch.airport.nameUz)));
  return {
    number: w.number, enakl: w.enakl, batchId: batch.id, airportId: batch.airportId, fromStation: station,
    enaklWeightKg: w.weightKg, shippedAt: D(w.shippedAt), expectedAt: D(expectedArrival(w.shippedAt, rail.transitDays)),
    status: 'IN_TRANSIT' as const, hasSt1: w.hasSt1,
  };
}

/** Boshqa aeroportga yo'naltirish: ETA yangi manzil bo'yicha qayta hisoblanadi */
export async function redirectTarget(wagonId: number, airportId: number) {
  const tt = await getTT();
  const w = await prisma.wagon.findUniqueOrThrow({ where: { id: wagonId } });
  const rail = await railTariffOn(w.fromStation, airportId, w.shippedAt.toISOString().slice(0, 10));
  if (!rail) throw new FormError(tt("Янги йўналиш учун Т/Й тарифи йўқ"));
  return { airportId, expectedAt: D(expectedArrival(w.shippedAt.toISOString().slice(0, 10), rail.transitDays)) };
}

/**
 * Yo'naltirilgan vagon uchun yangi manzildagi partiya (partiya = shartnoma × manzil aeroport).
 * Bor bo'lsa — o'sha, yo'q bo'lsa yaratiladi va prognoz tannarx yangi T/Y tarifi bilan hisoblanadi.
 */
export async function batchForRedirect(wagonId: number, airportId: number): Promise<{ id: number; code: string; created: boolean }> {
  const tt = await getTT();
  const w = await prisma.wagon.findUniqueOrThrow({ where: { id: wagonId }, include: { batch: { include: { contract: { include: { supplier: true } }, cost: true } } } });
  const c = w.batch.contract;
  const existing = await prisma.batch.findFirst({ where: { contractId: c.id, airportId }, orderBy: { id: 'asc' } });
  if (existing) return { id: existing.id, code: existing.code, created: false };
  const ap = await prisma.airport.findUniqueOrThrow({ where: { id: airportId } });
  const rail = await railTariffOn(w.fromStation, airportId);
  if (!rail) throw new FormError(tt("Янги йўналиш учун Т/Й тарифи йўқ"));
  const oldForecast = (w.batch.cost?.forecast ?? null) as Partial<CostInput> | null;
  const forecast: CostInput = {
    kind: c.supplier.kind, price: Number(c.price), priceWithVat: c.priceWithVat,
    railUsd: rail.usdPerTon, hasSt1: oldForecast?.hasSt1 ?? w.hasSt1, rates: await costRatesOn(),
  };
  let code = `${c.number}·${ap.code}`;
  if (await prisma.batch.findUnique({ where: { code } })) code = `${code}-${w.batch.id}`;
  const b = await prisma.batch.create({ data: { code, contractId: c.id, airportId, cost: { create: { forecast: forecast as object } } } });
  return { id: b.id, code: b.code, created: true };
}
