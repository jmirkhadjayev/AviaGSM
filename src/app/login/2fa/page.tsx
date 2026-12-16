import { verify2faAction } from '../actions';
import { getTT } from '@/lib/i18n/server';

export default async function TwoFaPage({ searchParams }: { searchParams: Promise<{ e?: string }> }) {
  const tt = await getTT();
  const { e } = await searchParams;
  return (
    <div className="login">
      <div className="card">
        <h1>{tt("Тасдиқлаш коди")}</h1>
        <p className="muted small" style={{ marginTop: -8 }}>{tt("Authenticator иловасидаги 6 хонали кодни киритинг")}</p>
        {e && <div className="err">{tt("Код нотўғри ёки муддати ўтган")}</div>}
        <form action={verify2faAction}>
          <label className="f">{tt("Код")}<input name="code" inputMode="numeric" pattern="\d{6}" maxLength={6} autoComplete="one-time-code" required autoFocus style={{ fontSize: 22, letterSpacing: 6, textAlign: 'center' }} /></label>
          <button className="btn primary" type="submit">{tt("Кириш")}</button>
        </form>
        <p className="small"><a href="/login">{tt("← Қайтадан киришга")}</a></p>
      </div>
    </div>
  );
}
