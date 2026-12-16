import { requireSession } from '@/lib/auth';
import { migrationStatus } from '@/lib/migration';
import Flash from '../flash';
import { uploadMigration } from './actions';
import { getTT } from '@/lib/i18n/server';

export const dynamic = 'force-dynamic';
const tn = (kg: number) => (kg / 1000).toLocaleString('ru-RU', { maximumFractionDigits: 1 });
const dmy = (d: string | null) => (d ? d.split('-').reverse().join('.') : '—');

export default async function MigrationPage({ searchParams }: { searchParams: Promise<{ ok?: string; e?: string }> }) {
  const tt = await getTT();
  await requireSession(['ADMIN']);
  const sp = await searchParams;
  const rows = await migrationStatus();

  return (
    <>
      <h1>{tt("Маълумот кўчириш (ишга тушириш)")}</h1>
      <Flash sp={sp} />
      <div className="grid two">
        <div className="card">
          <h2>{tt("1. Шаблон")}</h2>
          <p className="small">{tt("Шаблонда 4 варақ бор:")}{' '}<b>{tt("Қолдиқлар")}</b>{' '}{tt("(ишга тушириш куни бошидаги қолдиқ, аэропорт × марка × мулк эгаси),")}{' '}<b>{tt("Сарф")}</b>{' '}{tt("(ишга туширишдан олдинги кунлик заправка — камида 30 кун),")}{' '}<b>{tt("Йўриқнома")}</b>{' '}{tt("ва")}{' '}<b>{tt("Кодлар")}</b>.</p>
          <a className="btn" href="/api/migration/template">{tt("⬇ Шаблонни юклаб олиш")}</a>
        </div>
        <div className="card">
          <h2>{tt("2. Импорт")}</h2>
          <form action={uploadMigration} className="row-flex">
            <input type="file" name="file" accept=".xlsx" required />
            <button className="btn primary">{tt("Импорт")}</button>
          </form>
          <p className="small muted">{tt("Битта қаторда хато бўлса, ҳеч нарса ёзилмайди. Операция киритилган аэропортнинг қолдиғини ўзгартириб бўлмайди. Сарф тарихи қолдиққа таъсир қилмайди — у фақат таъминланганлик (охирги 30 кун ўртача сарфи) учун.")}</p>
        </div>
      </div>
      <div className="card" style={{ marginTop: 12 }}>
        <h2>{tt("Ҳолат")}</h2>
        <table className="t">
          <thead><tr><th>{tt("Объект")}</th><th>{tt("Ишга тушириш")}</th><th className="n">{tt("Қолдиқ қаторлари")}</th><th className="n">{tt("Қолдиқ, тн")}</th><th>{tt("Сарф тарихи")}</th><th className="n">{tt("Тарих, тн")}</th><th className="n">{tt("Операциялар")}</th><th>{tt("Ҳолат")}</th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}>
                <td>{tt(r.name)} <span className="muted small">{r.code}</span></td>
                <td>{dmy(r.goLive)}</td>
                <td className="n">{r.openRows || '—'}</td>
                <td className="n">{r.openRows ? tn(r.openKg) : '—'}</td>
                <td>{r.histFrom ? `${dmy(r.histFrom)} – ${dmy(r.histTo)}` : '—'}</td>
                <td className="n">{r.histKg ? tn(r.histKg) : '—'}</td>
                <td className="n">{r.ops.toLocaleString('ru-RU')}</td>
                <td>{!r.goLive ? <span className="pill muted">{tt("қолдиқ йўқ")}</span> : r.ops ? <span className="pill GREEN">{tt("ишламоқда")}</span> : <span className="pill YELLOW">{tt("тайёр")}</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="small muted">{tt("Шартномалар — «Шартномалар» бўлимида, йўлдаги вагонлар — «Вагонлар» бўлимидаги E-nakl Excel импорти орқали киритилади.")}</p>
      </div>
    </>
  );
}
