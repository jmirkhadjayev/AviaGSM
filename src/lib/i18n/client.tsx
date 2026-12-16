'use client';
// Client komponentlar uchun: til va lug'at layout'dan kontekst orqali keladi
import { createContext, useContext, useMemo } from 'react';
import { makeTT, type Dict, type Lang, type TT } from './core';

const Ctx = createContext<{ lang: Lang; dict: Dict | null }>({ lang: 'uz', dict: null });

export function I18nProvider({ lang, dict, children }: { lang: Lang; dict: Dict | null; children: React.ReactNode }) {
  const v = useMemo(() => ({ lang, dict }), [lang, dict]);
  return <Ctx.Provider value={v}>{children}</Ctx.Provider>;
}

export function useTT(): TT {
  const { lang, dict } = useContext(Ctx);
  return useMemo(() => makeTT(lang, dict), [lang, dict]);
}
