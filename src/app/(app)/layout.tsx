import type { ReactNode } from 'react';
import { requireSession } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { NAV, ROLE_LABEL } from '@/lib/roles';
import { today } from '@/lib/queries';
import { logoutAction } from '../login/actions';
import SideNav, { MenuButton } from './side-nav';
import { getTT } from '@/lib/i18n/server';
import LangSwitch from '../lang-switch';
import TrainingBanner from '../training-banner';

export default async function AppLayout({ children }: { children: ReactNode }) {
  const tt = await getTT();
  const s = await requireSession();
  const ap = s.airportId ? await prisma.airport.findUnique({ where: { id: s.airportId } }) : null;
  const items = NAV.filter((n) => n.roles.includes(s.role)).map(({ href, label, match }) => ({ href, label: tt(label), match }));
  const [y, m, d] = today().split('-');
  return (
    <>
      <TrainingBanner />
      <header className="topbar">
        <MenuButton label={tt("Меню")} />
        <span className="brand">AviaGMS</span>
        <span className="ctx">{tt(ROLE_LABEL[s.role])}{ap ? ` · ${tt(ap.nameUz)}` : ''}</span>
        <span className="spacer" />
        <span className="user date">{`${d}.${m}.${y}`}</span>
        <a className="user name" href="/profile" style={{ color: '#dbe5f1' }} title={s.name}>👤 {s.name}</a>
        <LangSwitch lang={tt.lang} dark />
        <form action={logoutAction}><button type="submit">{tt("Чиқиш")}</button></form>
      </header>
      <div className="shell">
        <SideNav items={items} />
        <main className="main">{children}</main>
      </div>
    </>
  );
}
