import type { ReactNode } from 'react';
import { requireSession, isScoped } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { today } from '@/lib/queries';
import { loanDebts, transferRecon, airlineStatement } from '@/lib/recon';
import { getTT } from '@/lib/i18n/server';
import { RECON_ROLES } from '@/lib/roles';
import ReportTabs, { type ReportTab } from '../report-tabs';

export const dynamic = 'force-dynamic';
const kg = (n: number) => n.toLocaleString('ru-RU');

export default async function ReconPage({ searchParams }: { searchParams: Promise<{ tab?: string; al?: string; from?: string; to?: string; ap?: string }> }) {
  const tt = await getTT();
  const s = await requireSession(RECON_ROLES);
  const sp = await searchParams;
  const tab = (['debts', 'transfers', 'airline'].includes(sp.tab ?? '') ? sp.tab! : 'debts') as ReportTab;
  const scope = isScoped(s) ? s.airportId : null;
  // tanlangan aeroport (cheklangan foydalanuvchida — har doim o'ziniki); bo'sh = barchasi
  const apSel = scope ?? (Number(sp.ap) || null);
  const t = today();
  const from = /^\d{4}-\d{2}-\d{2}$/.test(sp.from ?? '') ? sp.from! : `${t.slice(0, 7)}-01`;
  const to = /^\d{4}-\d{2}-\d{2}$/.test(sp.to ?? '') ? sp.to! : t;
  const [airports, grades, owners, airlines] = await Promise.all([
    prisma.airport.findMany({ orderBy: { id: 'asc' } }), prisma.fuelGrade.findMany(), prisma.owner.findMany(), prisma.airline.findMany({ orderBy: { name: 'asc' } }),
  ]);
  const ap = (id: number) => airports.find((a) => a.id === id)?.nameUz ? tt(airports.find((a) => a.id === id)!.nameUz) : '—';
  const gr = (id: number) => tt(grades.find((g) => g.id === id)?.name) ?? '';
  const ow = (id: number) => tt(owners.find((o) => o.id === id)?.name) ?? '—';

  return (
    <>
      <ReportTabs role={s.role} tab={tab} ap={scope ? null : apSel} month={from.slice(0, 7)} from={from} to={to} tt={tt} />
      <h1>{tt("Акт-сверка ва қарздорлик")}</h1>

      {tab === 'debts' && <Debts />}
      {tab === 'transfers' && <Transfers />}
      {tab === 'airline' && <Airline />}
    </>
  );

  async function Debts() {
    const rows = (await loanDebts(apSel)).sort((a, b) => b.balance - a.balance);
    return (
      <>
      {!scope && (
        <form className="filters">
          <input type="hidden" name="tab" value="debts" />
          <AirportSelect />
          <input type="hidden" name="from" value={from} /><input type="hidden" name="to" value={to} />
          <button className="btn">{tt("Кўрсатиш")}</button>
        </form>
      )}
      <div className="card scroll">
        <table className="t">
          <thead><tr><th>{tt("Аэропорт")}</th><th>{tt("Марка")}</th><th>{tt("Ким берди")}</th><th>{tt("Контрагент (қарздор)")}</th><th className="n">{tt("Берилди, кг")}</th><th className="n">{tt("Қайтарилди, кг")}</th><th className="n">{tt("Қолдиқ қарз, кг")}</th><th>{tt("Охирги ҳаракат")}</th></tr></thead>
          <tbody>
            {rows.length === 0 && <tr><td colSpan={8} className="muted">{tt("Қарз операциялари йўқ")}</td></tr>}
            {rows.map((r) => (
              <tr key={`${r.airportId}:${r.gradeId}:${r.ownerId}:${r.counterOwnerId}`}>
                <td>{ap(r.airportId)}</td><td>{gr(r.gradeId)}</td><td>{ow(r.ownerId)}</td><td>{ow(r.counterOwnerId)}</td>
                <td className="n">{kg(r.given)}</td><td className="n">{kg(r.returned)}</td>
                <td className="n"><b className={r.balance > 0 ? 'c-YELLOW' : r.balance < 0 ? 'neg' : 'c-GREEN'}>{kg(r.balance)}</b></td>
                <td>{r.last?.toISOString().slice(0, 10)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="muted small">{tt("Мусбат — контрагент қарздор; манфий — кўпроқ қайтарилган (текширинг). Фақат юборилган ва тасдиқланган операциялар.")}</p>
      </div>
      </>
    );
  }

  async function Transfers() {
    const rows = (await transferRecon(from, to)).filter((r) => !apSel || r.fromId === apSel || r.toId === apSel);
    return (
      <>
        <PeriodForm extra={<><input type="hidden" name="tab" value="transfers" />{!scope && <AirportSelect />}</>} />
        <div className="card scroll">
          <table className="t">
            <thead><tr><th>{tt("Қаердан")}</th><th>{tt("Қаерга")}</th><th>{tt("Марка")}</th><th className="n">{tt("Кетди, кг")}</th><th className="n">{tt("Келди, кг")}</th><th className="n">{tt("Фарқ, кг")}</th><th>{tt("Ҳолат")}</th></tr></thead>
            <tbody>
              {rows.length === 0 && <tr><td colSpan={7} className="muted">{tt("Бу даврда переброска йўқ")}</td></tr>}
              {rows.map((r) => (
                <tr key={`${r.fromId}:${r.toId}:${r.gradeId}`}>
                  <td>{ap(r.fromId)}</td><td>{ap(r.toId)}</td><td>{gr(r.gradeId)}</td>
                  <td className="n">{kg(r.out)}</td><td className="n">{kg(r.in)}</td><td className="n"><b className={r.diff ? 'neg' : ''}>{kg(r.diff)}</b></td>
                  <td>{r.diff === 0 ? <span className="pill GREEN">{tt("мос")}</span> : r.in === 0 ? <span className="pill YELLOW">{tt("қабул киритилмаган")}</span> : <span className="pill RED">{tt("фарқ бор")}</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="muted small">{tt("Переброска икки томонда киритилади: жўнатувчида «кетди», қабул қилувчида «келди». Фарқ — йўлдаги ёқилғи ёки хато.")}</p>
        </div>
      </>
    );
  }

  async function Airline() {
    const alId = Number(sp.al) || airlines[0]?.id;
    const st = alId ? await airlineStatement(alId, from, to, apSel) : { rows: [], totals: [] };
    const qs = new URLSearchParams({ al: String(alId), from, to, ...(apSel ? { ap: String(apSel) } : {}) }).toString();
    return (
      <>
        <PeriodForm extra={<>
          <input type="hidden" name="tab" value="airline" />
          <label className="f">{tt("Авиакомпания")}<select name="al" defaultValue={alId}>{airlines.map((a) => <option key={a.id} value={a.id}>{tt(a.name)}</option>)}</select></label>
          {!scope && <AirportSelect />}
        </>} excel={`/api/reports/recon?${qs}`} />
        <div className="grid two">
          <div className="card scroll">
            <table className="t">
              <thead><tr><th>{tt("Сана")}</th><th>{tt("Аэропорт")}</th><th>{tt("Марка")}</th><th>{tt("Ордер")}</th><th>{tt("Борт")}</th><th className="n">{tt("Ҳажм, л")}</th><th className="n">{tt("Масса, кг")}</th></tr></thead>
              <tbody>
                {st.rows.length === 0 && <tr><td colSpan={7} className="muted">{tt("Бу даврда заправка йўқ")}</td></tr>}
                {st.rows.slice(0, 300).map((r, i) => (
                  <tr key={i} style={r.approved ? undefined : { color: 'var(--amber)' }}>
                    <td>{r.day}</td><td>{tt(r.airport)}</td><td>{tt(r.grade)}</td><td className="muted">{r.docNo}</td><td>{r.aircraft}</td>
                    <td className="n">{r.volumeL ? kg(r.volumeL) : '—'}</td><td className="n">{kg(r.massKg)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {st.rows.length > 300 && <p className="muted small">{tt("Экранда биринчи 300 қатор. Тўлиқ рўйхат — Excel да.")}</p>}
          </div>
          <div className="card">
            <h2>{tt("Жами")}</h2>
            <table className="t">
              <thead><tr><th>{tt("Аэропорт")}</th><th>{tt("Марка")}</th><th className="n">{tt("Сони")}</th><th className="n">{tt("Масса, кг")}</th></tr></thead>
              <tbody>{st.totals.map((x) => <tr key={x.airport + x.grade}><td>{tt(x.airport)}</td><td>{tt(x.grade)}</td><td className="n">{x.count}</td><td className="n">{kg(x.massKg)}</td></tr>)}</tbody>
              <tfoot><tr><td colSpan={3}>{tt("Жами")}</td><td className="n">{kg(st.totals.reduce((a, x) => a + x.massKg, 0))}</td></tr></tfoot>
            </table>
            <p className="muted small">{tt("Сариқ қаторлар — ҳали тасдиқланмаган.")}</p>
          </div>
        </div>
      </>
    );
  }

  function AirportSelect() {
    return (
      <label className="f">{tt("Аэропорт")}<select name="ap" defaultValue={apSel ?? ''}><option value="">{tt("барчаси")}</option>{airports.filter((a) => a.kind === 'AIRPORT').map((a) => <option key={a.id} value={a.id}>{tt(a.nameUz)}</option>)}</select></label>
    );
  }

  function PeriodForm({ extra, excel }: { extra: ReactNode; excel?: string }) {
    return (
      <form className="filters">
        {extra}
        <label className="f">{tt("Дан")}<input type="date" name="from" defaultValue={from} /></label>
        <label className="f">{tt("Гача")}<input type="date" name="to" defaultValue={to} /></label>
        <button className="btn">{tt("Кўрсатиш")}</button>
        {excel && <a className="btn primary" style={{ marginLeft: 'auto' }} href={excel}>⬇ Excel</a>}
      </form>
    );
  }
}
