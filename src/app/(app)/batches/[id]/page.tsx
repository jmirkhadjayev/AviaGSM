import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireSession } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { can } from '@/lib/roles';
import { iso } from '@/lib/queries';
import { evaluateBatches } from '@/lib/batches';
import { DOC_LABEL, requiredDocs, lockDocs, type DocKind } from '@/lib/docs';
import Flash from '../../flash';
import { uploadDoc, deleteDoc } from './actions';
import { getTT } from '@/lib/i18n/server';

export const dynamic = 'force-dynamic';
const WST: Record<string, [string, string]> = { PLANNED: ['Режа', 'muted'], IN_TRANSIT: ['Йўлда', 'teal'], ARRIVED: ['Келди', 'navy'], UNLOADING: ['Сливга', 'navy'], ACCEPTED: ['Қабул', 'GREEN'], PARTIAL: ['Қисман', 'YELLOW'], REJECTED: ['Рад', 'RED'], REDIRECTED: ['Йўналтирилди', 'YELLOW'] };
const kb = (n: number) => (n > 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} МБ` : `${Math.ceil(n / 1024)} КБ`);

export default async function BatchPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; e?: string }> }) {
  const tt = await getTT();
  const s = await requireSession(['ADMIN', 'LOGISTICS', 'MANAGEMENT', 'COMMERCE']);
  const id = Number((await params).id);
  const sp = await searchParams;
  const batch = await prisma.batch.findUnique({
    where: { id },
    include: {
      airport: true, contract: { include: { supplier: true, grade: true } },
      wagons: { orderBy: { shippedAt: 'asc' } },
      documents: { select: { id: true, kind: true, number: true, fileName: true, size: true, createdAt: true, wagonId: true, uploadedBy: { select: { login: true } } }, orderBy: { createdAt: 'desc' } },
    },
  });
  if (!batch) notFound();
  const [ev] = await evaluateBatches({ id });
  const kind = batch.contract.supplier.kind;
  const have = new Set(batch.documents.map((d) => d.kind));
  const edit = can.editWagons(s.role);
  const back = `/batches/${id}`;
  const shipped = batch.wagons.filter((w) => w.status !== 'REJECTED');
  const accepted = shipped.filter((w) => w.factWeightKg !== null);

  return (
    <>
      <div className="row-flex" style={{ justifyContent: 'space-between' }}>
        <h1>{tt("Партия {0}", batch.code)}</h1>
        <div className="row-flex"><Link className="btn" href="/contracts">{tt("← Шартномалар")}</Link><Link className="btn primary" href={`/cost?id=${id}`}>{tt("Таннарх")}</Link></div>
      </div>
      <p className="muted" style={{ marginTop: -8 }}>{tt("{0} · {1} → {2} · шартнома {3}", batch.contract.supplier.name, batch.contract.grade.name, tt(batch.airport.nameUz), batch.contract.number)}</p>
      <Flash sp={sp} />

      <div className="grid kpis">
        <div className="card kpi"><div className="label">{tt("Вагонлар")}</div><div className="value">{shipped.length}</div></div>
        <div className="card kpi"><div className="label">{tt("E-nakl вазни, тн")}</div><div className="value">{(shipped.reduce((a, w) => a + w.enaklWeightKg, 0) / 1000).toFixed(1)}</div></div>
        <div className="card kpi"><div className="label">{tt("Қабул қилинган, тн")}</div><div className="value">{(accepted.reduce((a, w) => a + w.factWeightKg!, 0) / 1000).toFixed(1)}</div></div>
        <div className="card kpi"><div className="label">{tt("Таннарх, $/тн")}</div><div className="value">{ev.current ? ev.current.totalUsd.toFixed(2) : '—'} {ev.locked && <span className="pill GREEN" style={{ fontSize: 11 }}>{tt("қулф")}</span>}</div></div>
      </div>

      <div className="grid two">
        <div className="card scroll">
          <h2>{tt("Ҳужжатлар")}</h2>
          <div className="row-flex mb">
            {requiredDocs(kind).map((k) => <span key={k} className={`pill ${have.has(k) ? 'GREEN' : 'muted'}`}>{have.has(k) ? '✓' : '○'} {tt(DOC_LABEL[k])}</span>)}
            {kind === 'IMPORT_USD' && <span className={`pill ${have.has('ST1') ? 'GREEN' : 'YELLOW'}`}>{have.has('ST1') ? tt("✓ СТ-1") : tt("СТ-1 йўқ → қўшимча бож")}</span>}
          </div>
          <p className="small muted">{tt("Таннархни қулфлаш учун керак: {0}.", lockDocs(kind).map((k) => tt(DOC_LABEL[k])).join(', '))}</p>
          <table className="t">
            <thead><tr><th>{tt("Тури")}</th><th>{tt("Рақами")}</th><th>{tt("Файл")}</th><th>{tt("Юклади")}</th><th /></tr></thead>
            <tbody>
              {batch.documents.length === 0 && <tr><td colSpan={5} className="muted">{tt("Ҳужжат йўқ")}</td></tr>}
              {batch.documents.map((d) => (
                <tr key={d.id}>
                  <td>{tt(DOC_LABEL[d.kind as DocKind])}{d.wagonId ? <div className="small muted">{tt("вагон {0}", batch.wagons.find((w) => w.id === d.wagonId)?.number)}</div> : null}</td><td>{d.number}</td>
                  <td><a href={`/api/docs/${d.id}`}>{d.fileName}</a> <span className="small muted">{kb(d.size)}</span></td>
                  <td className="muted small" title={iso(d.createdAt)}>{d.uploadedBy.login}</td>
                  <td>{edit && !ev.locked && (
                    <form action={deleteDoc}><input type="hidden" name="_back" value={back} /><input type="hidden" name="batchId" value={id} /><input type="hidden" name="id" value={d.id} /><button className="btn danger" style={{ padding: '2px 8px' }}>×</button></form>
                  )}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {edit && (
            <form action={uploadDoc} className="form" style={{ marginTop: 12, gridTemplateColumns: 'repeat(3, minmax(0, 1fr))' }}>
              <input type="hidden" name="_back" value={back} /><input type="hidden" name="batchId" value={id} />
              <label className="f">{tt("Тури")}<select name="kind">{Object.entries(DOC_LABEL).map(([k, l]) => <option key={k} value={k}>{tt(l)}</option>)}</select></label>
              <label className="f">{tt("Рақами")}<input name="number" /></label>
              <label className="f">{tt("Вагон (ихтиёрий)")}<select name="wagonId" defaultValue=""><option value="">{tt("бутун партия")}</option>{batch.wagons.map((w) => <option key={w.id} value={w.id}>{w.number}</option>)}</select></label>
              <label className="f wide">{tt("Файл (PDF, JPG, PNG, XLSX, DOCX; ≤ 10 МБ)")}<input type="file" name="file" required accept=".pdf,.jpg,.jpeg,.png,.xlsx,.docx" /></label>
              <label className="f">&nbsp;<button className="btn primary">{tt("Юклаш")}</button></label>
            </form>
          )}
        </div>
        <div className="card scroll">
          <h2>{tt("Вагонлар")}</h2>
          <table className="t">
            <thead><tr><th>{tt("Вагон")}</th><th className="n">{tt("E-nakl, кг")}</th><th className="n">{tt("Факт, кг")}</th><th>{tt("Жўнатилди")}</th><th>{tt("Ҳолат")}</th></tr></thead>
            <tbody>
              {batch.wagons.length === 0 && <tr><td colSpan={5} className="muted">{tt("Вагон йўқ")}</td></tr>}
              {batch.wagons.map((w) => (
                <tr key={w.id}>
                  <td>{w.number}{w.hasSt1 ? <span className="small muted">{' '}{tt("· СТ-1")}</span> : null}</td>
                  <td className="n">{w.enaklWeightKg.toLocaleString('ru-RU')}</td>
                  <td className="n">{w.factWeightKg?.toLocaleString('ru-RU') ?? '—'}</td>
                  <td>{iso(w.shippedAt).slice(5).split('-').reverse().join('.')}</td><td><span className={`pill ${WST[w.status][1]}`}>{tt(WST[w.status][0])}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}
