// Til almashtirgich (Ўзб | Рус). Client JS talab qilmaydi: oddiy forma.
import { LANGS, LANG_LABEL, type Lang } from '@/lib/i18n/core';
import { setLang } from './lang-actions';

export default function LangSwitch({ lang, back, dark }: { lang: Lang; back?: string; dark?: boolean }) {
  return (
    <form action={setLang} className="lang-switch" data-dark={dark ? '1' : undefined}>
      {back && <input type="hidden" name="_back" value={back} />}
      {LANGS.map((l) => (
        <button key={l} name="lang" value={l} type="submit" aria-pressed={l === lang} disabled={l === lang}>{LANG_LABEL[l]}</button>
      ))}
    </form>
  );
}
