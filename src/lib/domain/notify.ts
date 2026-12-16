// Telegram ogohlantirishlarini kimga yuborish (rol va aeroport bo'yicha).
// Aeroportga bog'langan rollar (operator, aeroport rahbari, buxgalter) faqat o'z aeroporti xabarini oladi.

export type NotifyRole = 'ADMIN' | 'MANAGEMENT' | 'LOGISTICS' | 'OPERATOR' | 'AIRPORT_HEAD' | 'ACCOUNTANT' | 'COMMERCE';
export type AlertKind = 'supply' | 'space' | 'late' | 'margin' | 'approve' | 'correction' | 'plan';

/** Ogohlantirish turi -> qabul qiluvchi rollar. Bo'sh ro'yxat = Telegram'ga yuborilmaydi */
export const ALERT_ROLES: Record<AlertKind, NotifyRole[]> = {
  supply: ['ADMIN', 'MANAGEMENT', 'LOGISTICS', 'AIRPORT_HEAD'], // zaxira tugayapti (qizil)
  space: ['LOGISTICS', 'AIRPORT_HEAD', 'OPERATOR'], // rezervuarda joy yo'ldagi yukdan kam
  late: ['LOGISTICS', 'AIRPORT_HEAD'], // vagon kechikmoqda
  margin: ['MANAGEMENT', 'COMMERCE'], // partiya zarar — Tijoratga signal (matnda narx yo'q, faqat %)
  approve: ['AIRPORT_HEAD'], // kun tasdiqlanmagan
  correction: ['AIRPORT_HEAD'], // tasdiqlangan kunni tuzatish so'rovi kutilmoqda
  plan: ['LOGISTICS', 'MANAGEMENT'], // ta'minot rejasi: yo'ldagi vagonlar bilan ham yangi buyurtma kelguncha tugaydi
};

export const ALERT_KIND_LABEL: Record<AlertKind, string> = {
  supply: 'Захира тугаяпти',
  space: 'Резервуарда жой етмайди',
  late: 'Вагон кечикмоқда',
  margin: 'Партия зарарли',
  approve: 'Кун тасдиқланмаган',
  correction: 'Тузатиш сўрови',
  plan: 'Шошилинч етказиш керак',
};

const SCOPED: NotifyRole[] = ['OPERATOR', 'AIRPORT_HEAD', 'ACCOUNTANT'];

export interface NotifyUser { id: number; role: NotifyRole; airportId: number | null; chat: string | null; active: boolean }

export function alertRecipients(kind: AlertKind, alertAirportId: number | null | undefined, users: NotifyUser[], roles = ALERT_ROLES[kind]): NotifyUser[] {
  return users.filter((u) =>
    u.active && !!u.chat && roles.includes(u.role) &&
    (!SCOPED.includes(u.role) || (alertAirportId != null && u.airportId === alertAirportId)));
}

export const alertKind = (key: string): AlertKind => key.split(':')[0] as AlertKind;
