import { loginAction } from './actions';
import { getTT } from '@/lib/i18n/server';

import LangSwitch from '../lang-switch';
import TrainingBanner from '../training-banner';

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ e?: string; m?: string }> }) {
  const tt = await getTT();
  const { e, m } = await searchParams;
  return (
    <>
    <TrainingBanner />
    <div className="login">
      <div className="card">
        <div style={{ float: 'right' }}><LangSwitch lang={tt.lang} back="/login" /></div>
        <h1>AviaGMS</h1>
        <p className="muted small" style={{ marginTop: -8 }}>{tt("АО «Uzbekistan Airports» · ёқилғи таъминоти")}</p>
        {e && <div className="err">{e === 'lock' ? tt("Кўп марта нотўғри уриниш. {0} дақиқадан сўнг қайта уриниб кўринг", m ?? 15) : e === 'expired' ? tt("Тасдиқлаш вақти тугади, қайта киринг") : e === 'session' ? tt("Сессия тугади ёки бекор қилинди (масалан, пароль ёки ҳуқуқ ўзгарган) — қайта киринг") : tt("Логин ёки пароль нотўғри")}</div>}
        <form action={loginAction}>
          <label className="f">{tt("Логин")}<input name="login" autoComplete="username" required autoFocus /></label>
          <label className="f">{tt("Пароль")}<input name="password" type="password" autoComplete="current-password" required /></label>
          <button className="btn primary" type="submit">{tt("Кириш")}</button>
        </form>
      </div>
    </div>
    </>
  );
}
