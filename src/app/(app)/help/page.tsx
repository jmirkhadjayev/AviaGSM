import { requireSession } from '@/lib/auth';
import { ROLE_LABEL } from '@/lib/roles';
import { HELP, helpFor, helpText } from '@/lib/help';
import { getTT } from '@/lib/i18n/server';

export const dynamic = 'force-dynamic';

export default async function HelpPage() {
  const tt = await getTT();
  const s = await requireSession();
  const mine = new Set(helpFor(s.role).map((x) => x.id));
  // O'z roli bo'limlari ochiq va birinchi; boshqalari — yig'ilgan holda (hamkasblar ishini tushunish uchun)
  const ordered = [...HELP.filter((x) => mine.has(x.id)), ...HELP.filter((x) => !mine.has(x.id))];
  return (
    <>
      <h1>{tt("Ёрдам")}</h1>
      <p className="muted">{tt("Сизнинг ролингиз: {0}. Аввал шу ролга тегишли бўлимлар очиқ кўрсатилган.", tt(ROLE_LABEL[s.role]))}</p>
      {ordered.map((sec) => (
        <details key={sec.id} className="card mb" open={mine.has(sec.id)}>
          <summary><h2 style={{ display: 'inline' }}>{helpText(sec.title, tt.lang)}</h2></summary>
          <ol style={{ marginTop: 10, lineHeight: 1.6 }}>
            {sec.steps.map((st, i) => <li key={i} style={{ marginBottom: 6 }}>{helpText(st, tt.lang)}</li>)}
          </ol>
        </details>
      ))}
    </>
  );
}
