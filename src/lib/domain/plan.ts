// Ta'minot rejasi (logistika): aeroport x marka bo'yicha zaxira qachon tugaydi va qancha buyurtma kerak.
// Barcha massa kg da. Kunlar bugundan hisoblanadi (0 = bugun).

export interface PlanInput {
  usableKg: number; // ishlatish mumkin bo'lgan qoldiq (Hukumat/MO va texnologik qoldiqsiz)
  avgDailyKg: number; // oxirgi 30 kun o'rtacha kunlik sarf
  freeKg: number; // rezervuarlarda bo'sh joy hozir
  transit: { day: number; kg: number }[]; // yo'ldagi vagonlar: kutilgan kelish kuni (bugundan) va vazni
  targetDays: number; // buyurtma kelgan kuni qancha kunlik zaxira bo'lishi kerak
  leadDays: number; // buyurtmadan kelishgacha (T/Y yo'l kunlari + 1)
  wagonKg: number; // bitta vagon o'rtacha vazni
  horizon?: number; // prognoz necha kunga (standart 60)
}

export type PlanLevel = 'RED' | 'YELLOW' | 'GREEN' | 'NONE';

export interface PlanResult {
  daysNow: number | null; // hozirgi zaxira (yo'ldagisiz) necha kunga
  stockoutDay: number | null; // yo'ldagi vagonlar bilan ham zaxira tugaydigan kun (horizon ichida), null = tugamaydi
  transitKg: number;
  needKg: number; // maqsadga yetish uchun kerak bo'lgan qo'shimcha massa
  spaceAtArrivalKg: number; // buyurtma kelganda bo'shaydigan joy (yo'ldagilar to'kilgandan keyin)
  orderKg: number; // tavsiya: joyga sig'adigan buyurtma
  wagons: number;
  spaceLimited: boolean; // kerakli hajm rezervuarga sig'maydi
  level: PlanLevel;
}

export function planSupply(i: PlanInput): PlanResult {
  const horizon = i.horizon ?? 60;
  const transitKg = i.transit.reduce((s, t) => s + t.kg, 0);
  if (!(i.avgDailyKg > 0)) {
    return { daysNow: null, stockoutDay: null, transitKg, needKg: 0, spaceAtArrivalKg: Math.max(0, i.freeKg - transitKg), orderKg: 0, wagons: 0, spaceLimited: false, level: 'NONE' };
  }
  const daysNow = i.usableKg / i.avgDailyKg;
  // Kunma-kun: har kuni o'rtacha sarf ketadi, vagon kelgan kuni qo'shiladi
  let stockoutDay: number | null = null;
  let stock = i.usableKg;
  for (let d = 1; d <= horizon; d++) {
    // Kechikkan yoki kelgan (slivga kutayotgan) vagon — birinchi kunda
    stock += i.transit.filter((t) => Math.max(1, t.day) === d).reduce((s, t) => s + t.kg, 0) - i.avgDailyKg;
    if (stock <= 0) { stockoutDay = d; break; } // kun oxirida zaxira qolmadi
  }
  const needKg = Math.max(0, Math.round(i.avgDailyKg * (i.targetDays + i.leadDays) - i.usableKg - transitKg));
  const spaceAtArrivalKg = Math.max(0, Math.round(i.freeKg + i.avgDailyKg * i.leadDays - transitKg));
  const spaceLimited = needKg > spaceAtArrivalKg;
  const orderKg = Math.min(needKg, spaceAtArrivalKg);
  const wagons = i.wagonKg > 0 ? (spaceLimited ? Math.floor(orderKg / i.wagonKg) : Math.ceil(orderKg / i.wagonKg)) : 0;
  const level: PlanLevel = stockoutDay !== null && stockoutDay <= i.leadDays ? 'RED' : needKg > 0 ? 'YELLOW' : 'GREEN';
  return { daysNow, stockoutDay, transitKg, needKg, spaceAtArrivalKg, orderKg, wagons, spaceLimited, level };
}
