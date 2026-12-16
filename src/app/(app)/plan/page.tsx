import { requireSession } from '@/lib/auth';
import { supplyPlan, stockoutDate, PLAN_DEFAULTS } from '@/lib/plan';
import { getTT } from '@/lib/i18n/server';

export const dynamic = 'force-dynamic';

const clamp = (v: string | undefined, lo: number, hi: number, def: number) => { const n = Number(v); return v && Number.isFinite(n) && n >= lo && n <= hi ? n : def; };
const T = (kg: number) => Math.round(kg / 1000).toLocaleString('ru-RU');
const dm = (d: string) => d.split('-').reverse().slice(0, 2).join('.');
const LEVEL: Record<string, [string, string]> = { RED: ['Шошилинч', 'RED'], YELLOW: ['Буюртма керак', 'YELLOW'], GREEN: ['Етарли', 'GREEN'], NONE: ['Сарф йўқ', 'muted'] };

export default async function PlanPage({ searchParams }: { searchParams: Promise<{ target?: string; wagon?: string }> }) {
  const tt = await getTT();
  await requireSession(['ADMIN', 'MANAGEMENT', 'LOGISTICS']);
  const sp = await searchParams;
  const opts = { targetDays: clamp(sp.target, 1, 90, PLAN_DEFAULTS.targetDays), wagonT: clamp(sp.wagon, 20, 80, PLAN_DEFAULTS.wagonT) };
  const rows = await supplyPlan(opts);
  const totalWagons = rows.reduce((s, r) => s + r.wagons, 0);
  return (
    <>
      <h1>{tt("Таъминот режаси")}</h1>
      <form className="filters">
        <label className="f">{tt("Мақсад: заҳира, кун")}<input name="target" type="number" min={1} max={90} defaultValue={opts.targetDays} style={{ width: 90 }} /></label>
        <label className="f">{tt("Вагон, т")}<input name="wagon" type="number" min={20} max={80} defaultValue={opts.wagonT} style={{ width: 90 }} /></label>
        <button className="btn">{tt("Ҳисоблаш")}</button>
        <a className="btn" href={`/api/reports/plan?target=${opts.targetDays}&wagon=${opts.wagonT}`} style={{ marginLeft: 'auto' }}>{tt("⬇ Excel")}</a>
      </form>
      <div className="card scroll">
        <table className="t">
          <thead><tr>
            <th>{tt("Аэропорт")}</th><th>{tt("Марка")}</th><th className="n">{tt("Ишлатиш мумкин, т")}</th><th className="n">{tt("Сарф, т/кун")}</th><th className="n">{tt("Кун")}</th>
            <th className="n">{tt("Йўлда, т")}</th><th className="n">{tt("Бўш жой, т")}</th><th>{tt("Тугаш санаси")}</th><th className="n">{tt("Етказиш, кун")}</th>
            <th className="n">{tt("Тавсия, т")}</th><th className="n">{tt("Вагон")}</th><th>{tt("Ҳолат")}</th>
          </tr></thead>
          <tbody>
            {rows.map((r) => {
              const [lbl, cls] = LEVEL[r.level];
              const so = stockoutDate(r);
              return (
                <tr key={`${r.airportId}:${r.gradeId}`}>
                  <td>{tt(r.airport)}</td><td>{tt(r.grade)}</td>
                  <td className="n">{T(r.usableKg)}</td><td className="n">{r.avgDailyKg ? (r.avgDailyKg / 1000).toFixed(1) : '—'}</td>
                  <td className="n">{r.daysNow === null ? '—' : r.daysNow.toFixed(1)}</td>
                  <td className="n">{r.transitKg ? tt("{0} ({1} ваг.)", T(r.transitKg), r.transitWagons) : '—'}</td>
                  <td className="n">{T(r.freeKg)}</td>
                  <td style={{ color: r.level === 'RED' ? 'var(--red)' : undefined }}>{so ? dm(so) : tt("{0} кундан кейин", 60)}</td>
                  <td className="n">{r.leadDays}</td>
                  <td className="n"><b>{r.orderKg ? T(r.orderKg) : '—'}</b>{r.spaceLimited ? <div className="small" style={{ color: 'var(--amber)' }}>{tt("керак {0}, жой етмайди", T(r.needKg))}</div> : null}</td>
                  <td className="n"><b>{r.wagons || '—'}</b></td>
                  <td><span className={`pill ${cls}`}>{tt(lbl)}</span></td>
                </tr>
              );
            })}
          </tbody>
          <tfoot><tr><td colSpan={10}>{tt("Жами тавсия")}</td><td className="n">{totalWagons}</td><td /></tr></tfoot>
        </table>
      </div>
      <p className="muted small">{tt("Ишлатиш мумкин = қолдиқ − Ҳукумат заҳираси/МО (қолдиқ технологик қолдиқсиз юритилади). Сарф — охирги 30 кун ўртачаси (марка бўйича). Тугаш санаси йўлдаги вагонларни кутилган кунида қўшиб ҳисобланади. Етказиш — шу аэропортга Т/Й тарифлари бўйича ўртача йўл кунлари + 1. Тавсия: буюртма келган куни мақсадли кунлик заҳира бўлиши учун керакли масса, лекин резервуарда шу пайтда бўшайдиган жойдан ошмайди. «Шошилинч» — йўлдаги вагонлар билан ҳам заҳира янги буюртма етиб келгунча тугайди: переброска ёки тезкор етказиб бериш керак.")}</p>
    </>
  );
}
