'use client';
// Bitta qatorli trend grafigi (qoldiq — chiziq, sarf — ustun). Kursor eng yaqin kunga yopishadi; klaviatura ← → bilan ham.
import { useRef, useState } from 'react';

export interface TrendChartProps {
  title: string;
  unit: string; // "тн" — tooltip va o'qda
  kind: 'line' | 'bar';
  points: { day: string; v: number | null }[];
  tableLabel: string; // "Жадвал кўриниши"
  dayLabel: string;
}

const W = 640, H = 210, L = 48, R = 12, T = 12, B = 26;
const fmt = (n: number) => n.toLocaleString('ru-RU', { maximumFractionDigits: n < 100 ? 1 : 0 });
const dm = (d: string) => `${d.slice(8, 10)}.${d.slice(5, 7)}`;

/** "Chiroyli" o'q bo'linmalari. Ustun — doim noldan; chiziq — ma'lumot oralig'iga (o'zgarish ko'rinsin) */
function niceTicks(min: number, max: number): number[] {
  if (!(max > min)) { if (!(max > 0)) return [0, 1]; min = 0; }
  const raw = (max - min) / 4, p = 10 ** Math.floor(Math.log10(raw)), f = raw / p;
  const step = (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * p;
  const out: number[] = [];
  for (let v = Math.floor(min / step) * step; v <= max + step * 0.001; v += step) out.push(Math.round(v * 1e6) / 1e6);
  if (out[out.length - 1] < max) out.push(out[out.length - 1] + step);
  return out;
}

export default function TrendChart({ title, unit, kind, points, tableLabel, dayLabel }: TrendChartProps) {
  const [hi, setHi] = useState<number | null>(null);
  const svg = useRef<SVGSVGElement>(null);
  const n = points.length;
  const vals = points.map((p) => p.v).filter((v): v is number => v !== null);
  const vmax = Math.max(0, ...vals), vmin = Math.min(...vals);
  // Chiziq: pastki chegara — minimumdan oraliqning yarmicha past (lekin 0 dan past emas)
  const lo = kind === 'line' && vals.length ? Math.max(0, vmin - Math.max((vmax - vmin) * 0.5, vmax * 0.02)) : 0;
  const ticks = niceTicks(lo, vmax);
  const top = ticks[ticks.length - 1], bottom = ticks[0];
  const slot = (W - L - R) / Math.max(1, n);
  const x = (i: number) => L + slot * (i + 0.5);
  const y = (v: number) => T + (H - T - B) * (1 - (v - bottom) / (top - bottom));
  const base = y(bottom);

  const pick = (clientX: number) => {
    const r = svg.current?.getBoundingClientRect();
    if (!r) return;
    const px = ((clientX - r.left) / r.width) * W;
    setHi(Math.max(0, Math.min(n - 1, Math.floor((px - L) / slot))));
  };
  // Chiziq: bo'sh (null) kunlarda uziladi
  let path = '';
  points.forEach((p, i) => { if (p.v === null) return; path += `${path && points[i - 1]?.v !== null ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.v).toFixed(1)}`; });
  const labelEvery = Math.ceil(n / 6);
  const lastIdx = (() => { for (let i = n - 1; i >= 0; i--) if (points[i].v !== null) return i; return -1; })();
  const h = hi !== null ? points[hi] : null;
  const bw = Math.max(2, slot - 2); // 2px oraliq

  return (
    <div className="card trend">
      <h2>{title}</h2>
      <div className="trend-wrap">
        <svg ref={svg} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={title} tabIndex={0}
          onPointerMove={(e) => pick(e.clientX)} onPointerDown={(e) => pick(e.clientX)} onPointerLeave={(e) => { if (e.pointerType !== 'touch') setHi(null); }} onBlur={() => setHi(null)}
          onKeyDown={(e) => {
            if (e.key === 'ArrowLeft') { setHi((v) => Math.max(0, (v ?? n) - 1)); e.preventDefault(); }
            if (e.key === 'ArrowRight') { setHi((v) => Math.min(n - 1, (v ?? -1) + 1)); e.preventDefault(); }
          }}>
          {ticks.map((t) => (
            <g key={t}>
              <line x1={L} x2={W - R} y1={y(t)} y2={y(t)} stroke="var(--line)" strokeWidth={1} />
              <text x={L - 6} y={y(t) + 4} textAnchor="end" className="ax">{fmt(t)}</text>
            </g>
          ))}
          {points.map((p, i) => (i % labelEvery === 0 || i === n - 1) && i <= n - 1 && (n - 1 - i >= labelEvery / 2 || i === n - 1) ? (
            <text key={p.day} x={x(i)} y={H - 8} textAnchor="middle" className="ax">{dm(p.day)}</text>
          ) : null)}
          {kind === 'bar' && points.map((p, i) => p.v ? (
            <path key={p.day} d={`M${x(i) - bw / 2},${base} V${y(p.v) + Math.min(2, base - y(p.v))} q0,-2 2,-2 H${x(i) + bw / 2 - 2} q2,0 2,2 V${base} Z`}
              fill="var(--teal)" opacity={hi === null || hi === i ? 1 : 0.55} />
          ) : null)}
          {kind === 'line' && <path d={path} fill="none" stroke="var(--teal)" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />}
          {kind === 'line' && lastIdx >= 0 && hi === null && (
            <>
              <circle cx={x(lastIdx)} cy={y(points[lastIdx].v!)} r={4} fill="var(--teal)" stroke="#fff" strokeWidth={2} />
            </>
          )}
          {h && (
            <g pointerEvents="none">
              <line x1={x(hi!)} x2={x(hi!)} y1={T} y2={base} stroke="var(--muted)" strokeWidth={1} />
              {kind === 'line' && h.v !== null && <circle cx={x(hi!)} cy={y(h.v)} r={4} fill="var(--teal)" stroke="#fff" strokeWidth={2} />}
            </g>
          )}
        </svg>
        {h && (
          <div className="tip" style={{ left: `${(x(hi!) / W) * 100}%` }}>
            <b>{h.v === null ? '—' : `${fmt(h.v)} ${unit}`}</b>
            <span>{dm(h.day)}.{h.day.slice(0, 4)}</span>
          </div>
        )}
        {lastIdx >= 0 && kind === 'line' && <div className="small muted" style={{ textAlign: 'right' }}>{dm(points[lastIdx].day)}: <b style={{ color: 'var(--text)' }}>{fmt(points[lastIdx].v!)} {unit}</b></div>}
      </div>
      <details className="small">
        <summary className="muted">{tableLabel}</summary>
        <div className="scroll" style={{ maxHeight: 220 }}>
          <table className="t">
            <thead><tr><th>{dayLabel}</th><th className="n">{unit}</th></tr></thead>
            <tbody>{[...points].reverse().map((p) => <tr key={p.day}><td>{p.day.split('-').reverse().join('.')}</td><td className="n">{p.v === null ? '—' : fmt(p.v)}</td></tr>)}</tbody>
          </table>
        </div>
      </details>
    </div>
  );
}
