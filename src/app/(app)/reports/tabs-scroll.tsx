'use client';
import { useEffect, useRef } from 'react';

// Telefonda tablar gorizontal aylanadi: faol tab ekrandan tashqarida qolmasin
export default function TabsScroll() {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const nav = ref.current?.parentElement;
    const on = nav?.querySelector<HTMLElement>('a.on');
    if (nav && on && nav.scrollWidth > nav.clientWidth) nav.scrollLeft = on.offsetLeft - (nav.clientWidth - on.offsetWidth) / 2;
  }, []);
  return <span ref={ref} hidden />;
}
