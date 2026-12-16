import { requireSession, isScoped } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { D, today, addDays } from '@/lib/queries';
import Flash from '../../flash';
import { closeMonth, reopenMonth } from './actions';
import { getTT } from '@/lib/i18n/server';

export const dynamic = 'force-dynamic';

export default async function ClosePage({ searchParams }: { searchParams: Promise<{ ok?: string; e?: string }> }) {
  const tt = await getTT();
  const s = await requireSession(['ACCOUNTANT', 'ADMIN']);
  const sp = await searchParams;
  const scope = isScoped(s) ? s.airportId : null;
  const airports = await prisma.airport.findMany({ where: { active: true, ...(scope ? { id: scope } : {}) }, orderBy: { id: 'asc' } });
  // Oxirgi 3 tugagan oy
  const months: string[] = [];
  for (let d = addDays(today().slice(0, 7) + '-01', -1); months.length < 3; d = addDays(d.slice(0, 7) + '-01', -1)) months.push(d.slice(0, 7));
  const [closes, lastRows, pending] = await Promise.all([
    prisma.monthClose.findMany({ where: { month: { in: months }, ...(scope ? { airportId: scope } : {}) } }),
    prisma.monthClose.groupBy({ by: ['airportId'], where: { reopenReason: null, ...(scope ? { airportId: scope } : {}) }, _max: { month: true } }),
    prisma.dayApproval.groupBy({
      by: ['airportId'],
      where: { status: { not: 'APPROVED' }, day: { gte: D(months[months.length - 1] + '-01'), lt: D(today().slice(0, 7) + '-01') }, ...(scope ? { airportId: scope } : {}) },
      _count: true,
    }),
  ]);

  return (
    <>
      <h1>{tt("Ойни ёпиш")}</h1>
      <Flash sp={sp} />
      <div className="card scroll">
        <table className="t">
          <thead><tr><th>{tt("Объект")}</th>{months.map((m) => <th key={m}>{m} <a href={`/api/export/1c?m=${m}`} style={{ color: '#cfe6ea', fontWeight: 400 }} title={tt("1С учун экспорт")}>{tt("⬇ 1С")}</a></th>)}<th className="n">{tt("Тасдиқланмаган кунлар")}</th></tr></thead>
          <tbody>
            {airports.map((a) => (
              <tr key={a.id}>
                <td>{tt(a.nameUz)}</td>
                {months.map((m) => {
                  const c = closes.find((x) => x.airportId === a.id && x.month === m);
                  // Davr: oxirgi yopilgan oygacha hammasi yopiq; qayta ochish faqat oxirgisini
                  const last = lastRows.find((x) => x.airportId === a.id)?._max.month ?? null;
                  const closed = !!last && m <= last;
                  return (
                    <td key={m}>
                      {closed ? (
                        s.role === 'ADMIN' && m === last ? (
                          <form action={reopenMonth} className="row-flex" style={{ flexWrap: 'nowrap' }}>
                            <span className="pill navy">{tt("ёпилган")}</span>
                            <input type="hidden" name="airportId" value={a.id} /><input type="hidden" name="month" value={m} />
                            <input name="reason" placeholder={tt("очиш асоси")} style={{ padding: '3px 6px', width: 120 }} required />
                            <button className="btn" style={{ padding: '3px 8px' }}>{tt("Очиш")}</button>
                          </form>
                        ) : <span className="pill navy">{tt("ёпилган")}</span>
                      ) : (
                        <form action={closeMonth} className="row-flex" style={{ flexWrap: 'nowrap' }}>
                          {c?.reopenReason && <span className="pill YELLOW" title={c.reopenReason}>{tt("қайта очилган")}</span>}
                          <input type="hidden" name="airportId" value={a.id} /><input type="hidden" name="month" value={m} />
                          <button className="btn" style={{ padding: '3px 8px' }}>{tt("Ёпиш")}</button>
                        </form>
                      )}
                    </td>
                  );
                })}
                <td className="n">{pending.find((p) => p.airportId === a.id)?._count ?? 0}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="muted small">{tt("Ой фақат тугагач ва барча кунлар аэропорт раҳбари томонидан тасдиқлангач ёпилади. Ёпилган ойда операция киритиш, тасдиқлаш ва ўчириш мумкин эмас. Ойлар кетма-кет ёпилади: ой ёпилганда ундан олдинги барча кунлар ҳам қулфланади. Қайта очиш — фақат админ, фақат охирги ёпилган ойни, асос аудитда сақланади.")}</p>
    </>
  );
}
