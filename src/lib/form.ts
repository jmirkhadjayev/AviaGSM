// Forma qiymatlarini o'qish yordamchilari (server actions uchun)
export const str = (fd: FormData, k: string) => String(fd.get(k) ?? '').trim();
export const optStr = (fd: FormData, k: string) => str(fd, k) || null;

/** "12 300,5" -> 12300.5; bo'sh yoki noto'g'ri -> null */
export function num(fd: FormData, k: string): number | null {
  const s = str(fd, k).replace(/\s/g, '').replace(',', '.');
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export const int = (fd: FormData, k: string) => { const n = num(fd, k); return n === null ? null : Math.round(n); };
export const isDay = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s);

/** Formadagi xatolar uchun: throw qilinmaydi, sahifaga ?e= bilan qaytariladi */
export class FormError extends Error {}

/** domain/opcheck.ts xatosi — joriy tilda */
export function opCheckText(e: string, tt: (s: string) => string): string {
  switch (e) {
    case 'type': return tt("Операция тури нотўғри");
    case 'density': return tt("Зичлик 700–900 кг/м³ оралиғида бўлиши керак");
    case 'volume': return tt("Ҳажм ва зичлик мусбат бўлиши керак");
    case 'volumeRequired': return tt("Ҳажм (литр) ва зичликни киритинг — масса шулардан ҳисобланади");
    case 'massRequired': return tt("Массани (кг) киритинг");
    case 'massPositive': return tt("Масса мусбат бўлиши керак");
    case 'airline': return tt("Авиакомпанияни танланг");
    case 'counterAirport': return tt("Переброска учун иккинчи аэропортни танланг");
    default: return tt("Қарз контрагентини танланг");
  }
}

/** domain/mass.ts xatosini joriy tilga o'giradi (domen modulida tarjima yo'q) */
export function massErrorText(e: unknown, tt: (s: string) => string): string {
  return String((e as Error)?.message ?? '').includes('700')
    ? tt("Зичлик 700–900 кг/м³ оралиғида бўлиши керак")
    : tt("Ҳажм ва зичлик мусбат бўлиши керак");
}
