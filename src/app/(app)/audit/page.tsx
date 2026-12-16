import { requireSession } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { getTT } from '@/lib/i18n/server';

export const dynamic = 'force-dynamic';

const short = (v: unknown) => {
  if (v === null || v === undefined) return '';
  const s = JSON.stringify(v);
  return s.length > 160 ? s.slice(0, 160) + '…' : s;
};

export default async function AuditPage({ searchParams }: { searchParams: Promise<{ entity?: string; user?: string; page?: string }> }) {
  const tt = await getTT();
  await requireSession(['ADMIN']);
  const sp = await searchParams;
  const page = Math.max(1, Number(sp.page) || 1);
  const where = { ...(sp.entity ? { entity: sp.entity } : {}), ...(sp.user ? { userId: Number(sp.user) } : {}) };
  const [rows, total, entities, users] = await Promise.all([
    prisma.auditLog.findMany({ where, include: { user: { select: { login: true } } }, orderBy: { at: 'desc' }, take: 50, skip: (page - 1) * 50 }),
    prisma.auditLog.count({ where }),
    prisma.auditLog.findMany({ distinct: ['entity'], select: { entity: true } }),
    prisma.user.findMany({ select: { id: true, login: true }, orderBy: { login: 'asc' } }),
  ]);
  const qs = (p: number) => new URLSearchParams({ ...(sp.entity ? { entity: sp.entity } : {}), ...(sp.user ? { user: sp.user } : {}), page: String(p) }).toString();

  return (
    <>
      <h1>{tt("Аудит журнали")}</h1>
      <form className="filters">
        <label className="f">{tt("Объект")}<select name="entity" defaultValue={sp.entity ?? ''}><option value="">{tt("барчаси")}</option>{entities.map((e) => <option key={e.entity}>{e.entity}</option>)}</select></label>
        <label className="f">{tt("Фойдаланувчи")}<select name="user" defaultValue={sp.user ?? ''}><option value="">{tt("барчаси")}</option>{users.map((u) => <option key={u.id} value={u.id}>{u.login}</option>)}</select></label>
        <button className="btn">{tt("Кўрсатиш")}</button>
        <span className="muted" style={{ marginLeft: 'auto' }}>{tt("Жами: {0}", total)}</span>
      </form>
      <div className="card scroll">
        <table className="t">
          <thead><tr><th>{tt("Вақт")}</th><th>{tt("Ким")}</th><th>{tt("Объект")}</th><th>ID</th><th>{tt("Амал")}</th><th>{tt("Олдин")}</th><th>{tt("Кейин")}</th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}>
                <td>{new Date(r.at.getTime() + 5 * 3600_000).toISOString().slice(0, 16).replace('T', ' ')}</td>
                <td>{r.user?.login ?? '—'}</td><td>{r.entity}</td><td>{r.entityId}</td><td><b>{r.action}</b></td>
                <td className="small muted" style={{ whiteSpace: 'normal', maxWidth: 320 }}>{short(r.before)}</td>
                <td className="small" style={{ whiteSpace: 'normal', maxWidth: 380 }}>{short(r.after)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="row-flex" style={{ marginTop: 10 }}>
        {page > 1 && <a className="btn" href={`/audit?${qs(page - 1)}`}>{tt("← Олдинги")}</a>}
        {page * 50 < total && <a className="btn" href={`/audit?${qs(page + 1)}`}>{tt("Кейинги →")}</a>}
      </div>
    </>
  );
}
