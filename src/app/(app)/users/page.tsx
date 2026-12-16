import { requireSession } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { ROLE_LABEL } from '@/lib/roles';
import Flash from '../flash';
import { saveUser, resetPassword, reset2fa } from './actions';
import { getTT } from '@/lib/i18n/server';

export const dynamic = 'force-dynamic';

export default async function UsersPage({ searchParams }: { searchParams: Promise<{ ok?: string; e?: string }> }) {
  const tt = await getTT();
  await requireSession(['ADMIN']);
  const sp = await searchParams;
  const [users, airports] = await Promise.all([
    prisma.user.findMany({ orderBy: [{ active: 'desc' }, { role: 'asc' }, { login: 'asc' }] }),
    prisma.airport.findMany({ orderBy: { id: 'asc' } }),
  ]);
  const roleSel = (v?: string) => <select name="role" defaultValue={v}>{Object.entries(ROLE_LABEL).map(([k, l]) => <option key={k} value={k}>{tt(l)}</option>)}</select>;
  const apSel = (v?: number | null) => <select name="airportId" defaultValue={v ?? ''}><option value="">{tt("— барчаси —")}</option>{airports.map((a) => <option key={a.id} value={a.id}>{tt(a.nameUz)}</option>)}</select>;

  return (
    <>
      <h1>{tt("Фойдаланувчилар")}</h1>
      <Flash sp={sp} />
      <div className="card scroll mb">
        <table className="t">
          <thead><tr><th>{tt("Логин")}</th><th>{tt("Ф.И.Ш.")}</th><th>{tt("Рол")}</th><th>{tt("Аэропорт")}</th><th>Telegram chat</th><th>{tt("Фаол")}</th><th /><th>{tt("Янги пароль")}</th><th>2FA</th></tr></thead>
          <tbody>
            {users.map((u) => (
              <tr key={u.id} style={u.active ? undefined : { opacity: 0.55 }}>
                <td><b>{u.login}</b></td>
                <td colSpan={6}>
                  <form action={saveUser} className="row-flex">
                    <input type="hidden" name="id" value={u.id} />
                    <input name="fullName" defaultValue={u.fullName} style={{ width: 220 }} />
                    {roleSel(u.role)}
                    {apSel(u.airportId)}
                    <input name="telegramChat" defaultValue={u.telegramChat ?? ''} style={{ width: 110 }} />
                    <input type="checkbox" name="active" defaultChecked={u.active} />
                    <button className="btn">{tt("Сақлаш")}</button>
                  </form>
                </td>
                <td>
                  <form action={resetPassword} className="row-flex">
                    <input type="hidden" name="id" value={u.id} />
                    <input name="password" type="password" autoComplete="new-password" style={{ width: 120 }} required />
                    <button className="btn">{tt("Ўрнатиш")}</button>
                  </form>
                </td>
                <td>{u.totpEnabled ? (
                  <form action={reset2fa} className="row-flex"><input type="hidden" name="id" value={u.id} /><span className="pill GREEN">{tt("ёқилган")}</span><button className="btn danger" style={{ padding: '3px 8px' }}>{tt("Ўчириш")}</button></form>
                ) : <span className="pill muted">{tt("йўқ")}</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <form action={saveUser} className="card">
        <h2>{tt("Янги фойдаланувчи")}</h2>
        <div className="form">
          <label className="f">{tt("Логин")}<input name="login" required autoComplete="off" /></label>
          <label className="f">{tt("Ф.И.Ш.")}<input name="fullName" required /></label>
          <label className="f">{tt("Рол{0}", roleSel('OPERATOR'))}</label>
          <label className="f">{tt("Аэропорт (оператор, раҳбар, бухгалтер учун){0}", apSel())}</label>
          <label className="f">{tt("Бошланғич пароль")}<input name="password" type="password" autoComplete="new-password" required /></label>
          <label className="f">{tt("Telegram chat ID (ихтиёрий)")}<input name="telegramChat" /></label>
          <label className="f">&nbsp;<button className="btn primary">{tt("Яратиш")}</button></label>
        </div>
      </form>
    </>
  );
}
