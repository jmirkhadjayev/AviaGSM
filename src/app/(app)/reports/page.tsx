import { redirect } from 'next/navigation';
import { requireSession } from '@/lib/auth';
import { MONTHLY_ROLES, RECON_ROLES } from '@/lib/roles';

// «Моддий ҳисобот» menyu bandi: rolga ruxsat etilgan birinchi tabga o'tkazadi
export default async function ReportsIndex() {
  const s = await requireSession([...new Set([...MONTHLY_ROLES, ...RECON_ROLES])]);
  redirect(MONTHLY_ROLES.includes(s.role) ? '/reports/monthly' : '/reports/recon');
}
