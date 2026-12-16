// Partiya tannarxi va rentabelligi (CostSheet JSON'idan hisoblanadi)
import type { Prisma } from '@prisma/client';
import { prisma } from './prisma';
import { calcCost, profitability, type CostInput, type CostResult } from './domain/cost';
import { salePriceFor } from './queries';

export interface BatchEval {
  id: number; code: string; contract: string; supplier: string; grade: string; gradeId: number;
  airport: string; airportId: number; locked: boolean;
  forecast: CostResult | null; fact: CostResult | null; current: CostResult | null;
  forecastInput: CostInput | null; factInput: CostInput | null;
  saleUsd: number | null; profit: ReturnType<typeof profitability> | null;
}

export async function evaluateBatches(where: Prisma.BatchWhereInput = {}): Promise<BatchEval[]> {
  const list = await prisma.batch.findMany({
    where,
    include: { contract: { include: { supplier: true, grade: true } }, airport: true, cost: true },
    orderBy: { id: 'asc' },
  });
  return Promise.all(list.map(async (b) => {
    const fi = (b.cost?.forecast as unknown as CostInput) ?? null;
    const fa = (b.cost?.fact as unknown as CostInput) ?? null;
    const forecast = fi ? calcCost(fi) : null;
    const fact = fa ? calcCost(fa) : null;
    const current = fact ?? forecast;
    const saleUsd = await salePriceFor(b.contract.gradeId, b.airportId);
    return {
      id: b.id, code: b.code, contract: b.contract.number, supplier: b.contract.supplier.name,
      grade: b.contract.grade.name, gradeId: b.contract.gradeId, airport: b.airport.nameUz, airportId: b.airportId,
      locked: b.cost?.locked ?? false, forecast, fact, current, forecastInput: fi, factInput: fa, saleUsd,
      profit: current && saleUsd ? profitability(saleUsd, current.totalUsd) : null,
    };
  }));
}
