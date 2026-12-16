import { requireSession, isScoped } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { can } from '@/lib/roles';
import { iso } from '@/lib/queries';
import { OP_LABEL, type OpType } from '@/lib/domain/balance';
import { MASS_ONLY_TYPES, EDITABLE, type Proposed } from '@/lib/domain/correction';
import Flash from '../flash';
import { requestCorrection, decideCorrection } from './actions';
import { getTT } from '@/lib/i18n/server';

export const dynamic = 'force-dynamic';

const STATUS: Record<string, [string, string]> = { PENDING: ['Кутилмоқда', 'YELLOW'], APPROVED: ['Тасдиқланган', 'GREEN'], REJECTED: ['Рад этилган', 'RED'] };
const FIELD: Record<string, string> = {
  volumeL: 'Ҳажм, л', densityKgM3: 'Зичлик', temperatureC: 'Ҳарорат', massKg: 'Масса, кг', ownerId: 'Мулк эгаси', airlineId: 'Авиакомпания', docNo: 'Ҳужжат', aircraft: 'Борт',
};
const fmt = (n: number) => n.toLocaleString('ru-RU');

export default async function CorrectionsPage({ searchParams }: { searchParams: Promise<{ op?: string; st?: string; ok?: string; e?: string }> }) {
  const tt = await getTT();
  const s = await requireSession(['ADMIN', 'OPERATOR', 'AIRPORT_HEAD', 'ACCOUNTANT', 'MANAGEMENT']);
  const sp = await searchParams;
  const scope = isScoped(s) ? s.airportId! : null;
  const st = ['PENDING', 'APPROVED', 'REJECTED', 'ALL'].includes(sp.st ?? '') ? sp.st! : 'PENDING';
  const [reqs, owners, airlines, users, target] = await Promise.all([
    prisma.correctionRequest.findMany({
      where: { ...(scope ? { airportId: scope } : {}), ...(st === 'ALL' ? {} : { status: st as 'PENDING' }) },
      include: { operation: { include: { airport: true, grade: true, owner: true, airline: true } } },
      orderBy: { requestedAt: 'desc' }, take: 200,
    }),
    prisma.owner.findMany({ orderBy: { id: 'asc' } }),
    prisma.airline.findMany({ where: { active: true }, orderBy: { name: 'asc' } }),
    prisma.user.findMany({ select: { id: true, fullName: true } }),
    sp.op && can.enterOps(s.role) ? prisma.operation.findFirst({ where: { id: Number(sp.op) || 0, ...(scope ? { airportId: scope } : {}) }, include: { airport: true, grade: true, owner: true, airline: true } }) : null,
  ]);
  const uname = (id: number | null) => users.find((u) => u.id === id)?.fullName ?? '—';
  const show = (k: string, v: unknown) => {
    if (v === null || v === undefined || v === '') return '—';
    if (k === 'ownerId') return tt(owners.find((o) => o.id === v)?.name) ?? String(v);
    if (k === 'airlineId') return tt(airlines.find((a) => a.id === v)?.name) ?? String(v);
    if (typeof v === 'number' && (k === 'volumeL' || k === 'massKg')) return fmt(v);
    return String(v);
  };
  const back = `/corrections?st=${st}`;

  return (
    <>
      <h1>{tt("Тасдиқланган кунни тузатиш")}</h1>
      <Flash sp={sp} />
      <p className="muted small">{tt("Тасдиқланган операция ўчирилмайди: оператор сабаб билан сўров юборади, аэропорт раҳбари тасдиқлайди. Асл ёзув «сторно» бўлиб тарихда қолади, тўғри қиймат янги операция сифатида ёзилади. Тушиб қолган операция учун раҳбар кунни сабаб билан қайтаради.")}</p>

      {target && (
        target.status !== 'APPROVED'
          ? <div className="err">{tt("Фақат тасдиқланган операция тузатиш сўрови орқали ўзгаради. Тасдиқланмаганини операциялар саҳифасида ўчириб, қайта киритинг")}</div>
          : (
            <form action={requestCorrection} className="card mb">
              <input type="hidden" name="_back" value={`/corrections?op=${target.id}`} />
              <input type="hidden" name="operationId" value={target.id} />
              <h2>{tt("Тузатиш сўрови: операция #{0}", target.id)}</h2>
              <p>
                <b>{tt(OP_LABEL[target.type as OpType])}</b> · {iso(target.day)} · {tt(target.airport.nameUz)} · {tt(target.grade.name)} · {tt(target.owner.name)}
                {target.airline ? <> · {tt(target.airline.name)}</> : null} · <b>{tt("{0} кг", fmt(target.massKg))}</b>
                {target.volumeL ? <span className="muted"> ({fmt(target.volumeL)} {tt("л")} × {Number(target.densityKgM3).toFixed(1)})</span> : null}
                {target.docNo ? <span className="muted"> · {target.docNo}</span> : null}
              </p>
              <div className="form">
                <label className="f">{tt("Нима қилиш керак")}
                  <select name="kind" defaultValue="REPLACE">
                    <option value="REPLACE">{tt("Қийматни тузатиш (сторно + тўғри ёзув)")}</option>
                    <option value="CANCEL">{tt("Фақат сторно (операция бўлмаган)")}</option>
                  </select>
                </label>
                {!MASS_ONLY_TYPES.includes(target.type) || target.volumeL ? (
                  <>
                    <label className="f">{tt("Ҳажм, л")}<input name="volumeL" defaultValue={target.volumeL ?? ''} inputMode="numeric" /></label>
                    <label className="f">{tt("Зичлик, кг/м³")}<input name="density" defaultValue={target.densityKgM3 ? Number(target.densityKgM3).toFixed(1) : ''} inputMode="decimal" /></label>
                    <label className="f">{tt("Ҳарорат, °C")}<input name="temperature" defaultValue={target.temperatureC !== null ? Number(target.temperatureC).toFixed(1) : ''} inputMode="decimal" /></label>
                  </>
                ) : (
                  <label className="f">{tt("Масса, кг")}<input name="massKg" defaultValue={target.massKg} inputMode="numeric" /></label>
                )}
                <label className="f">{tt("Мулк эгаси")}<select name="ownerId" defaultValue={target.ownerId}>{owners.map((o) => <option key={o.id} value={o.id}>{tt(o.name)}</option>)}</select></label>
                {target.type === 'REFUEL' && (
                  <>
                    <label className="f">{tt("Авиакомпания")}<select name="airlineId" defaultValue={target.airlineId ?? ''}>{airlines.map((a) => <option key={a.id} value={a.id}>{tt(a.name)}</option>)}</select></label>
                    <label className="f">{tt("Борт")}<input name="aircraft" defaultValue={target.aircraft ?? ''} /></label>
                  </>
                )}
                <label className="f">{tt("Ҳужжат рақами")}<input name="docNo" defaultValue={target.docNo ?? ''} /></label>
              </div>
              <label className="f" style={{ marginTop: 10 }}>{tt("Сабаб (мажбурий)")}
                <textarea name="reason" required minLength={10} rows={2} placeholder={tt("Масалан: ордерда ҳажм 12 050 л, хато 12 500 киритилган")} />
              </label>
              <div className="row-flex" style={{ marginTop: 10 }}>
                <a className="btn" href={`/operations?ap=${target.airportId}&day=${iso(target.day)}`}>{tt("Бекор қилиш")}</a>
                <button className="btn primary">{tt("Сўров юбориш")}</button>
              </div>
            </form>
          )
      )}

      <form className="filters">
        <label className="f">{tt("Ҳолат")}
          <select name="st" defaultValue={st}>
            <option value="PENDING">{tt("Кутилмоқда")}</option><option value="APPROVED">{tt("Тасдиқланган")}</option>
            <option value="REJECTED">{tt("Рад этилган")}</option><option value="ALL">{tt("Барчаси")}</option>
          </select>
        </label>
        <button className="btn">{tt("Кўрсатиш")}</button>
      </form>

      <div className="card scroll">
        <table className="t">
          <thead><tr><th>#</th><th>{tt("Операция")}</th><th>{tt("Ўзгариш")}</th><th>{tt("Сабаб")}</th><th>{tt("Сўраган")}</th><th>{tt("Ҳолат")}</th><th /></tr></thead>
          <tbody>
            {reqs.length === 0 && <tr><td colSpan={7} className="muted">{tt("Сўров йўқ")}</td></tr>}
            {reqs.map((r) => {
              const o = r.operation;
              const p = (r.proposed ?? {}) as Proposed;
              const cur: Record<string, unknown> = { volumeL: o.volumeL, densityKgM3: o.densityKgM3 === null ? null : Number(o.densityKgM3), temperatureC: o.temperatureC === null ? null : Number(o.temperatureC), massKg: o.massKg, ownerId: o.ownerId, airlineId: o.airlineId, docNo: o.docNo, aircraft: o.aircraft };
              const diffs = r.kind === 'REPLACE' ? EDITABLE.filter((k) => k in p && (p[k as keyof Proposed] ?? null) !== (cur[k] ?? null) && !(k === 'massKg' && p.volumeL != null && p.densityKgM3 != null)) : [];
              const [stl, stc] = STATUS[r.status];
              return (
                <tr key={r.id}>
                  <td>{r.id}</td>
                  <td>
                    <a href={`/operations?ap=${o.airportId}&day=${iso(o.day)}`}>{iso(o.day)}</a> · {tt(o.airport.nameUz)}<br />
                    <span className="small">{tt(OP_LABEL[o.type as OpType])} · {tt(o.grade.name)} · {tt("{0} кг", fmt(o.massKg))}{o.docNo ? ` · ${o.docNo}` : ''}</span>
                  </td>
                  <td className="small">
                    {r.kind === 'CANCEL' ? <b>{tt("Сторно")}</b> : diffs.map((k) => <div key={k}>{tt(FIELD[k])}: {show(k, cur[k])} → <b>{show(k, p[k as keyof Proposed])}</b></div>)}
                  </td>
                  <td className="small" style={{ minWidth: 220, maxWidth: 320, whiteSpace: 'normal' }}>{r.reason}{r.decisionComment ? <div className="muted">{tt("Қарор изоҳи: {0}", r.decisionComment)}</div> : null}</td>
                  <td className="small">{uname(r.requestedById)}<br /><span className="muted">{iso(r.requestedAt)}</span></td>
                  <td><span className={`pill ${stc}`}>{tt(stl)}</span>{r.decidedById ? <div className="small muted">{uname(r.decidedById)}</div> : null}</td>
                  <td>
                    {r.status === 'PENDING' && can.approveDay(s.role) && r.requestedById !== s.uid && (
                      <form action={decideCorrection} className="row-flex">
                        <input type="hidden" name="_back" value={back} />
                        <input type="hidden" name="id" value={r.id} />
                        <input name="comment" placeholder={tt("Изоҳ (рад этишда мажбурий)")} style={{ width: 180 }} />
                        <button className="btn danger" name="decision" value="reject">{tt("Рад этиш")}</button>
                        <button className="btn primary" name="decision" value="approve">{tt("Тасдиқлаш")}</button>
                      </form>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
}
