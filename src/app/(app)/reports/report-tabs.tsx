import Link from 'next/link';
import type { Role } from '@/lib/session';
import { MONTHLY_ROLES, RECON_ROLES } from '@/lib/roles';
import { today } from '@/lib/queries';
import TabsScroll from './tabs-scroll';

export type ReportTab = 'monthly' | 'debts' | 'transfers' | 'airline';

/** Oy (YYYY-MM) → davr: oyning 1-kunidan oxirigacha (joriy oy bo'lsa — bugungacha) */
export function monthPeriod(m: string) {
  const [y, mo] = m.split('-').map(Number);
  const last = new Date(Date.UTC(y, mo, 0)).toISOString().slice(0, 10);
  const t = today();
  return { from: `${m}-01`, to: last > t ? t : last };
}

/**
 * Moddiy hisobot bo'limining tablari. Aeroport va davr tablar o'rtasida saqlanadi:
 * oylik hisobotdagi oy → akt-sverkada shu oy davri, akt-sverkadagi davr boshi → oylik hisobot oyi.
 */
export default function ReportTabs({ role, tab, ap, month, from, to, tt }: {
  role: Role; tab: ReportTab; ap?: string | number | null; month: string; from: string; to: string;
  tt: (s: string) => string;
}) {
  const a: Record<string, string> = ap ? { ap: String(ap) } : {};
  const q = (o: Record<string, string>) => new URLSearchParams(o).toString();
  const items: { k: ReportTab; label: string; href: string; ok: boolean }[] = [
    { k: 'monthly', label: tt("Моддий ҳисобот"), href: `/reports/monthly?${q({ ...a, m: month })}`, ok: MONTHLY_ROLES.includes(role) },
    { k: 'debts', label: tt("Ёқилғи қарзлари"), href: `/reports/recon?${q({ tab: 'debts', ...a, from, to })}`, ok: RECON_ROLES.includes(role) },
    { k: 'transfers', label: tt("Переброска солиштирма"), href: `/reports/recon?${q({ tab: 'transfers', ...a, from, to })}`, ok: RECON_ROLES.includes(role) },
    { k: 'airline', label: tt("Авиакомпания билан акт-сверка"), href: `/reports/recon?${q({ tab: 'airline', ...a, from, to })}`, ok: RECON_ROLES.includes(role) },
  ];
  const shown = items.filter((i) => i.ok);
  if (shown.length < 2) return null; // bitta tab bo'lsa qator kerak emas
  return (
    <nav className="tabs no-print" aria-label={tt("Моддий ҳисобот")}>
      {shown.map((i) => (
        <Link key={i.k} href={i.href} className={i.k === tab ? 'on' : ''} aria-current={i.k === tab ? 'page' : undefined}>{i.label}</Link>
      ))}
      <TabsScroll />
    </nav>
  );
}
