// Massa hisobi (TZ 5-tuzatish): massa 1 kg aniqlikda, hajm x zichlikdan.
// Zichlik — haqiqiy haroratdagi (areometr bilan o'lchangan) qiymat, kg/m³.
// Agar zichlik 15 °C ga keltirilgan bo'lsa, densityAtTemp() bilan haqiqiy haroratga o'tkaziladi.

/** Hajm (litr) va zichlik (kg/m³) bo'yicha massa, butun kg. 12 500 L x 796.4 = 9 955 kg */
export function massKg(volumeL: number, densityKgM3: number): number {
  if (!(volumeL >= 0) || !(densityKgM3 > 0)) throw new Error('Hajm va zichlik musbat bo\'lishi kerak');
  if (densityKgM3 < 700 || densityKgM3 > 900) throw new Error('Zichlik 700–900 kg/m³ oralig\'ida bo\'lishi kerak');
  return Math.round((volumeL * densityKgM3) / 1000);
}

/**
 * 15 °C dagi zichlikni haqiqiy haroratga o'tkazish (kerosin uchun chiziqli yaqinlashuv).
 * gamma — harorat tuzatish koeffitsienti, kg/m³ ga 1 °C (reaktiv yoqilg'i uchun ~0.70).
 * Aniq koeffitsient jadvali spravochnikdan olinadi (TZ ilovasi kutilmoqda).
 */
export function densityAtTemp(density15: number, tempC: number, gamma = 0.7): number {
  return Math.round((density15 - gamma * (tempC - 15)) * 10) / 10;
}

export const kgToTon = (kg: number) => kg / 1000;

/** Hisobotlar uchun tonna, 3 xona: 9 955 kg -> 9.955 */
export const fmtTon = (kg: number, digits = 3) =>
  (kg / 1000).toLocaleString('ru-RU', { minimumFractionDigits: digits, maximumFractionDigits: digits });

export const fmtKg = (kg: number) => Math.round(kg).toLocaleString('ru-RU');
