// Tarjima nazorati: koddagi har bir kirill (o'zbekcha) satr rus lug'atida bormi.
// Ishga tushirish: npm run i18n:check   (xato bo'lsa exit 1)
import { createRequire } from 'node:module';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { RU } from '../src/lib/i18n/ru.ts';

const ts = createRequire(import.meta.url)('typescript');
const CY = /[\u0400-\u04FF]/;
// Tarjima talab qilmaydigan kodlar/namunalar (rezervuar kodi, shartnoma raqami namunasi)
const IGNORE = [/^[А-ЯЁЎҚҒҲ]{1,5}-[\d/·.…A-Z-]*$/u, /^БНПЗ-\d+\/\d+$/];
const ROOT = path.resolve(import.meta.dirname, '../src');
// O'zi ikki tilda yozilgan matnlar (har bir band { uz, ru }) — lug'atdan o'tmaydi
const BILINGUAL = ['lib/help.ts'];
const files = [];
(function walk(d) {
  for (const f of readdirSync(d)) {
    const p = path.join(d, f);
    if (statSync(p).isDirectory()) { if (!p.endsWith('i18n')) walk(p); }
    else if (/\.tsx?$/.test(f) && !f.includes('.test.')) files.push(p);
  }
})(ROOT);

const used = new Map();
const problems = [];
for (const file of files) {
  const src = readFileSync(file, 'utf8');
  const sf = ts.createSourceFile(file, src, ts.ScriptTarget.Latest, true, file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const rel = path.relative(ROOT, file).split(path.sep).join('/');
  if (BILINGUAL.includes(rel)) continue;
  const at = (n) => `${rel}:${sf.getLineAndCharacterOfPosition(n.getStart()).line + 1}`;
  const visit = (n) => {
    if ((ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n)) && CY.test(n.text)) {
      const p = n.parent;
      if (!ts.isImportDeclaration(p) && !((ts.isPropertyAssignment(p)) && p.name === n) && !used.has(n.text)) used.set(n.text, at(n));
    }
    // tt() ga o'ralmagan JSX matni yoki shablon satr — tarjima qilinmaydi
    if (ts.isJsxText(n) && CY.test(n.text)) problems.push(`${at(n)} JSX matni tt() siz: «${n.text.trim().slice(0, 50)}»`);
    if (ts.isTemplateExpression(n) && [n.head, ...n.templateSpans.map((s) => s.literal)].some((x) => /[\u0400-\u04FF]{3,}/.test(x.text)))
      problems.push(`${at(n)} kirill shablon satr: ${n.getText().slice(0, 60)}`);
    ts.forEachChild(n, visit);
  };
  visit(sf);
}
const missing = [...used].filter(([k]) => !(k in RU) && !IGNORE.some((r) => r.test(k)));
const unused = Object.keys(RU).filter((k) => !used.has(k));
for (const [k, where] of missing) console.log(`✗ tarjima yo'q: ${where}  «${k}»`);
for (const p of problems) console.log(`✗ ${p}`);
// Placeholder'lar soni mos kelishi kerak
for (const [k, v] of Object.entries(RU)) {
  const ph = (s) => (s.match(/\{\d+\}/g) ?? []).sort().join();
  if (ph(k) !== ph(v)) console.log(`✗ o'rinbosarlar mos emas: «${k}» → «${v}»`), problems.push(k);
}
console.log(`\nKalitlar: ${used.size}, lug'atda: ${Object.keys(RU).length}, yo'q: ${missing.length}, ishlatilmagan: ${unused.length}`);
process.exit(missing.length || problems.length ? 1 : 0);
