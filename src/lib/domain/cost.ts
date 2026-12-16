// Tannarx kalkulyatori (TZ 2.5, 1–3-tuzatishlar):
//   Tannarx (1 tn, $) = Narx(QQSsiz) + Birja + T/Y + Stansiya + IM-74 + IM-40 + Aksiz + Qo'shimcha boj
// Mahalliy (BNPZ, FNPZ): narx so'mda QQS bilan -> ÷ (1+QQS) ÷ kurs
// Import USD: shartnoma narxi; IM-74, IM-40, aksiz va qo'shimcha boj qo'llanadi
// Import so'mda: so'm narx ÷ (1+QQS) ÷ kurs
// Barcha stavkalar tashqaridan (spravochnikdan, sanasi bo'yicha) beriladi — kodda yozilmaydi.

export type SupplierKind = 'LOCAL' | 'IMPORT_USD' | 'IMPORT_UZS';

export interface CostRates {
  usdRate: number; // MB kursi, so'm
  vatPct: number; // QQS, % (narx QQS bilan bo'lsa)
  birja: number; // $/tn
  station: number; // $/tn
  im74: number; // $/tn
  im40: number; // $/tn
  exciseUzs: number; // so'm/tn
  extraDutyPct: number; // qo'shimcha boj, % (bazasi — TZ savoli 3)
  extraDutyMinUsd: number; // qo'shimcha boj, $/tn minimal (90 $/tn, TZ savoli 3)
}

export interface CostInput {
  kind: SupplierKind;
  price: number; // 1 tn narxi: IMPORT_USD -> USD, qolganlari -> so'm
  priceWithVat: boolean;
  railUsd: number; // T/Y matritsasidan yoki fakt
  hasSt1: boolean; // ST-1 bor -> qo'shimcha boj 0
  rates: CostRates;
  applyIm74?: boolean; // TZ savoli 2: ikkalasi ham qo'llanadimi — hozircha ikkalasi true
  applyIm40?: boolean;
}

export interface CostLine {
  key: 'base' | 'birja' | 'rail' | 'station' | 'im' | 'excise' | 'extraDuty';
  label: string;
  usd: number;
}

export interface CostResult {
  lines: CostLine[];
  totalUsd: number;
  totalUzs: number;
}

const r2 = (n: number) => Math.round(n * 100) / 100;

export function baseUsdNoVat(i: Pick<CostInput, 'kind' | 'price' | 'priceWithVat' | 'rates'>): number {
  if (i.kind === 'IMPORT_USD') return i.priceWithVat ? i.price / (1 + i.rates.vatPct / 100) : i.price;
  const noVat = i.priceWithVat ? i.price / (1 + i.rates.vatPct / 100) : i.price;
  return noVat / i.rates.usdRate;
}

export function calcCost(i: CostInput): CostResult {
  const { rates } = i;
  const isImportUsd = i.kind === 'IMPORT_USD';
  const base = r2(baseUsdNoVat(i));
  const im = isImportUsd ? (i.applyIm74 !== false ? rates.im74 : 0) + (i.applyIm40 !== false ? rates.im40 : 0) : 0;
  const excise = isImportUsd ? r2(rates.exciseUzs / rates.usdRate) : 0;
  // Qo'shimcha boj: bazasi hali aniqlanmagan (TZ savoli 3). Vaqtincha: max(narx x %, minimal $/tn).
  const extraDuty = isImportUsd && !i.hasSt1 ? r2(Math.max((base * rates.extraDutyPct) / 100, rates.extraDutyMinUsd)) : 0;

  const lines: CostLine[] = [
    { key: 'base', label: 'Базавий нарх (ҚҚСсиз)', usd: base },
    { key: 'birja', label: 'Биржа йиғими', usd: rates.birja },
    { key: 'rail', label: 'Т/Й транспорт', usd: r2(i.railUsd) },
    { key: 'station', label: 'Станция', usd: rates.station },
    { key: 'im', label: 'ИМ-74 / ИМ-40', usd: im },
    { key: 'excise', label: 'Акциз', usd: excise },
    { key: 'extraDuty', label: i.hasSt1 ? 'Қўшимча бож (СТ-1 бор)' : 'Қўшимча бож', usd: extraDuty },
  ];
  const totalUsd = r2(lines.reduce((s, l) => s + l.usd, 0));
  return { lines, totalUsd, totalUzs: Math.round(totalUsd * rates.usdRate) };
}

/**
 * Rentabellik. TZ maketida 905 / 844.40 -> +6.7% — bu MARJA ((sotuv − tannarx) ÷ sotuv).
 * Ustama (markup, ÷ tannarx) 7.18% bo'lardi. Buyurtmachi bilan tasdiqlansin; hozircha marja.
 */
export function profitability(saleUsdNoVat: number, costUsd: number) {
  const margin = saleUsdNoVat > 0 ? ((saleUsdNoVat - costUsd) / saleUsdNoVat) * 100 : 0;
  const markup = costUsd > 0 ? ((saleUsdNoVat - costUsd) / costUsd) * 100 : 0;
  const level: 'RED' | 'YELLOW' | 'GREEN' = margin < 0 ? 'RED' : margin <= 3 ? 'YELLOW' : 'GREEN';
  return { marginPct: Math.round(margin * 10) / 10, markupPct: Math.round(markup * 10) / 10, level };
}

export function diffLines(forecast: CostResult, fact: CostResult) {
  return forecast.lines.map((l, idx) => ({ ...l, fact: fact.lines[idx].usd, diff: r2(fact.lines[idx].usd - l.usd) }));
}
