import Link from 'next/link';
import { requireSession, isScoped } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { airportSupply } from '@/lib/queries';
import { computeAlerts } from '@/lib/alerts';
import { fmtKg } from '@/lib/domain/mass';
import { getTT } from '@/lib/i18n/server';
import { dailyTrend } from '@/lib/trend';
import TrendChart from './trend-chart';
import NetworkMap from './network-map';

export const dynamic = 'force-dynamic';

const tn = (kg: number) => Math.round(kg / 1000).toLocaleString('ru-RU');

const PERIODS = [30, 60, 90];

export default async function Dashboard({ searchParams }: { searchParams: Promise<{ d?: string; tap?: string }> }) {
  const tt = await getTT();
  const s = await requireSession();
  const scope = isScoped(s) ? s.airportId : null;
  const sp = await searchParams;
  const period = PERIODS.includes(Number(sp.d)) ? Number(sp.d) : 60;
  const trendAp = scope ?? (Number(sp.tap) || null);
  const [rows, alerts, transit, trend, airports, transitBy] = await Promise.all([
    airportSupply(scope),
    computeAlerts(scope),
    prisma.wagon.aggregate({ where: { status: 'IN_TRANSIT', ...(scope ? { airportId: scope } : {}) }, _count: true, _sum: { enaklWeightKg: true } }),
    dailyTrend(trendAp, period),
    scope ? Promise.resolve([]) : prisma.airport.findMany({ where: { kind: 'AIRPORT', active: true }, orderBy: { id: 'asc' } }),
    // Xarita uchun: har aeroportga yo'ldagi vagonlar soni (faqat butun tarmoqni ko'radiganlar)
    scope ? Promise.resolve([]) : prisma.wagon.groupBy({ by: ['airportId'], where: { status: 'IN_TRANSIT' }, _count: true }),
  ]);
  const transitMap = new Map(transitBy.map((g) => [g.airportId, g._count]));
  const t1 = (kg: number) => Math.round(kg / 100) / 10;
  const total = rows.reduce((a, r) => a + r.totalKg, 0);
  const withDays = rows.filter((r) => r.supply.days !== null);
  // O'rtacha ta'minlanganlik: jami ishlatish mumkin ÷ jami kunlik sarf (oddiy o'rtacha emas — og'irlikli)
  const avg = withDays.reduce((a, r) => a + r.supply.usableKg, 0) / Math.max(1, withDays.reduce((a, r) => a + r.supply.avgDailyKg, 0));
  const critical = rows.filter((r) => r.supply.level === 'RED').length;
  const sorted = [...rows].sort((a, b) => (b.supply.days ?? 999) - (a.supply.days ?? 999));
  const maxDays = Math.max(14, ...rows.map((r) => r.supply.days ?? 0));

  return (
    <>
      <h1>{tt("Раҳбарият панели")}</h1>
      <div className="grid kpis">
        <div className="card kpi"><div className="label">{tt("Жами қолдиқ (барча аэропортлар)")}</div><div className="value">{tt("{0} тн", tn(total))}</div></div>
        <div className="card kpi"><div className="label">{tt("Йўлдаги вагонлар")}</div><div className="value">{tt("{0} / {1} тн", transit._count, tn(transit._sum.enaklWeightKg ?? 0))}</div></div>
        <div className="card kpi"><div className="label">{tt("Ўртача таъминланганлик")}</div><div className="value" style={{ color: 'var(--green)' }}>{tt("{0} кун", avg.toFixed(1))}</div></div>
        <div className="card kpi"><div className="label">{tt("Критик аэропортлар (< 5 кун)")}</div><div className="value" style={{ color: critical ? 'var(--red)' : undefined }}>{critical}</div></div>
      </div>

      {!scope && (
        <div className="grid two mb">
          <div className="card">
            <div className="card-head">
              <h2>{tt("Аэропортлар тармоғи ва таъминот йўллари")}</h2>
              <span className="legend small muted">
                <span><i className="dot bg-RED" />{tt("< 5 кун")}</span>
                <span><i className="dot bg-YELLOW" />{tt("5–7 кун")}</span>
                <span><i className="dot bg-GREEN" />{tt("> 7 кун")}</span>
              </span>
            </div>
            <NetworkMap rows={rows} transit={transitMap} tt={tt} />
            <p className="muted small">{tt("Схема: жойлашув тахминий. Нуқтадаги сон — таъминланганлик (кун), «ваг.» — йўлдаги вагонлар. Нуқта босилса — аэропорт резервуарлари.")}</p>
          </div>
          <div className="card">
            <h2>{tt("Чора кўриш керак")}</h2>
            <div className="alerts">
              {alerts.length === 0 && <div className="muted">{tt("Ҳозирча огоҳлантириш йўқ")}</div>}
              {alerts.slice(0, 10).map((a) => <div key={a.key} className={`alert ${a.level}`}>{a.text}</div>)}
            </div>
            {['ADMIN', 'LOGISTICS', 'MANAGEMENT'].includes(s.role) && (
              <div className="row-flex" style={{ marginTop: 14 }}>
                <Link className="btn" href="/plan">{tt("Таъминот режаси →")}</Link>
                <Link className="btn" href="/wagons">{tt("Вагонлар →")}</Link>
              </div>
            )}
          </div>
        </div>
      )}

      <div className={scope ? 'grid two' : 'grid'}>
        <div className="card">
          <h2>{tt("Таъминланганлик, кун (ТС-1 + Jet A-1)")}</h2>
          <div className="scroll">
            <table className="t">
              <thead><tr><th>{tt("Аэропорт")}</th><th className="n">{tt("Қолдиқ, тн")}</th><th className="n">{tt("Захира/МО, тн")}</th><th className="n">{tt("Сарф, тн/кун")}</th><th>{tt("Таъминланганлик")}</th></tr></thead>
              <tbody>
                {sorted.map((r) => (
                  <tr key={r.airportId}>
                    <td><Link href={`/tanks?ap=${r.airportId}`}>{tt(r.name)}</Link></td>
                    <td className="n">{tn(r.totalKg)}</td>
                    <td className="n muted">{r.reservedKg ? tn(r.reservedKg) : '—'}</td>
                    <td className="n">{tn(r.supply.avgDailyKg)}</td>
                    <td>
                      <div className="bar">
                        <div className="track"><div className={`fill bg-${r.supply.level}`} style={{ width: `${Math.min(100, ((r.supply.days ?? 0) / maxDays) * 100)}%` }} /></div>
                        <span className={`c-${r.supply.level}`}>{r.supply.days === null ? '—' : r.supply.days.toFixed(1)}</span>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="muted small">{tt("Ишлатиш мумкин бўлган қолдиқ = жами − Ҳукумат захираси − МО (қолдиқ технологик қолдиқсиз юритилади). Сарф — охирги 30 кун ўртачаси. Тасдиқланмаган (юборилган) операциялар ҳам ҳисобга киради.")}</p>
        </div>

        {scope ? (
          <div className="card">
            <h2>{tt("Огоҳлантиришлар")}</h2>
            <div className="alerts">
              {alerts.length === 0 && <div className="muted">{tt("Ҳозирча огоҳлантириш йўқ")}</div>}
              {alerts.slice(0, 14).map((a) => <div key={a.key} className={`alert ${a.level}`}>{a.text}</div>)}
            </div>
          </div>
        ) : ['ADMIN', 'MANAGEMENT', 'LOGISTICS'].includes(s.role) && (
          <div className="row-flex">
            <a className="btn primary" href="/api/reports/summary">{tt("⬇ Excel ҳисобот")}</a>
          </div>
        )}
      </div>
      <p className="muted small" style={{ marginTop: 10 }}>{tt("Жами: {0} кг", fmtKg(total))}</p>

      <h2 style={{ marginTop: 22 }}>{tt("Динамика")}</h2>
      <form className="filters">
        {!scope && (
          <label className="f">{tt("Аэропорт")}<select name="tap" defaultValue={trendAp ?? ''}><option value="">{tt("— барчаси —")}</option>{airports.map((a) => <option key={a.id} value={a.id}>{tt(a.nameUz)}</option>)}</select></label>
        )}
        <label className="f">{tt("Давр")}<select name="d" defaultValue={period}>{PERIODS.map((d) => <option key={d} value={d}>{tt("{0} кун", d)}</option>)}</select></label>
        <button className="btn">{tt("Кўрсатиш")}</button>
      </form>
      <div className="grid cols-2">
        <TrendChart kind="line" unit={tt("тн")} title={tt("Қолдиқ, тн (кун охирига, барча мулк эгалари)")} tableLabel={tt("Жадвал кўриниши")} dayLabel={tt("Сана")}
          points={trend.map((p) => ({ day: p.day, v: p.balanceKg === null ? null : t1(p.balanceKg) }))} />
        <TrendChart kind="bar" unit={tt("тн")} title={tt("Сарф (заправка), тн/кун")} tableLabel={tt("Жадвал кўриниши")} dayLabel={tt("Сана")}
          points={trend.map((p) => ({ day: p.day, v: t1(p.refuelKg) }))} />
      </div>
      <p className="muted small">{tt("Кечаги кунгача; бугунги маълумот кун якунида қўшилади. Ишга тушириш санасидан олдинги қолдиқ кўрсатилмайди, сарф — кўчирилган тарихдан.")}</p>
    </>
  );
}
