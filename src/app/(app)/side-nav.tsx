'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect } from 'react';

// Telefon/planshetda yon menyu yashirin: topbar'dagi ☰ tugmasi <body> ga "nav-open" sinfini qo'shadi
const setOpen = (open: boolean) => document.body.classList.toggle('nav-open', open);

export function MenuButton({ label }: { label: string }) {
  return (
    <button type="button" className="menu-btn" aria-label={label} aria-controls="side-nav"
      onClick={() => setOpen(!document.body.classList.contains('nav-open'))}>☰</button>
  );
}

const isOn = (path: string, i: { href: string; match?: string[] }) =>
  i.href === '/' ? path === '/'
    : i.match ? i.match.some((p) => path === p || path.startsWith(p + '/'))
    : path.startsWith(i.href);

// Menyu ikonkalari (24×24, chiziqli) — href bo'yicha; yo'q bo'lsa nuqta
const ICON: Record<string, string> = {
  '/': 'M3 3h7v9H3zM14 3h7v5h-7zM14 12h7v9h-7zM3 16h7v5H3z',
  '/operations': 'M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01',
  '/corrections': 'M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z',
  '/tanks': 'M4 6c0-1.7 3.6-3 8-3s8 1.3 8 3v12c0 1.7-3.6 3-8 3s-8-1.3-8-3zM4 6c0 1.7 3.6 3 8 3s8-1.3 8-3',
  '/contracts': 'M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9zM14 3v6h6M8 13h8M8 17h5',
  '/plan': 'M3 6l6-3 6 3 6-3v15l-6 3-6-3-6 3zM9 3v15M15 6v15',
  '/wagons': 'M4 15V6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v9zM4 15h16M8 19l-2 2M16 19l2 2M8 10h8',
  '/cost': 'M12 2v20M17 6H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6',
  '/reports': 'M3 3v18h18M7 15l4-4 3 3 5-6',
  '/reports/close': 'M5 11h14v10H5zM8 11V7a4 4 0 0 1 8 0v4',
  '/settings': 'M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6',
  '/users': 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8M22 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8',
  '/migration': 'M12 3v12M7 10l5 5 5-5M4 21h16',
  '/audit': 'M12 8v4l3 2M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5',
  '/system': 'M22 12h-4l-3 9L9 3l-3 9H2',
  '/help': 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20M9.1 9a3 3 0 0 1 5.8 1c0 2-3 3-3 3M12 17h.01',
};

export default function SideNav({ items }: { items: { href: string; label: string; match?: string[] }[] }) {
  const path = usePathname();
  useEffect(() => { setOpen(false); }, [path]); // sahifa o'zgarsa menyu yopiladi
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  return (
    <>
      <nav className="side" id="side-nav">
        {items.map((i) => (
          <Link key={i.href} href={i.href} className={isOn(path, i) ? 'on' : ''}>
            <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <path d={ICON[i.href] ?? 'M12 12h.01'} />
            </svg>
            <span>{i.label}</span>
          </Link>
        ))}
      </nav>
      <div className="side-backdrop" onClick={() => setOpen(false)} aria-hidden="true" />
    </>
  );
}
