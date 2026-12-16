// Ta'minlanganlik (TZ 2.3 va 6-tuzatish):
//   Ta'minlanganlik (kun) = Ishlatish mumkin bo'lgan qoldiq ÷ Oxirgi 30 kun o'rtacha kunlik sarfi
//   Ishlatish mumkin = Jami qoldiq − Hukumat zaxirasi − MO
// Texnologik (o'lik) qoldiq bu yerda ALOHIDA AYIRILMAYDI: hisob qoldig'i texnologik qoldiqsiz yuritiladi
// (bo'sh joy = sig'im − texnologik − fakt, inventarizatsiya = o'lchov − texnologik). 6-tuzatish shu bilan bajarilgan;
// qayta ayirish uni ikki marta hisobga olardi (TZ 4-rasm: Farg'ona 180 ÷ 50 = 3.6 kun).

export type SupplyLevel = 'RED' | 'YELLOW' | 'GREEN' | 'NONE';

export interface SupplyInput {
  totalKg: number; // barcha egalar bo'yicha fakt qoldiq (texnologik qoldiqsiz)
  reservedKg: number; // excludeFromSupply=true egalar qoldig'i (Hukumat, MO)
  consumption30dKg: number; // oxirgi 30 kun ichidagi jami zapravka
  windowDays?: number;
}

export interface SupplyResult {
  usableKg: number;
  avgDailyKg: number;
  days: number | null; // sarf yo'q bo'lsa null
  level: SupplyLevel;
}

export function supplyDays(i: SupplyInput): SupplyResult {
  const window = i.windowDays ?? 30;
  const usableKg = Math.max(0, i.totalKg - i.reservedKg);
  const avgDailyKg = i.consumption30dKg / window;
  const days = avgDailyKg > 0 ? usableKg / avgDailyKg : null;
  return { usableKg, avgDailyKg, days, level: supplyLevel(days) };
}

/** <5 qizil, 5–7 sariq, >7 yashil (chegaralar spravochnikka chiqarilishi mumkin) */
export function supplyLevel(days: number | null, red = 5, yellow = 7): SupplyLevel {
  if (days === null) return 'NONE';
  if (days < red) return 'RED';
  if (days <= yellow) return 'YELLOW';
  return 'GREEN';
}
