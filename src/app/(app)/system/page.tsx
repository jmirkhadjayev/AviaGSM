import { requireSession } from '@/lib/auth';
import { systemStatus, type Level } from '@/lib/system';
import { getTT } from '@/lib/i18n/server';

export const dynamic = 'force-dynamic';

const PILL: Record<Level, [string, string]> = { OK: ['GREEN', 'Нормал'], WARN: ['YELLOW', 'Диққат'], BAD: ['RED', 'Муаммо'] };
const ICON: Record<Level, string> = { OK: '✓', WARN: '!', BAD: '✕' };

export default async function SystemPage() {
  const tt = await getTT();
  await requireSession(['ADMIN']);
  const st = await systemStatus();
  const tas = (d: Date) => new Date(d.getTime() + 5 * 3600_000).toISOString().slice(0, 16).replace('T', ' ');
  const worst = st.checks.some((c) => c.level === 'BAD') ? 'BAD' : st.checks.some((c) => c.level === 'WARN') ? 'WARN' : 'OK';

  return (
    <>
      <h1>{tt("Тизим ҳолати")}</h1>
      <div className={worst === 'OK' ? 'ok' : 'err'} role="status">
        {worst === 'OK' ? tt("Ҳамма текширувлар нормал") : tt("Эътибор талаб қиладиган текширувлар: {0}", st.checks.filter((c) => c.level !== 'OK').length)}
      </div>

      <div className="card mb">
        <h2>{tt("Текширувлар")}</h2>
        <div className="scroll">
          <table className="t">
            <thead><tr><th>{tt("Ҳолат")}</th><th>{tt("Текширув")}</th><th>{tt("Қиймат")}</th><th>{tt("Изоҳ")}</th></tr></thead>
            <tbody>
              {st.checks.map((c) => (
                <tr key={c.key} data-check={c.key} data-level={c.level}>
                  <td><span className={`pill ${PILL[c.level][0]}`}>{ICON[c.level]} {tt(PILL[c.level][1])}</span></td>
                  <td><b>{tt(c.title)}</b></td>
                  <td style={{ whiteSpace: 'normal' }}>{tt(c.value, ...(c.args ?? []))}</td>
                  <td className="small muted" style={{ whiteSpace: 'normal', maxWidth: 420 }}>{c.hint ? tt(c.hint) : ''}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="cols-2 mb">
        <div className="card">
          <h2>{tt("Илова")}</h2>
          <table className="t"><tbody>
            <tr><td>{tt("Версия")}</td><td><b>{st.app.version}</b></td></tr>
            <tr><td>{tt("Муҳит")}</td><td>{st.app.env}{st.app.training ? ` · ${tt("ўқув муҳити")}` : ''}</td></tr>
            <tr><td>Node.js</td><td>{st.app.node}</td></tr>
            <tr><td>{tt("Ишлаб турибди")}</td><td>{tt("{0} соат", st.app.uptimeH)}</td></tr>
            <tr><td>{tt("Сервер вақти (Тошкент)")}</td><td>{tas(st.app.serverTime)}</td></tr>
            <tr><td>{tt("Фон вазифалари")}</td><td>{st.app.schedulerOn ? tt("ёқилган (ҳар 30 дақиқа)") : tt("ўчирилган")}</td></tr>
          </tbody></table>
        </div>
        <div className="card">
          <h2>{tt("Маълумотлар базаси")}</h2>
          <table className="t"><tbody>
            <tr><td>PostgreSQL</td><td>{st.db.version}</td></tr>
            <tr><td>{tt("Ҳажми")}</td><td>{tt("{0} МБ", st.db.sizeMb)}</td></tr>
            <tr><td>{tt("Операциялар")}</td><td>{st.db.ops.toLocaleString('ru-RU')}</td></tr>
            <tr><td>{tt("Фаол фойдаланувчилар")}</td><td>{st.db.users}</td></tr>
            <tr><td>{tt("Ҳужжатлар")}</td><td>{st.db.docs}</td></tr>
            <tr><td>{tt("Миграциялар")}</td><td className="small" style={{ whiteSpace: 'normal' }}>{st.db.migrations.map((m) => m.migration_name).join(', ') || '—'}</td></tr>
          </tbody></table>
        </div>
      </div>

      <div className="cols-2">
        <div className="card">
          <h2>{tt("Фон вазифалари: охирги ишга тушишлар")}</h2>
          <div className="scroll">
            <table className="t">
              <thead><tr><th>{tt("Вақт")}</th><th className="n">{tt("мс")}</th><th>{tt("Натижа")}</th></tr></thead>
              <tbody>
                {st.jobs.length === 0 && <tr><td colSpan={3} className="muted">{tt("Ҳали ишга тушмаган")}</td></tr>}
                {st.jobs.map((j) => (
                  <tr key={j.id}><td>{tas(j.startedAt)}</td><td className="n">{j.durationMs}</td>
                    <td style={{ whiteSpace: 'normal' }}><span className={`pill ${j.ok ? 'GREEN' : 'RED'}`}>{j.ok ? 'OK' : tt("Хато")}</span> <span className="small muted">{j.message}</span></td></tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
        <div className="card">
          <h2>{tt("Захира нусхалар")}</h2>
          <div className="scroll" style={{ maxHeight: 320 }}>
            <table className="t">
              <thead><tr><th>{tt("Файл")}</th><th>{tt("Вақт")}</th><th className="n">{tt("МБ")}</th></tr></thead>
              <tbody>
                {st.backups.length === 0 && <tr><td colSpan={3} className="muted">{tt("Нусха топилмади")}</td></tr>}
                {st.backups.slice(0, 15).map((b) => <tr key={b.name}><td>{b.name}</td><td>{tas(b.at)}</td><td className="n">{b.sizeMb}</td></tr>)}
              </tbody>
            </table>
          </div>
          <p className="small muted">{tt("Нусхалар ҳар куни 02:00 да олинади. Ойига бир марта синов базасига тиклаб кўринг (docs/DEPLOY.md, 5-бўлим).")}</p>
        </div>
      </div>
    </>
  );
}
