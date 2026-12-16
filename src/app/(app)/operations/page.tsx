import { requireSession, isScoped } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { can } from '@/lib/roles';
import { D, today, balances, airportSupply, monthClosed, COUNTED } from '@/lib/queries';
import { OP_LABEL, OP_SIGN, type OpType } from '@/lib/domain/balance';
import OpForm from './op-form';
import Flash from '../flash';
import { decideDay, submitDraft, importOperations } from './actions';
import { getTT } from '@/lib/i18n/server';
import { I18nProvider } from '@/lib/i18n/client';
import { RU } from '@/lib/i18n/ru';

export const dynamic = 'force-dynamic';

const STATUS: Record<string, [string, string]> = {
  DRAFT: ['Қоралама', 'muted'], SUBMITTED: ['Тасдиқланмаган', 'YELLOW'], APPROVED: ['Тасдиқланган', 'GREEN'], RETURNED: ['Қайтарилган', 'RED'], CANCELLED: ['Сторно', 'muted'],
};
const counted = (st: string) => (COUNTED as readonly string[]).includes(st);

export default async function OperationsPage({ searchParams }: { searchParams: Promise<{ ap?: string; day?: string; ok?: string; e?: string }> }) {
  const tt = await getTT();
  const s = await requireSession(['ADMIN', 'OPERATOR', 'AIRPORT_HEAD', 'LOGISTICS', 'ACCOUNTANT', 'MANAGEMENT']);
  const sp = await searchParams;
  const airports = await prisma.airport.findMany({ where: { active: true }, orderBy: { id: 'asc' } });
  const airportId = isScoped(s) ? s.airportId! : Number(sp.ap) || airports[0].id;
  const day = /^\d{4}-\d{2}-\d{2}$/.test(sp.day ?? '') ? sp.day! : today();

  const [ops, approval, grades, owners, airlines, tanks, wagons, bal, supply, closed] = await Promise.all([
    prisma.operation.findMany({
      where: { airportId, day: D(day) },
      include: { grade: true, owner: true, airline: true, counterAirport: true, counterOwner: true, tank: true, wagon: true, corrections: { where: { status: 'PENDING' }, select: { id: true } } },
      orderBy: { at: 'asc' },
    }),
    prisma.dayApproval.findUnique({ where: { airportId_day: { airportId, day: D(day) } }, include: { user: true } }),
    prisma.fuelGrade.findMany({ orderBy: { id: 'asc' } }),
    prisma.owner.findMany({ orderBy: { id: 'asc' } }),
    prisma.airline.findMany({ where: { active: true }, orderBy: { name: 'asc' } }),
    prisma.tank.findMany({ where: { airportId, inService: true }, orderBy: { code: 'asc' } }),
    prisma.wagon.findMany({ where: { airportId, status: { in: ['ARRIVED', 'UNLOADING'] } }, include: { batch: { include: { contract: true } } } }),
    balances({ airportId, upTo: day }),
    airportSupply(airportId),
    monthClosed(airportId, day),
  ]);
  const ap = airports.find((a) => a.id === airportId)!;
  const balMap: Record<string, number> = {};
  for (const b of bal) balMap[`${b.gradeId}:${b.ownerId}`] = b.massKg;
  const nowTas = new Date(Date.now() + 5 * 3600_000).toISOString().slice(11, 16);

  const inKg = ops.filter((o) => counted(o.status) && OP_SIGN[o.type as OpType] > 0).reduce((a, o) => a + o.massKg, 0);
  const outKg = ops.filter((o) => counted(o.status) && OP_SIGN[o.type as OpType] < 0).reduce((a, o) => a + o.massKg, 0);
  const negatives = bal.filter((b) => b.massKg < 0);
  const fmt = (n: number) => n.toLocaleString('ru-RU');

  return (
    <>
      <h1>{tt("Кунлик операциялар — {0}", tt(ap.nameUz))}</h1>
      <Flash sp={sp} />
      <form className="filters">
        {!isScoped(s) && (
          <label className="f">{tt("Аэропорт")}<select name="ap" defaultValue={airportId}>{airports.map((a) => <option key={a.id} value={a.id}>{tt(a.nameUz)}</option>)}</select>
          </label>
        )}
        <label className="f">{tt("Сана")}<input type="date" name="day" defaultValue={day} max={today()} /></label>
        <button className="btn">{tt("Кўрсатиш")}</button>
        <span className="row-flex" style={{ marginLeft: 'auto' }}>{tt("Кун ҳолати:")}{' '}<span className={`pill ${approval?.status === 'APPROVED' ? 'GREEN' : approval?.status === 'RETURNED' ? 'RED' : 'YELLOW'}`}>
            {approval?.status === 'APPROVED' ? tt("Тасдиқланган") : approval?.status === 'RETURNED' ? tt("Қайтарилган") : tt("Тасдиқланмаган")}
          </span>
          {closed && <span className="pill navy">{tt("Ой ёпилган")}</span>}
        </span>
      </form>

      {approval?.status === 'RETURNED' && approval.comment && <div className="err">{tt("Раҳбар изоҳи: {0}", approval.comment)}</div>}
      {negatives.length > 0 && (
        <div className="err">{tt("Манфий қолдиқ (ҳужжат кечикиши мумкин): {0}", negatives.map((b) => tt("{0} / {1}: {2} кг", grades.find((g) => g.id === b.gradeId)?.name, owners.find((o) => o.id === b.ownerId)?.name, fmt(b.massKg))).join('; '))}</div>
      )}

      {can.enterOps(s.role) && !closed && approval?.status !== 'APPROVED' && (
        <div className="mb">
          {/* Lug'at faqat shu mijoz formasiga yuboriladi */}
          <I18nProvider lang={tt.lang} dict={tt.lang === 'ru' ? RU : null}>
          <OpForm
            airportId={airportId}
            defaultAt={`${day}T${day === today() ? nowTas : '08:00'}`}
            grades={grades.map((g) => ({ id: g.id, name: g.name }))}
            owners={owners.map((o) => ({ id: o.id, name: o.name }))}
            airlines={airlines.map((a) => ({ id: a.id, name: a.name }))}
            airports={airports.map((a) => ({ id: a.id, name: tt(a.nameUz) }))}
            tanks={tanks.map((t) => ({ id: t.id, name: t.code, gradeId: t.gradeId }))}
            wagons={wagons.map((w) => ({ id: w.id, name: tt("{0} · {1} кг", w.number, fmt(w.enaklWeightKg)), gradeId: w.batch.contract.gradeId }))}
            balances={balMap}
            supplyDays={supply[0]?.supply.days ?? null}
          />
          </I18nProvider>
        </div>
      )}

      {can.enterOps(s.role) && (
        <details className="card mb no-print" open={!!sp.e && sp.e.includes(tt("Импорт"))}>
          <summary><b>{tt("Excel'дан импорт (кўп операция)")}</b> <span className="muted small">{tt("— ёқилғи қуйиш журнали ёки бир неча кун маълумоти")}</span></summary>
          <form action={importOperations} className="row-flex" style={{ marginTop: 10 }}>
            <input type="hidden" name="airportId" value={airportId} />
            <input type="hidden" name="_back" value={`/operations?ap=${airportId}&day=${day}`} />
            <a className="btn" href={`/api/operations/template?ap=${airportId}`}>{tt("⬇ Шаблон")}</a>
            <input type="file" name="file" accept=".xlsx" required />
            <button className="btn primary">{tt("Юклаш")}</button>
          </form>
          <p className="muted small">{tt("Битта хато бўлса ҳам ҳеч нарса ёзилмайди — хато қаторлар рақами билан кўрсатилади. Операциялар «Тасдиқланмаган» бўлиб тушади, раҳбар одатдагидек тасдиқлайди. Тасдиқланган кун, ёпилган ой ва аввал киритилган ҳужжат рақами рад этилади. Слив — фақат формадан.")}</p>
        </details>
      )}

      <div className="card">
        <div className="row-flex" style={{ justifyContent: 'space-between' }}>
          <h2>{tt("Операциялар ({0})", ops.length)}</h2>
          <span className="muted">{tt("Кирим:")}{' '}<b>{tt("{0} кг", fmt(inKg))}</b>{' '}{tt("· Чиқим:")}{' '}<b>{tt("{0} кг", fmt(outKg))}</b></span>
        </div>
        <div className="scroll">
          <table className="t">
            <thead><tr><th>{tt("Вақт")}</th><th>{tt("Тури")}</th><th>{tt("Марка")}</th><th>{tt("Мулк эгаси")}</th><th>{tt("Контрагент")}</th><th>{tt("Ҳужжат")}</th><th className="n">{tt("Ҳажм, л")}</th><th className="n">{tt("Зичлик")}</th><th className="n">{tt("Масса, кг")}</th><th>{tt("Ҳолат")}</th><th /></tr></thead>
            <tbody>
              {ops.length === 0 && <tr><td colSpan={11} className="muted">{tt("Бу кун учун операция йўқ")}</td></tr>}
              {ops.map((o) => {
                const sign = OP_SIGN[o.type as OpType];
                const [stLabel0, stCls] = STATUS[o.status];
                const stLabel = tt(stLabel0);
                return (
                  <tr key={o.id} style={o.status === 'CANCELLED' ? { textDecoration: 'line-through', opacity: 0.55 } : undefined}>
                    <td>{new Date(o.at.getTime() + 5 * 3600_000).toISOString().slice(11, 16)}</td>
                    <td>{tt(OP_LABEL[o.type as OpType])}</td>
                    <td>{tt(o.grade.name)}</td>
                    <td>{tt(o.owner.name)}</td>
                    <td>{tt(o.airline?.name) ?? tt(o.counterAirport?.nameUz) ?? tt(o.counterOwner?.name) ?? (o.wagon ? tt("Вагон {0}", o.wagon.number) : '')}{o.aircraft ? <span className="muted"> · {o.aircraft}</span> : null}</td>
                    <td className="muted">{o.docNo}</td>
                    <td className="n">{o.volumeL ? fmt(o.volumeL) : '—'}</td>
                    <td className="n">{o.densityKgM3 ? Number(o.densityKgM3).toFixed(1) : '—'}</td>
                    <td className="n" style={{ color: sign > 0 ? 'var(--green)' : undefined }}>{sign > 0 ? '+' : '−'}{fmt(o.massKg)}</td>
                    <td><span className={`pill ${stCls}`}>{stLabel}</span>{o.correctsId ? <div className="small muted" style={{ textDecoration: 'none' }}>{tt("тузатиш (#{0} ўрнига)", o.correctsId)}</div> : null}{o.corrections.length > 0 ? <div><a className="pill YELLOW" href={`/corrections?st=PENDING`}>{tt("Тузатиш сўралган")}</a></div> : null}</td>
                    <td>
                      {can.enterOps(s.role) && !closed && o.status === 'APPROVED' && o.corrections.length === 0 && (
                        <a className="btn" href={`/corrections?op=${o.id}`}>{tt("Тузатиш")}</a>
                      )}
                      {can.enterOps(s.role) && !closed && ['DRAFT', 'SUBMITTED', 'RETURNED'].includes(o.status) && (
                        <form action={submitDraft} className="row-flex">
                          <input type="hidden" name="id" value={o.id} />
                          {o.status === 'DRAFT' && <button className="btn" name="do" value="submit">{tt("Юбориш")}</button>}
                          <button className="btn danger" name="do" value="delete">{tt("Ўчириш")}</button>
                        </form>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {can.approveDay(s.role) && !closed && ops.some((o) => counted(o.status) || o.status === 'RETURNED') && (
        <form action={decideDay} className="card row-flex" style={{ marginTop: 14 }}>
          <input type="hidden" name="airportId" value={airportId} />
          <input type="hidden" name="day" value={day} />
          <b>{tt("Кунни тасдиқлаш ({0})", day)}</b>
          <input name="comment" placeholder={approval?.status === 'APPROVED' ? tt("Тасдиқланган кунни қайтариш сабаби (мажбурий)") : tt("Изоҳ (қайтаришда мажбурий эмас)")} style={{ flex: 1, minWidth: 220 }} />
          <button className="btn danger" name="decision" value="return">{tt("Қайтариш")}</button>
          <button className="btn primary" name="decision" value="approve">{tt("Тасдиқлаш")}</button>
        </form>
      )}
    </>
  );
}
