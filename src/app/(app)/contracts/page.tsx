import Link from 'next/link';
import { requireSession } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { can } from '@/lib/roles';
import { today } from '@/lib/queries';
import Flash from '../flash';
import { createContract, updateContract, createBatch } from './actions';
import { getTT } from '@/lib/i18n/server';

export const dynamic = 'force-dynamic';
const tn = (kg: number) => (kg / 1000).toLocaleString('ru-RU', { maximumFractionDigits: 1 });
const PAY: Record<string, [string, string]> = { UNPAID: ['Тўланмаган', 'RED'], PARTIAL: ['Қисман', 'YELLOW'], PAID: ['Тўланган', 'GREEN'] };

export default async function ContractsPage({ searchParams }: { searchParams: Promise<{ ok?: string; e?: string; closed?: string }> }) {
  const tt = await getTT();
  const s = await requireSession(['ADMIN', 'LOGISTICS', 'MANAGEMENT', 'COMMERCE']);
  const sp = await searchParams;
  const edit = can.editWagons(s.role);
  const [contracts, suppliers, grades, owners, airports] = await Promise.all([
    prisma.contract.findMany({
      where: sp.closed ? {} : { closed: false },
      include: { supplier: true, grade: true, owner: true, batches: { include: { airport: true, wagons: { select: { enaklWeightKg: true, factWeightKg: true, status: true } } } } },
      orderBy: { date: 'desc' },
    }),
    prisma.supplier.findMany(), prisma.fuelGrade.findMany(), prisma.owner.findMany(),
    prisma.airport.findMany({ where: { kind: 'AIRPORT' }, orderBy: { id: 'asc' } }),
  ]);

  return (
    <>
      <div className="row-flex" style={{ justifyContent: 'space-between' }}>
        <h1>{tt("Шартномалар")}</h1>
        <Link href={sp.closed ? '/contracts' : '/contracts?closed=1'} className="small">{sp.closed ? tt("Фақат очиқлар") : tt("Ёпилганларни ҳам кўрсатиш")}</Link>
      </div>
      <Flash sp={sp} />
      {contracts.map((c) => {
        // Yuklangan hajm: rad etilmagan vagonlar (qabul qilingan bo'lsa — fakt vazn)
        const wagons = c.batches.flatMap((b) => b.wagons).filter((w) => w.status !== 'REJECTED');
        const loaded = wagons.reduce((a, w) => a + (w.factWeightKg ?? w.enaklWeightKg), 0);
        const left = c.volumeKg - loaded;
        const pct = Math.min(100, (loaded / c.volumeKg) * 100);
        return (
          <div key={c.id} className="card mb">
            <div className="row-flex" style={{ justifyContent: 'space-between' }}>
              <div>
                <b style={{ fontSize: 15 }}>{c.number}</b> <span className="muted">· {c.date.toISOString().slice(0, 10)} · {tt(c.supplier.name)} · {tt(c.grade.name)} · {tt(c.owner.name)}</span>
                <div className="small">{tt("Нарх:")}{' '}<b>{tt("{0} {1}/тн", Number(c.price).toLocaleString('ru-RU'), c.currency === 'USD' ? '$' : tt("сўм"))}</b> {c.priceWithVat ? tt("(ҚҚС билан)") : tt("(ҚҚСсиз)")}</div>
              </div>
              <span className={`pill ${PAY[c.paymentStatus][1]}`}>{tt(PAY[c.paymentStatus][0])}</span>
            </div>
            <div className="row-flex" style={{ margin: '10px 0' }}>
              <div className="bar"><div className="track" style={{ width: 260 }}><div className="fill bg-GREEN" style={{ width: `${pct}%` }} /></div></div>
              <span>{tt("Юкланди")}{' '}<b>{tn(loaded)}</b>{' '}{tt("/ {0} тн · қолди", tn(c.volumeKg))}{' '}<b className={left < 0 ? 'neg' : ''}>{tt("{0} тн", tn(left))}</b>{' '}{tt("· {0} вагон", wagons.length)}</span>
            </div>
            <div className="row-flex small">{tt("Партиялар:")}{' '}{c.batches.length === 0 && <span className="muted">{tt("йўқ")}</span>}
              {c.batches.map((b) => <Link key={b.id} href={`/batches/${b.id}`} className="pill teal" style={{ color: '#fff' }}>{tt("{0} · {1} в.", tt(b.airport.nameUz), b.wagons.length)}</Link>)}
            </div>
            {edit && (
              <div className="row-flex" style={{ marginTop: 10, justifyContent: 'space-between' }}>
                <form action={createBatch} className="row-flex">
                  <input type="hidden" name="contractId" value={c.id} />
                  <select name="airportId" defaultValue="">{[<option key="" value="" disabled>{tt("+ партия: аэропорт")}</option>, ...airports.filter((a) => !c.batches.some((b) => b.airportId === a.id)).map((a) => <option key={a.id} value={a.id}>{tt(a.nameUz)}</option>)]}</select>
                  {c.supplier.kind === 'IMPORT_USD' && <label className="small"><input type="checkbox" name="hasSt1" />{' '}{tt("СТ-1 бор")}</label>}
                  <button className="btn">{tt("Партия қўшиш")}</button>
                </form>
                <form action={updateContract} className="row-flex">
                  <input type="hidden" name="id" value={c.id} />
                  <select name="paymentStatus" defaultValue={c.paymentStatus}>{Object.entries(PAY).map(([k, [l]]) => <option key={k} value={k}>{tt(l)}</option>)}</select>
                  <label className="small"><input type="checkbox" name="closed" defaultChecked={c.closed} />{' '}{tt("ёпилган")}</label>
                  <button className="btn">{tt("Сақлаш")}</button>
                </form>
              </div>
            )}
          </div>
        );
      })}

      {edit && (
        <form action={createContract} className="card">
          <h2>{tt("Янги шартнома")}</h2>
          <div className="form">
            <label className="f">{tt("Рақами")}<input name="number" required placeholder={tt("БНПЗ-25/01")} /></label>
            <label className="f">{tt("Сана")}<input type="date" name="date" defaultValue={today()} required /></label>
            <label className="f">{tt("Етказиб берувчи")}<select name="supplierId">{suppliers.map((x) => <option key={x.id} value={x.id}>{tt(x.name)} ({x.kind === 'LOCAL' ? tt("маҳаллий, сўм") : x.kind === 'IMPORT_USD' ? tt("импорт, $") : tt("импорт, сўм")})</option>)}</select></label>
            <label className="f">{tt("Марка")}<select name="gradeId">{grades.map((g) => <option key={g.id} value={g.id}>{tt(g.name)}</option>)}</select></label>
            <label className="f">{tt("Мулк эгаси")}<select name="ownerId">{owners.map((o) => <option key={o.id} value={o.id}>{tt(o.name)}</option>)}</select></label>
            <label className="f">{tt("Ҳажм, тн")}<input name="volumeT" required inputMode="decimal" /></label>
            <label className="f">{tt("Нарх, 1 тн (валюта етказиб берувчидан)")}<input name="price" required inputMode="decimal" /></label>
            <label className="f row-flex" style={{ flexDirection: 'row', alignItems: 'center', marginTop: 18 }}><input type="checkbox" name="priceWithVat" defaultChecked />{' '}{tt("Нарх ҚҚС билан")}</label>
          </div>
          <button className="btn primary" style={{ marginTop: 12 }}>{tt("Яратиш")}</button>
        </form>
      )}
    </>
  );
}
