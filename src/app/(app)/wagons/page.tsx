import { requireSession, isScoped } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { iso, today, rateOn } from '@/lib/queries';
import { delayDays, acceptanceDiff } from '@/lib/domain/wagon';
import { can } from '@/lib/roles';
import Flash from '../flash';
import { createWagon, changeWagonStatus, importEnakl } from './actions';
import { getTT } from '@/lib/i18n/server';

export const dynamic = 'force-dynamic';

const STATUS: Record<string, [string, string]> = {
  PLANNED: ['Режалаштирилган', 'muted'], IN_TRANSIT: ['Йўлда', 'teal'], ARRIVED: ['Етиб келди', 'navy'], UNLOADING: ['Сливга тайёр', 'navy'],
  ACCEPTED: ['Қабул қилинди', 'GREEN'], PARTIAL: ['Қисман қабул', 'YELLOW'], REJECTED: ['Рад этилди', 'RED'], REDIRECTED: ['Йўналтирилди', 'YELLOW'],
};
const WAGON_LIMIT = 300;
const dm = (d: Date) => iso(d).slice(5).split('-').reverse().join('.');

export default async function WagonsPage({ searchParams }: { searchParams: Promise<{ ap?: string; st?: string; q?: string; ok?: string; e?: string }> }) {
  const tt = await getTT();
  const s = await requireSession(['ADMIN', 'LOGISTICS', 'MANAGEMENT', 'OPERATOR', 'AIRPORT_HEAD']);
  const sp = await searchParams;
  const airports = await prisma.airport.findMany({ where: { active: true }, orderBy: { id: 'asc' } });
  const airportId = isScoped(s) ? s.airportId! : Number(sp.ap) || null;
  const q = (sp.q ?? '').trim();
  const wagons = await prisma.wagon.findMany({
    where: {
      ...(airportId ? { airportId } : {}),
      ...(sp.st ? { status: sp.st as never } : {}),
      ...(q ? { OR: [{ number: { contains: q } }, { enakl: { contains: q, mode: 'insensitive' } }] } : {}),
    },
    include: { airport: true, batch: { include: { contract: { include: { grade: true } } } } },
    orderBy: [{ shippedAt: 'desc' }, { number: 'asc' }],
    take: WAGON_LIMIT + 1,
  });
  // bir yillik tarixda minglab vagon bor: oxirgilarini ko'rsatamiz, qolgani filtr orqali
  const more = wagons.length > WAGON_LIMIT;
  if (more) wagons.length = WAGON_LIMIT;
  const norm = await rateOn('NATURAL_LOSS_NORM_PCT').catch(() => 0.5);
  const t = today();
  const accepted = wagons.filter((w) => w.factWeightKg !== null).slice(0, 3);
  const edit = can.editWagons(s.role);
  const batches = edit ? await prisma.batch.findMany({ where: { contract: { closed: false } }, include: { contract: { include: { grade: true } } }, orderBy: { code: 'asc' } }) : [];
  const back = `/wagons?${new URLSearchParams(Object.entries({ ap: sp.ap ?? '', st: sp.st ?? '', q }).filter(([, v]) => v)).toString()}`;

  return (
    <>
      <h1>{tt("Йўлдаги ва келган вагонлар")}</h1>
      <Flash sp={sp} />
      <form className="filters">
        <label className="f">{tt("Вагон / E-nakl")}<input name="q" defaultValue={q} placeholder={tt("🔍 рақам")} /></label>
        {!isScoped(s) && (
          <label className="f">{tt("Аэропорт")}<select name="ap" defaultValue={airportId ?? ''}><option value="">{tt("барчаси")}</option>{airports.map((a) => <option key={a.id} value={a.id}>{tt(a.nameUz)}</option>)}</select>
          </label>
        )}
        <label className="f">{tt("Ҳолат")}<select name="st" defaultValue={sp.st ?? ''}><option value="">{tt("барчаси")}</option>{Object.entries(STATUS).map(([k, [l]]) => <option key={k} value={k}>{tt(l)}</option>)}</select>
        </label>
        <button className="btn">{tt("Кўрсатиш")}</button>
      </form>
      {more && <p className="muted" style={{ margin: '0 0 8px' }}>{tt("Охирги {0} та вагон кўрсатилмоқда — қолганини филтр ёки қидирув орқали топинг.", WAGON_LIMIT)}</p>}
      <div className="card scroll tall">
        <table className="t">
          <thead><tr><th>{tt("Вагон №")}</th><th>E-nakl</th><th>{tt("Шартнома")}</th><th>{tt("Марка")}</th><th>{tt("Йўналиш")}</th><th className="n">{tt("Вазн, тн")}</th><th>{tt("Жўнатилди")}</th><th>{tt("Прогноз")}</th><th>{tt("Ҳолат")}</th><th>{tt("СТ-1")}</th><th>{tt("Амал")}</th></tr></thead>
          <tbody>
            {wagons.map((w) => {
              const late = w.status === 'IN_TRANSIT' ? delayDays(iso(w.expectedAt), t) : 0;
              const [label, cls] = late ? [tt("Кечикмоқда"), 'YELLOW'] : [tt(STATUS[w.status][0]), STATUS[w.status][1]];
              return (
                <tr key={w.id}>
                  <td>{w.number}</td>
                  <td className="muted">{w.enakl}</td>
                  <td>{w.batch.contract.number}</td>
                  <td>{tt(w.batch.contract.grade.name)}</td>
                  <td>{tt(w.fromStation)} → {tt(w.airport.nameUz)}</td>
                  <td className="n">{(w.enaklWeightKg / 1000).toFixed(1)}</td>
                  <td>{dm(w.shippedAt)}</td>
                  <td className={late ? 'neg' : ''}>{dm(w.expectedAt)}{late ? ` (+${late})` : ''}</td>
                  <td><span className={`pill ${cls}`}>{label}</span></td>
                  <td>{w.hasSt1 ? <span className="pill GREEN">{tt("бор")}</span> : w.batch.contract.number.startsWith(tt("Импорт")) ? <span className="pill RED">{tt("йўқ")}</span> : '—'}</td>
                  <td><StatusForm w={w} edit={edit || w.airportId === s.airportId} logist={edit} airports={airports} back={back} /></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {accepted.map((w) => {
        const d = acceptanceDiff(w.enaklWeightKg, w.factWeightKg!, norm);
        return (
          <div key={w.id} className="card" style={{ marginTop: 10 }}>
            <b>{tt("Вагон {0} — қабул:", w.number)}</b>{' '}{tt("E-nakl вазни {0} кг, қабулдаги факт {1} кг → фарқ{2}", w.enaklWeightKg.toLocaleString('ru-RU'), w.factWeightKg!.toLocaleString('ru-RU'), ' ')}<b className={d.withinNorm ? 'c-YELLOW' : 'c-RED'}>{tt("{0}{1} кг ({2}%)", d.lossKg > 0 ? '−' : '+', Math.abs(d.lossKg).toLocaleString('ru-RU'), Math.abs(d.lossPct))}</b>, {d.withinNorm ? tt("норма ({0}%) ичида", norm) : tt("норма ({0}%) дан ошди", norm)}.
            {w.batch.contract.number.startsWith(tt("Импорт")) && !w.hasSt1 && <b className="neg">{' '}{tt("СТ-1 йўқ → қўшимча бож ҳисобланади.")}</b>}
          </div>
        );
      })}
      {edit && (
        <div className="grid two" style={{ marginTop: 14 }}>
          <form action={createWagon} className="card">
            <h2>{tt("Янги вагон")}</h2>
            <input type="hidden" name="_back" value={back} />
            <div className="form" style={{ gridTemplateColumns: 'repeat(3, minmax(0, 1fr))' }}>
              <label className="f">{tt("Вагон № (8 рақам)")}<input name="number" required pattern="\d{8}" /></label>
              <label className="f">E-nakl<input name="enakl" /></label>
              <label className="f">{tt("Вазн (E-nakl), тн")}<input name="weightT" required inputMode="decimal" /></label>
              <label className="f wide">{tt("Партия")}<select name="batchId">{batches.map((b) => <option key={b.id} value={b.id}>{b.code} · {tt(b.contract.grade.name)}</option>)}</select></label>
              <label className="f">{tt("Жўнатилган сана")}<input type="date" name="shippedAt" defaultValue={t} required /></label>
              <label className="f row-flex" style={{ flexDirection: 'row', alignItems: 'center' }}><input type="checkbox" name="hasSt1" />{' '}{tt("СТ-1 бор")}</label>
            </div>
            <button className="btn primary" style={{ marginTop: 10 }}>{tt("Қўшиш")}</button>
          </form>
          <form action={importEnakl} className="card">
            <h2>{tt("E-nakl дан импорт (Excel)")}</h2>
            <input type="hidden" name="_back" value={back} />
            <p className="small muted">{tt("Устунлар: Вагон · E-nakl · Вазн, кг · Жўнатилган сана · Партия · СТ-1. Битта қаторда хато бўлса — ҳеч нарса ёзилмайди.")}</p>
            <div className="row-flex">
              <input type="file" name="file" accept=".xlsx" required />
              <button className="btn primary">{tt("Импорт")}</button>
              <a className="btn" href="/api/wagons/template">{tt("⬇ Шаблон")}</a>
            </div>
          </form>
        </div>
      )}
      <p className="muted small">{tt("Етиб келиш санаси = жўнатилган сана + Т/Й матрицасидаги йўл кунлари + 1 кун захира. Слив вагонга боғланиб киритилса, вагон факт вазн билан қабул қилинади.")}</p>
    </>
  );
}

const ACTIONS: Record<string, [string, string][]> = {
  IN_TRANSIT: [['ARRIVED', 'Етиб келди'], ['REDIRECTED', 'Йўналтириш'], ['REJECTED', 'Рад этиш']],
  ARRIVED: [['UNLOADING', 'Сливга тайёр'], ['REJECTED', 'Рад этиш'], ['REDIRECTED', 'Йўналтириш']],
  UNLOADING: [['REJECTED', 'Рад этиш']],
};

async function StatusForm({ w, edit, logist, airports, back }: {
  w: { id: number; status: string; airportId: number }; edit: boolean; logist: boolean; airports: { id: number; nameUz: string }[]; back: string;
}) {
  const tt = await getTT();
  const opts = (ACTIONS[w.status] ?? []).filter(([k]) => logist || k !== 'REDIRECTED');
  if (!edit || !opts.length) return null;
  return (
    <form action={changeWagonStatus} className="row-flex" style={{ flexWrap: 'nowrap' }}>
      <input type="hidden" name="_back" value={back} />
      <input type="hidden" name="id" value={w.id} />
      <select name="status" style={{ padding: '3px 6px' }}>{opts.map(([k, l]) => <option key={k} value={k}>{tt(l)}</option>)}</select>
      {logist && <select name="airportId" defaultValue="" title={tt("Йўналтириш учун")} style={{ padding: '3px 6px', width: 100 }}><option value="">{tt("манзил…")}</option>{airports.filter((a) => a.id !== w.airportId).map((a) => <option key={a.id} value={a.id}>{tt(a.nameUz)}</option>)}</select>}
      <input name="reason" placeholder={tt("сабаб")} style={{ padding: '3px 6px', width: 80 }} />
      <button className="btn" style={{ padding: '3px 8px' }}>OK</button>
    </form>
  );
}
