import Link from 'next/link';
import type { AirportSupply } from '@/lib/queries';
import type { TT } from '@/lib/i18n/core';

// Aeroportlar tarmog'i sxemasi (17-dizayn yo'nalishi): joylashuv taxminiy, foizda (chap, tepa).
// Haqiqiy chegara xaritasi emas — logist va rahbar uchun "qayerda muammo" ni bir qarashda ko'rsatadi.
const POS: Record<string, [number, number]> = {
  TAS: [72, 24], SKD: [62, 61], BHK: [46, 58], NVI: [53, 46], UGC: [24, 34], NCU: [16, 22],
  KSQ: [56, 70], TMJ: [64, 88], FEG: [90, 50], NMA: [87, 36], AZN: [95, 42],
};
// Ta'minot manbalari: Buxoro va Farg'ona NQIZ, Saraxs (import)
const SRC = { BUX: [46, 66] as const, FER: [90, 60] as const, SRX: [30, 84] as const };
const VALLEY = new Set(['FEG', 'NMA', 'AZN']);

export default function NetworkMap({ rows, transit, tt }: { rows: AirportSupply[]; transit: Map<number, number>; tt: TT }) {
  const pts = rows.filter((r) => POS[r.code]);
  const routes = pts.map((r) => {
    const [x, y] = POS[r.code];
    const s = VALLEY.has(r.code) ? SRC.FER : SRC.BUX;
    return `M${s[0]} ${s[1]}L${x} ${y}`;
  });
  routes.push(`M${SRC.SRX[0]} ${SRC.SRX[1]}L${POS.TAS[0]} ${POS.TAS[1]}`, `M${SRC.SRX[0]} ${SRC.SRX[1]}L${POS.FEG[0]} ${POS.FEG[1]}`);
  return (
    <div className="netmap" role="group" aria-label={tt("Аэропортлар тармоғи")}>
      <svg aria-hidden="true" viewBox="0 0 100 100" preserveAspectRatio="none">
        <path d={routes.join('')} />
      </svg>
      <span className="src" style={{ left: `${SRC.BUX[0]}%`, top: `${SRC.BUX[1]}%` }}>▲ {tt("Бухоро НҚИЗ")}</span>
      <span className="src" style={{ left: `${SRC.FER[0]}%`, top: `${SRC.FER[1]}%` }}>▲ {tt("Фарғона НҚИЗ")}</span>
      <span className="src" style={{ left: `${SRC.SRX[0]}%`, top: `${SRC.SRX[1]}%` }}>▲ {tt("Саракс (импорт)")}</span>
      {pts.map((r) => {
        const [x, y] = POS[r.code];
        const d = r.supply.days;
        const w = transit.get(r.airportId) ?? 0;
        const days = d === null ? '—' : d.toFixed(1);
        return (
          <Link key={r.airportId} href={`/tanks?ap=${r.airportId}`} className={`pt lv-${r.supply.level}${x >= 70 ? ' flip' : ''}`} style={{ left: `${x}%`, top: `${y}%` }}
            aria-label={tt("{0}: {1} кун, йўлда {2} вагон", tt(r.name), days, w)}>
            <i aria-hidden="true" />
            <span>{tt(r.name)} <b>{days}</b>{w > 0 && <em> · {tt("{0} ваг.", w)}</em>}</span>
          </Link>
        );
      })}
    </div>
  );
}
