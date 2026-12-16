import { requireSession, isScoped } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { today } from '@/lib/queries';
import { monthlyReport, monthlyColumns } from '@/lib/monthly';
import { getTT } from '@/lib/i18n/server';
import { MONTHLY_ROLES } from '@/lib/roles';
import ReportTabs, { monthPeriod } from '../report-tabs';

export const dynamic = 'force-dynamic';
const fmt = (n: number) => (n ? n.toLocaleString('ru-RU') : '—');

export default async function MonthlyPage({ searchParams }: { searchParams: Promise<{ ap?: string; g?: string; o?: string; m?: string }> }) {
  const tt = await getTT();
  const s = await requireSession(MONTHLY_ROLES);
  const sp = await searchParams;
  const [airports, grades, owners] = await Promise.all([
    prisma.airport.findMany({ where: { active: true }, orderBy: { id: 'asc' } }),
    prisma.fuelGrade.findMany({ orderBy: { id: 'asc' } }),
    prisma.owner.findMany({ orderBy: { id: 'asc' } }),
  ]);
  const airportId = isScoped(s) ? s.airportId! : Number(sp.ap) || airports.find((a) => a.code === 'FEG')!.id;
  const gradeId = Number(sp.g) || grades[0].id;
  const ownerId = Number(sp.o) || owners[0].id;
  const month = /^\d{4}-\d{2}$/.test(sp.m ?? '') ? sp.m! : today().slice(0, 7);
  const r = await monthlyReport(airportId, gradeId, ownerId, month);
  const cols = monthlyColumns(r);
  const qs = new URLSearchParams({ ap: String(airportId), g: String(gradeId), o: String(ownerId), m: month }).toString();
  const per = monthPeriod(month);

  return (
    <>
      <ReportTabs role={s.role} tab="monthly" ap={isScoped(s) ? null : airportId} month={month} from={per.from} to={per.to} tt={tt} />
      <h1>{tt("Ойлик моддий ҳисобот")}</h1>
      <form className="filters">
        {!isScoped(s) && <label className="f">{tt("Аэропорт")}<select name="ap" defaultValue={airportId}>{airports.map((a) => <option key={a.id} value={a.id}>{tt(a.nameUz)}</option>)}</select></label>}
        <label className="f">{tt("Марка")}<select name="g" defaultValue={gradeId}>{grades.map((g) => <option key={g.id} value={g.id}>{tt(g.name)}</option>)}</select></label>
        <label className="f">{tt("Мулк эгаси")}<select name="o" defaultValue={ownerId}>{owners.map((o) => <option key={o.id} value={o.id}>{tt(o.name)}</option>)}</select></label>
        <label className="f">{tt("Ой")}<input type="month" name="m" defaultValue={month} /></label>
        <button className="btn">{tt("Кўрсатиш")}</button>
        <a className="btn primary" style={{ marginLeft: 'auto' }} href={`/api/reports/monthly?${qs}`}>⬇ Excel</a>
      </form>
      <div className="card scroll">
        <table className="t">
          <thead><tr><th>{tt("Кун")}</th>{cols.map((c) => <th key={c.h} className="n">{tt(c.h)}</th>)}</tr></thead>
          <tbody>
            {r.rows.map((x) => (
              <tr key={x.day}><td>{x.day.slice(8)}</td>{cols.map((c, i) => <td key={c.h} className={`n ${i === cols.length - 1 ? '' : ''}`} style={i === cols.length - 1 ? { fontWeight: 700 } : undefined}><span className={c.v(x) < 0 ? 'neg' : ''}>{fmt(c.v(x))}</span></td>)}</tr>
            ))}
          </tbody>
          {r.total && (
            <tfoot><tr><td>{tt("1–{0} кун", r.rows.length)}</td>{cols.map((c) => <td key={c.h} className="n">{fmt(c.v(r.total!))}</td>)}</tr></tfoot>
          )}
        </table>
      </div>
      <p className="muted small">{tt("Барча қийматлар кг да. Устунларда фақат шу ойда ёқилғи олган авиакомпаниялар кўрсатилади. Кун боши = олдинги кун охири (қўлда ўзгармайди). Қоралама операциялар кирмайди.")}</p>
    </>
  );
}
