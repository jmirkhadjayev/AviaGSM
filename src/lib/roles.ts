import type { Role } from './session';

export const ROLE_LABEL: Record<Role, string> = {
  ADMIN: 'Администратор',
  MANAGEMENT: 'Раҳбарият',
  LOGISTICS: 'Логистика',
  OPERATOR: 'Оператор',
  AIRPORT_HEAD: 'Аэропорт раҳбари',
  ACCOUNTANT: 'Бухгалтер',
  COMMERCE: 'Тижорат',
};

const ALL: Role[] = ['ADMIN', 'MANAGEMENT', 'LOGISTICS', 'OPERATOR', 'AIRPORT_HEAD', 'ACCOUNTANT', 'COMMERCE'];

// Moddiy hisobot va akt-sverka bitta bo'limda (tablar) — har tabning o'z rollari
export const MONTHLY_ROLES: Role[] = ['ADMIN', 'ACCOUNTANT', 'MANAGEMENT', 'AIRPORT_HEAD', 'LOGISTICS'];
export const RECON_ROLES: Role[] = ['ADMIN', 'ACCOUNTANT', 'MANAGEMENT', 'COMMERCE'];

/** match — bandni faol ko'rsatadigan yo'l prefikslari (bo'lmasa href) */
export const NAV: { href: string; label: string; roles: Role[]; match?: string[] }[] = [
  { href: '/', label: 'Панел', roles: ALL },
  { href: '/operations', label: 'Кунлик операциялар', roles: ['ADMIN', 'OPERATOR', 'AIRPORT_HEAD', 'LOGISTICS', 'ACCOUNTANT', 'MANAGEMENT'] },
  { href: '/corrections', label: 'Тузатишлар', roles: ['ADMIN', 'OPERATOR', 'AIRPORT_HEAD', 'ACCOUNTANT', 'MANAGEMENT'] },
  { href: '/tanks', label: 'Резервуарлар', roles: ALL },
  { href: '/contracts', label: 'Шартномалар', roles: ['ADMIN', 'LOGISTICS', 'MANAGEMENT', 'COMMERCE'] },
  { href: '/plan', label: 'Таъминот режаси', roles: ['ADMIN', 'LOGISTICS', 'MANAGEMENT'] },
  { href: '/wagons', label: 'Вагонлар', roles: ['ADMIN', 'LOGISTICS', 'MANAGEMENT', 'OPERATOR', 'AIRPORT_HEAD'] },
  { href: '/cost', label: 'Таннарх', roles: ['ADMIN', 'COMMERCE', 'LOGISTICS', 'MANAGEMENT'] },
  { href: '/reports', label: 'Моддий ҳисобот', roles: [...new Set([...MONTHLY_ROLES, ...RECON_ROLES])], match: ['/reports/monthly', '/reports/recon'] },
  { href: '/reports/close', label: 'Ойни ёпиш / 1С', roles: ['ADMIN', 'ACCOUNTANT'] },
  { href: '/settings', label: 'Справочниклар', roles: ['ADMIN', 'LOGISTICS'] },
  { href: '/users', label: 'Фойдаланувчилар', roles: ['ADMIN'] },
  { href: '/migration', label: 'Маълумот кўчириш', roles: ['ADMIN'] },
  { href: '/audit', label: 'Аудит журнали', roles: ['ADMIN'] },
  { href: '/system', label: 'Тизим ҳолати', roles: ['ADMIN'] },
  { href: '/help', label: 'Ёрдам', roles: ALL },
];

export const can = {
  enterOps: (r: Role) => r === 'OPERATOR' || r === 'ADMIN',
  approveDay: (r: Role) => r === 'AIRPORT_HEAD' || r === 'ADMIN',
  editSalePrice: (r: Role) => r === 'COMMERCE' || r === 'ADMIN',
  editCostFact: (r: Role) => r === 'LOGISTICS' || r === 'ADMIN',
  editWagons: (r: Role) => r === 'LOGISTICS' || r === 'ADMIN',
};
