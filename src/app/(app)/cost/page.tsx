import Link from 'next/link';
import { requireSession } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { can } from '@/lib/roles';
import { today, usdRateOn } from '@/lib/queries';
import { evaluateBatches } from '@/lib/batches';
import { addSalePrice, saveFactAndLock } from './actions';
import Flash from '../flash';
import { getTT } from '@/lib/i18n/server';

export const dynamic = 'force-dynamic';
const usd = (n: number) => n.toLocaleString('ru-RU', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const uzs = (n: number) => Math.round(n).toLocaleString('ru-RU');

export default async function CostPage({ searchParams }: { searchParams: Promise<{ id?: string; f?: string; ok?: string; e?: string }> }) {
  const tt = await getTT();
  const s = await requireSession(['ADMIN', 'COMMERCE', 'LOGISTICS', 'MANAGEMENT']);
  const sp = await searchParams;
  // Filtr: ochiq shartnomalar (sukut), yopilganlar yoki barchasi — bir yilda yuzlab partiya bo'ladi
  const f = sp.f === 'closed' || sp.f === 'all' ? sp.f : 'open';
  const where = f === 'all' ? {} : { contract: { closed: f === 'closed' } };
  const [batches, rate, grades, airports, prices] = await Promise.all([
    evaluateBatches(where),
    usdRateOn(),
    prisma.fuelGrade.findMany(),
    prisma.airport.findMany({ where: { kind: 'AIRPORT' }, orderBy: { id: 'asc' } }),
    prisma.salePrice.findMany({ include: { grade: true, airport: true }, orderBy: { validFrom: 'desc' }, take: 12 }),
  ]);
  const sel = batches.find((b) => b.id === Number(sp.id)) ?? (Number(sp.id) ? (await evaluateBatches({ id: Number(sp.id) }))[0] : undefined) ?? batches.find((b) => b.fact) ?? batches[0];
  const href = (o: Record<string, string>) => `/cost?${new URLSearchParams({ ...(f !== 'open' ? { f } : {}), ...o }).toString()}`;

  return (
    <>
      <div className="row-flex" style={{ justifyContent: 'space-between' }}>
        <h1>{tt("Таннарх калькулятори")}</h1>
        <span className="muted">{tt("Курс МБ:")}{' '}<b>{uzs(rate)}</b></span>
      </div>
      <Flash sp={sp} />

      <div className="row-flex mb no-print">
        {([['open', tt("Очиқ шартномалар")], ['closed', tt("Ёпилган шартномалар")], ['all', tt("Барчаси")]] as const).map(([k, l]) => (
          <Link key={k} href={k === 'open' ? '/cost' : `/cost?f=${k}`} className={`btn ${k === f ? 'primary' : ''}`}>{l}</Link>
        ))}
        <span className="muted small">{tt("{0} та партия", batches.length)}</span>
      </div>

      <div className="card scroll mb tall">
        <table className="t">
          <thead><tr><th>{tt("Партия")}</th><th>{tt("Етказиб берувчи")}</th><th>{tt("Марка")}</th><th>{tt("Аэропорт")}</th><th className="n">{tt("Прогноз, $/тн")}</th><th className="n">{tt("Факт, $/тн")}</th><th className="n">{tt("Сотув, $/тн")}</th><th className="n">{tt("Рентабеллик")}</th><th>{tt("Ҳолат")}</th></tr></thead>
          <tbody>
            {batches.map((b) => (
              <tr key={b.id} style={b.id === sel?.id ? { background: 'var(--teal-soft)' } : undefined}>
                <td><Link href={href({ id: String(b.id) })}>{b.code}</Link> <Link href={`/batches/${b.id}`} className="small muted">📎</Link></td>
                <td>{tt(b.supplier)}</td><td>{tt(b.grade)}</td><td>{tt(b.airport)}</td>
                <td className="n">{b.forecast ? usd(b.forecast.totalUsd) : '—'}</td>
                <td className="n">{b.fact ? usd(b.fact.totalUsd) : '—'}</td>
                <td className="n">{b.saleUsd ? usd(b.saleUsd) : '—'}</td>
                <td className="n">{b.profit ? <span className={`c-${b.profit.level}`}>{b.profit.marginPct > 0 ? '+' : ''}{b.profit.marginPct.toFixed(1)}%</span> : '—'}</td>
                <td>{b.locked ? <span className="pill GREEN">{tt("Факт қулфланган")}</span> : b.forecast ? <span className="pill YELLOW">{tt("Прогноз")}</span> : <span className="pill muted">{tt("Варақа йўқ")}</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {sel && sel.forecast && (
        <div className="grid two">
          <div className="card scroll">
            <h2>{tt("Партия: {0} · {1} · {2}", sel.code, tt(sel.grade), tt(sel.airport))}</h2>
            <table className="t">
              <thead><tr><th>{tt("Харажат моддаси")}</th><th className="n">{tt("Прогноз, $/тн")}</th><th className="n">{tt("Факт, $/тн")}</th><th className="n">{tt("Фарқ")}</th></tr></thead>
              <tbody>
                {sel.forecast.lines.map((l, i) => {
                  const f = sel.fact?.lines[i].usd;
                  const d = f !== undefined ? f - l.usd : 0;
                  const label = l.key === 'excise' && sel.forecastInput ? tt("Акциз ({0} сўм ÷ {1})", uzs(sel.forecastInput.rates.exciseUzs), uzs(sel.forecastInput.rates.usdRate)) : tt(l.label);
                  return (
                    <tr key={l.key}>
                      <td>{label}</td><td className="n">{usd(l.usd)}</td><td className="n">{f !== undefined ? usd(f) : '—'}</td>
                      <td className="n" style={{ color: d > 0.004 ? 'var(--amber)' : d < -0.004 ? 'var(--green)' : undefined }}>{f !== undefined ? `${d > 0 ? '+' : ''}${usd(d)}` : ''}</td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr><td>{tt("Жами таннарх, $/тн")}</td><td className="n">{usd(sel.forecast.totalUsd)}</td><td className="n">{sel.fact ? usd(sel.fact.totalUsd) : '—'}</td><td className="n">{sel.fact ? usd(sel.fact.totalUsd - sel.forecast.totalUsd) : ''}</td></tr>
                <tr><td>{tt("Жами таннарх, сўм/тн")}</td><td className="n">{uzs(sel.forecast.totalUzs)}</td><td className="n">{sel.fact ? uzs(sel.fact.totalUzs) : '—'}</td><td /></tr>
              </tfoot>
            </table>
            <p className="muted small">{tt("Маҳаллий ва импорт нархлари ҚҚСсиз солиштирилади. Ставкалар партия ҳисобланган кундаги қийматлар билан сақланади — кейинги ўзгаришлар эски партияга таъсир қилмайди.")}</p>
          </div>

          <div className="grid">
            <div className="card">
              <h2>{tt("Рентабеллик")}</h2>
              {sel.saleUsd && sel.profit ? (
                <>
                  <div>{tt("Сотув нархи (ҚҚСсиз):")}{' '}<b>{tt("{0} $/тн", usd(sel.saleUsd))}</b></div>
                  <div>{tt("Таннарх ({0}):", sel.fact ? tt("факт") : tt("прогноз"))}{' '}<b>{tt("{0} $/тн", usd(sel.current!.totalUsd))}</b></div>
                  <div className={`big c-${sel.profit.level}`}>{sel.profit.marginPct > 0 ? '+' : ''}{sel.profit.marginPct.toFixed(1)}%</div>
                  <div className="small muted">{tt("Маржа = (сотув − таннарх) ÷ сотув. Устама (÷ таннарх): {0}%. Чегара: <0% қизил, 0–3% сариқ, >3% яшил.", sel.profit.markupPct.toFixed(1))}</div>
                  {sel.profit.level === 'RED' && <div className="alert RED" style={{ marginTop: 8 }}>{tt("Зарар: Тижорат бўлимига сигнал")}</div>}
                </>
              ) : <div className="muted">{tt("Сотув нархи киритилмаган")}</div>}
            </div>

            {can.editCostFact(s.role) && !sel.locked && (
              <form action={saveFactAndLock} className="card">
                <h2>{tt("Факт рақамлар (БЮД, Т/Й ҳужжатлари)")}</h2>
                <input type="hidden" name="batchId" value={sel.id} />
                <input type="hidden" name="_back" value={`/cost?id=${sel.id}`} />
                <div className="form" style={{ gridTemplateColumns: '1fr 1fr' }}>
                  <label className="f">{tt("Нарх ({0}/тн)", sel.forecastInput!.kind === 'IMPORT_USD' ? '$' : tt("сўм"))}<input name="price" defaultValue={sel.factInput?.price ?? sel.forecastInput!.price} /></label>
                  <label className="f">{tt("Т/Й факт, $/тн")}<input name="railUsd" defaultValue={sel.factInput?.railUsd ?? sel.forecastInput!.railUsd} required /></label>
                  <label className="f">{tt("Курс санаси")}<input type="date" name="rateDay" defaultValue={today()} /></label>
                  <label className="f row-flex" style={{ flexDirection: 'row', alignItems: 'center', marginTop: 18 }}><input type="checkbox" name="hasSt1" defaultChecked={sel.forecastInput!.hasSt1} />{' '}{tt("СТ-1 бор")}</label>
                  <label className="f row-flex" style={{ flexDirection: 'row', alignItems: 'center' }}><input type="checkbox" name="lock" />{' '}{tt("Таннархни қулфлаш")}</label>
                </div>
                <button className="btn primary" style={{ marginTop: 10 }}>{tt("Сақлаш")}</button>
              </form>
            )}

            {can.editSalePrice(s.role) && (
              <form action={addSalePrice} className="card">
                <input type="hidden" name="_back" value={`/cost?id=${sel.id}`} />
                <h2>{tt("Сотув нархи киритиш (ҚҚСсиз)")}</h2>
                <div className="form" style={{ gridTemplateColumns: '1fr 1fr' }}>
                  <label className="f">{tt("Марка")}<select name="gradeId" defaultValue={sel.gradeId}>{grades.map((g) => <option key={g.id} value={g.id}>{tt(g.name)}</option>)}</select></label>
                  <label className="f">{tt("Аэропорт")}<select name="airportId" defaultValue={sel.airportId}><option value="">{tt("барча аэропортлар")}</option>{airports.map((a) => <option key={a.id} value={a.id}>{tt(a.nameUz)}</option>)}</select></label>
                  <label className="f">{tt("Нарх, $/тн")}<input name="usdPerTon" required inputMode="decimal" /></label>
                  <label className="f">{tt("Амал қилиш санаси")}<input type="date" name="validFrom" defaultValue={today()} /></label>
                </div>
                <button className="btn primary" style={{ marginTop: 10 }}>{tt("Қўшиш")}</button>
                <table className="t small" style={{ marginTop: 10 }}>
                  <tbody>{prices.map((p) => <tr key={p.id}><td>{tt(p.grade.name)}</td><td>{tt(p.airport?.nameUz) ?? tt("барчаси")}</td><td className="n">{usd(Number(p.usdPerTon))}</td><td className="muted">{p.validFrom.toISOString().slice(0, 10)}</td></tr>)}</tbody>
                </table>
              </form>
            )}
          </div>
        </div>
      )}
    </>
  );
}
