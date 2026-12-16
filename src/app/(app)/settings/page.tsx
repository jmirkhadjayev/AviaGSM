import Link from 'next/link';
import { requireSession } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { today, usdRateOn, balances } from '@/lib/queries';
import { airlineUsage } from '@/lib/airlines';
import Flash from '../flash';
import { addRate, setExchangeRate, addRailTariff, saveTank, saveAirline, importAirlines, syncCbuNow } from './actions';
import { getTT } from '@/lib/i18n/server';

export const dynamic = 'force-dynamic';

const TABS: [string, string, string[]][] = [
  ['rates', 'Ставкалар ва курс', ['ADMIN', 'LOGISTICS']],
  ['rail', 'Т/Й матрицаси', ['ADMIN', 'LOGISTICS']],
  ['tanks', 'Резервуарлар', ['ADMIN']],
  ['airlines', 'Авиакомпаниялар', ['ADMIN']],
];
const n = (v: unknown) => Number(v).toLocaleString('ru-RU');

export default async function SettingsPage({ searchParams }: { searchParams: Promise<{ tab?: string; ap?: string; q?: string; st?: string; sort?: string; ok?: string; e?: string }> }) {
  const tt = await getTT();
  const s = await requireSession(['ADMIN', 'LOGISTICS']);
  const sp = await searchParams;
  const tabs = TABS.filter((t) => t[2].includes(s.role));
  const tab = tabs.find((t) => t[0] === sp.tab)?.[0] ?? 'rates';
  const isAdmin = s.role === 'ADMIN';

  return (
    <>
      <h1>{tt("Справочниклар")}</h1>
      <div className="row-flex mb">
        {tabs.map(([k, l]) => <Link key={k} href={`/settings?tab=${k}`} className={`btn ${k === tab ? 'primary' : ''}`}>{tt(l)}</Link>)}
      </div>
      <Flash sp={sp} />
      {tab === 'rates' && <Rates isAdmin={isAdmin} />}
      {tab === 'rail' && <Rail />}
      {tab === 'tanks' && <Tanks apParam={sp.ap} />}
      {tab === 'airlines' && <Airlines sp={sp} />}
    </>
  );
}

async function Rates({ isAdmin }: { isAdmin: boolean }) {
  const tt = await getTT();
  const [rates, fx, rate] = await Promise.all([
    prisma.rate.findMany({ orderBy: [{ key: 'asc' }, { validFrom: 'desc' }] }),
    prisma.exchangeRate.findMany({ orderBy: { date: 'desc' }, take: 10 }),
    usdRateOn(),
  ]);
  const keys = [...new Set(rates.map((r) => r.key))];
  return (
    <div className="grid two">
      <div className="card scroll">
        <h2>{tt("Ставкалар (санаси билан; эскилари сақланади)")}</h2>
        <table className="t">
          <thead><tr><th>{tt("Калит")}</th><th className="n">{tt("Қиймат")}</th><th>{tt("Амал қилади")}</th><th>{tt("Изоҳ")}</th></tr></thead>
          <tbody>{rates.map((r, i) => {
            const current = rates.findIndex((x) => x.key === r.key && x.validFrom <= new Date()) === i;
            return <tr key={r.id} style={current ? undefined : { opacity: 0.55 }}><td>{r.key}</td><td className="n">{n(r.value)}</td><td>{r.validFrom.toISOString().slice(0, 10)}</td><td className="muted small">{tt(r.note)}</td></tr>;
          })}</tbody>
        </table>
        {isAdmin && (
          <form action={addRate} className="form" style={{ marginTop: 12 }}>
            <input type="hidden" name="_back" value="/settings?tab=rates" />
            <label className="f">{tt("Калит")}<select name="key">{keys.map((k) => <option key={k}>{k}</option>)}</select></label>
            <label className="f">{tt("Янги қиймат")}<input name="value" required inputMode="decimal" /></label>
            <label className="f">{tt("Амал қилиш санаси")}<input type="date" name="validFrom" defaultValue={today()} required /></label>
            <label className="f">&nbsp;<button className="btn primary">{tt("Қўшиш")}</button></label>
          </form>
        )}
      </div>
      <div className="card scroll">
        <h2>{tt("МБ курси · бугун {0} сўм", n(rate))}</h2>
        <table className="t">
          <thead><tr><th>{tt("Сана")}</th><th className="n">1 USD</th><th>{tt("Манба")}</th></tr></thead>
          <tbody>{fx.map((r) => <tr key={r.id}><td>{r.date.toISOString().slice(0, 10)}</td><td className="n">{n(r.rate)}</td><td className="muted">{r.source === 'MANUAL' ? tt("қўлда") : tt("МБ")}</td></tr>)}</tbody>
        </table>
        {isAdmin && (
          <form action={setExchangeRate} className="form" style={{ marginTop: 12, gridTemplateColumns: '1fr 1fr 1fr' }}>
            <input type="hidden" name="_back" value="/settings?tab=rates" />
            <label className="f">{tt("Сана")}<input type="date" name="date" defaultValue={today()} required /></label>
            <label className="f">{tt("Курс, сўм")}<input name="rate" required inputMode="decimal" /></label>
            <label className="f">&nbsp;<button className="btn primary">{tt("Сақлаш")}</button></label>
          </form>
        )}
        {isAdmin && <form action={syncCbuNow} style={{ marginTop: 8 }}><input type="hidden" name="_back" value="/settings?tab=rates" /><button className="btn">{tt("↻ МБ (cbu.uz) дан ҳозир олиш")}</button></form>}
        <p className="muted small">{tt("Курс ҳар 30 дақиқада автоматик текширилади (бугунги курс бўлмаса cbu.uz дан олинади). Қўлда киритилган курс устидан ёзилмайди.")}</p>
      </div>
    </div>
  );
}

async function Rail() {
  const tt = await getTT();
  const [rail, airports, suppliers] = await Promise.all([
    prisma.railTariff.findMany({ orderBy: [{ fromStation: 'asc' }, { validFrom: 'desc' }] }),
    prisma.airport.findMany({ where: { kind: 'AIRPORT' }, orderBy: { id: 'asc' } }),
    prisma.supplier.findMany(),
  ]);
  const stations = [...new Set([...rail.map((r) => r.fromStation), ...suppliers.map((x) => x.station).filter((x): x is string => !!x)])];
  // Har bir katakda amal qiluvchi (eng oxirgi) qiymat
  const cell = (st: string, ap: number) => rail.find((r) => r.fromStation === st && r.airportId === ap && r.validFrom <= new Date());
  // Stansiya izohi: mahalliy zavod kodi (BNPZ → БНПЗ) yoki «импорт»
  // (kod nuqtalari bilan — harflar tarjima matni emas)
  const CYR: Record<string, number> = { A: 0x410, B: 0x411, V: 0x412, G: 0x413, D: 0x414, E: 0x415, Z: 0x417, I: 0x418, K: 0x41a, L: 0x41b, M: 0x41c, N: 0x41d, O: 0x41e, P: 0x41f, R: 0x420, S: 0x421, T: 0x422, U: 0x423, F: 0x424 };
  const cyr = (s: string) => s.replace(/[A-Z]/g, (c) => (CYR[c] ? String.fromCodePoint(CYR[c]) : c));
  const stationNote = (st: string) => {
    const sup = suppliers.filter((x) => x.station === st);
    const local = sup.filter((x) => x.kind === 'LOCAL').map((x) => cyr(x.code));
    const parts = [...local, ...(sup.some((x) => x.kind !== 'LOCAL') ? [tt("импорт")] : [])];
    return parts.length ? `(${parts.join(', ')})` : '';
  };
  return (
    <>
      <div className="card scroll mb">
        <h2>{tt("Т/Й тарифлар, $/тн (йўл кунлари)")}</h2>
        <table className="t rail">
          <thead><tr><th>{tt("Станция ↓ / Аэропорт →")}</th>{airports.map((a) => <th key={a.id}>{tt(a.nameUz)}</th>)}</tr></thead>
          <tbody>{stations.map((st) => (
            <tr key={st}>
              <td><b>{tt(st)}</b> <span className="muted">{stationNote(st)}</span></td>
              {airports.map((a) => {
                const r = cell(st, a.id);
                return <td key={a.id} title={r ? tt("Амал қилиш санаси") + ': ' + r.validFrom.toISOString().slice(0, 10) : undefined}>
                  {r ? <>{n(r.usdPerTon)} $ · {tt("{0} кун", r.transitDays)}</> : <span className="muted">—</span>}
                </td>;
              })}
            </tr>
          ))}</tbody>
        </table>
        <p className="muted small">{tt("Ҳар бир катак: 1 тонна учун Т/Й нархи · йўлдаги кунлар. Сичқонча билан катак устига борилса — амал қилиш санаси.")}</p>
      </div>
      <form action={addRailTariff} className="card">
        <h2>{tt("Тариф қўшиш / ўзгартириш")}</h2>
        <input type="hidden" name="_back" value="/settings?tab=rail" />
        <div className="form">
          <label className="f">{tt("Жўнатиш станцияси")}<input name="fromStation" list="stations" required /></label>
          <datalist id="stations">{stations.map((s) => <option key={s} value={s} />)}</datalist>
          <label className="f">{tt("Аэропорт")}<select name="airportId">{airports.map((a) => <option key={a.id} value={a.id}>{tt(a.nameUz)}</option>)}</select></label>
          <label className="f">{tt("Тариф, $/тн")}<input name="usdPerTon" required inputMode="decimal" /></label>
          <label className="f">{tt("Йўл кунлари")}<input name="transitDays" required inputMode="numeric" /></label>
          <label className="f">{tt("Амал қилиш санаси")}<input type="date" name="validFrom" defaultValue={today()} required /></label>
          <label className="f">&nbsp;<button className="btn primary">{tt("Сақлаш")}</button></label>
        </div>
        <p className="muted small">{tt("Янги сана билан киритилса — эски тариф тарихда қолади. Вагон ETA = жўнатилган сана + йўл кунлари + 1 кун захира.")}</p>
      </form>
    </>
  );
}

async function Tanks({ apParam }: { apParam?: string }) {
  const tt = await getTT();
  const [airports, grades] = await Promise.all([prisma.airport.findMany({ orderBy: { id: 'asc' } }), prisma.fuelGrade.findMany({ orderBy: { id: 'asc' } })]);
  const airportId = Number(apParam) || airports[0].id;
  const [tanks, bal] = await Promise.all([prisma.tank.findMany({ where: { airportId }, orderBy: { code: 'asc' } }), balances({ airportId })]);
  const back = `/settings?tab=tanks&ap=${airportId}`;
  const t3 = (kg: number) => (kg / 1000).toLocaleString('ru-RU', { maximumFractionDigits: 1 });
  // Har qator — alohida forma (form atributi orqali jadval kataklariga bog'lanadi)
  const row = (t?: (typeof tanks)[number]) => {
    const f = t ? `tk-${t.id}` : 'tk-new';
    const rho = t && t.capacityM3 ? t.capacityKg / 1000 / t.capacityM3 : null;
    return (
      <tr key={f} className={t && !t.inService ? 'muted' : ''}>
        <td><input form={f} name="code" defaultValue={t?.code} placeholder={tt("Р-8")} style={{ width: 70 }} required /></td>
        <td><select form={f} name="gradeId" defaultValue={t?.gradeId ?? grades[0].id}>{grades.map((g) => <option key={g.id} value={g.id}>{tt(g.name)}</option>)}</select></td>
        <td className="n"><input form={f} name="capacityM3" defaultValue={t?.capacityM3} inputMode="numeric" style={{ width: 80 }} required /></td>
        <td className="n"><input form={f} name="capacityT" defaultValue={t ? t.capacityKg / 1000 : ''} inputMode="decimal" style={{ width: 90 }} required /></td>
        <td className={`n ${rho !== null && (rho < 0.7 || rho > 0.86) ? 'c-RED' : 'muted'}`}>{rho === null ? '—' : rho.toFixed(3)}</td>
        <td className="n"><input form={f} name="techT" defaultValue={t ? t.techKg / 1000 : ''} inputMode="decimal" style={{ width: 80 }} required /></td>
        <td><label className="small"><input form={f} type="checkbox" name="inService" defaultChecked={t?.inService ?? true} />{' '}{tt("ишлатилмоқда")}</label></td>
        <td>
          <form action={saveTank} id={f}>
            <input type="hidden" name="_back" value={back} />
            {t ? <input type="hidden" name="id" value={t.id} /> : <input type="hidden" name="airportId" value={airportId} />}
            <button className={`btn ${t ? '' : 'primary'}`}>{t ? tt("Сақлаш") : tt("Қўшиш")}</button>
          </form>
        </td>
      </tr>
    );
  };
  // Marka bo'yicha jami: ishdagi sig'im, texnologik, ekspluatatsion, fakt qoldiq, bo'sh joy, ta'mirdagilar
  const gradeIds = [...new Set(tanks.map((t) => t.gradeId).filter((g): g is number => g !== null))];
  const sums = gradeIds.map((g) => {
    const all = tanks.filter((t) => t.gradeId === g), on = all.filter((t) => t.inService), off = all.filter((t) => !t.inService);
    const cap = on.reduce((s, t) => s + t.capacityKg, 0), tech = on.reduce((s, t) => s + t.techKg, 0);
    const fact = bal.filter((b) => b.gradeId === g).reduce((s, b) => s + b.massKg, 0);
    return { g, name: grades.find((x) => x.id === g)?.name ?? '', n: all.length, on: on.length, m3: on.reduce((s, t) => s + t.capacityM3, 0), cap, tech, usable: cap - tech, fact, free: cap - tech - fact, offKg: off.reduce((s, t) => s + t.capacityKg, 0) };
  });
  return (
    <div className="card">
      <form className="filters">
        <input type="hidden" name="tab" value="tanks" />
        <label className="f">{tt("Объект")}<select name="ap" defaultValue={airportId}>{airports.map((a) => <option key={a.id} value={a.id}>{tt(a.nameUz)}</option>)}</select></label>
        <button className="btn">{tt("Кўрсатиш")}</button>
      </form>
      <div className="scroll">
        <table className="t">
          <thead><tr><th>{tt("Код")}</th><th>{tt("Марка")}</th><th className="n">{tt("Сиғим, м³")}</th><th className="n">{tt("Сиғим, тн")}</th><th className="n" title={tt("Сиғим (тн) ÷ сиғим (м³)")}>{tt("т/м³")}</th><th className="n">{tt("Технологик, тн")}</th><th>{tt("Ҳолат")}</th><th /></tr></thead>
          <tbody>
            {tanks.map((t) => row(t))}
            <tr><td colSpan={8} className="small muted" style={{ paddingTop: 12 }}><b>{tt("Янги резервуар")}</b></td></tr>
            {row()}
          </tbody>
        </table>
      </div>
      {sums.length > 0 && (
        <>
          <h2 style={{ marginTop: 16 }}>{tt("Марка бўйича жами")}</h2>
          <div className="scroll">
            <table className="t">
              <thead><tr><th>{tt("Марка")}</th><th className="n">{tt("Резервуар (ишда / жами)")}</th><th className="n">{tt("Сиғим, м³")}</th><th className="n">{tt("Сиғим, тн")}</th><th className="n">{tt("Технологик, тн")}</th><th className="n">{tt("Эксплуатацион, тн")}</th><th className="n">{tt("Фактик қолдиқ, тн")}</th><th className="n">{tt("Бўш жой, тн")}</th><th className="n">{tt("Таъмирда, тн")}</th></tr></thead>
              <tbody>
                {sums.map((x) => (
                  <tr key={x.g}><td>{tt(x.name)}</td><td className="n">{x.on} / {x.n}</td><td className="n">{n(x.m3)}</td><td className="n">{t3(x.cap)}</td><td className="n">{t3(x.tech)}</td>
                    <td className="n"><b>{t3(x.usable)}</b></td><td className="n">{t3(x.fact)}</td><td className={`n ${x.free < 0 ? 'c-RED' : ''}`}><b>{t3(x.free)}</b></td><td className="n muted">{x.offKg ? t3(x.offKg) : '—'}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
      <p className="muted small">{tt("Сиғим (тн) — эксплуатацион сиғим аэропорт тасдиқлаган зичлик бўйича; т/м³ устуни шу зичликни кўрсатади ва 0,70–0,86 оралиғидан чиқса сақланмайди. Эксплуатацион = сиғим − технологик қолдиқ; бўш жой = эксплуатацион − фактик қолдиқ (ҳисоб қолдиғи технологик қолдиқсиз юритилади). «Ишлатилмоқда» белгиси олиб ташланса (таъмир), резервуар сиғим ва бўш жой ҳисобига кирмайди.")}</p>
    </div>
  );
}

const AIRLINE_ST: [string, string][] = [['active', 'Фаол'], ['inactive', 'Нофаол'], ['all', 'Барчаси']];

async function Airlines({ sp }: { sp: { q?: string; st?: string; sort?: string } }) {
  const tt = await getTT();
  const q = (sp.q ?? '').trim();
  const st = AIRLINE_ST.some(([k]) => k === sp.st) ? sp.st! : 'all';
  const sort = sp.sort === 'code' || sp.sort === 'month' ? sp.sort : 'name';
  const [all, usage] = await Promise.all([prisma.airline.findMany(), airlineUsage()]);
  const ql = q.toLocaleLowerCase('ru-RU');
  const coll = new Intl.Collator('en', { sensitivity: 'base', numeric: true });
  const list = all
    .filter((a) => (st === 'all' ? true : st === 'active' ? a.active : !a.active))
    .filter((a) => !ql || a.code.toLocaleLowerCase('ru-RU').includes(ql) || a.name.toLocaleLowerCase('ru-RU').includes(ql))
    .sort((a, b) => sort === 'code' ? coll.compare(a.code, b.code)
      : sort === 'month' ? (usage.get(b.id)?.monthKg ?? 0) - (usage.get(a.id)?.monthKg ?? 0) || coll.compare(a.name, b.name)
      : coll.compare(a.name, b.name));
  const qs = (o: Record<string, string>) => `/settings?${new URLSearchParams(Object.entries({ tab: 'airlines', q, st, sort, ...o }).filter(([, v]) => v)).toString()}`;
  const back = qs({});
  const counts = { active: all.filter((a) => a.active).length, inactive: all.filter((a) => !a.active).length, all: all.length } as Record<string, number>;
  const dmy = (d: Date | null) => (d ? d.toISOString().slice(0, 10).split('-').reverse().join('.') : '—');
  const th = (k: string, l: string, cls = '') => <th className={cls}><Link href={qs({ sort: k })} className={sort === k ? 'on' : ''}>{tt(l)}{sort === k ? ' ▾' : ''}</Link></th>;
  return (
    <>
      <div className="card mb">
        <form className="filters">
          <input type="hidden" name="tab" value="airlines" />
          <input type="hidden" name="sort" value={sort} />
          <label className="f">{tt("Қидирув")}<input name="q" defaultValue={q} placeholder={tt("код ёки ном")} /></label>
          <label className="f">{tt("Ҳолат")}<select name="st" defaultValue={st}>{AIRLINE_ST.map(([k, l]) => <option key={k} value={k}>{tt(l)} ({counts[k]})</option>)}</select></label>
          <button className="btn">{tt("Кўрсатиш")}</button>
        </form>
        <div className="scroll tall">
          <table className="t">
            <thead><tr>{th('code', 'Код')}{th('name', 'Номи')}<th>{tt("Ҳолат")}</th><th className="n">{tt("Ёзувлар")}</th><th>{tt("Охирги операция")}</th>{th('month', 'Шу ой, тн', 'n')}<th /></tr></thead>
            <tbody>
              {list.map((a) => {
                const u = usage.get(a.id), f = `al-${a.id}`;
                return (
                  <tr key={a.id} className={a.active ? '' : 'muted'}>
                    <td><input form={f} name="code" defaultValue={a.code} style={{ width: 64 }} readOnly={!!u?.ops} title={u?.ops ? tt("Ишлатилган код ўзгармайди") : undefined} /></td>
                    <td><input form={f} name="name" defaultValue={a.name} style={{ width: 250 }} required /></td>
                    <td><label className="small"><input form={f} type="checkbox" name="active" defaultChecked={a.active} />{' '}{tt("фаол")}</label></td>
                    <td className="n">{u?.ops ? n(u.ops) : '—'}</td>
                    <td>{dmy(u?.lastDay ?? null)}</td>
                    <td className="n">{u?.monthKg ? (u.monthKg / 1000).toLocaleString('ru-RU', { maximumFractionDigits: 1 }) : '—'}</td>
                    <td><form action={saveAirline} id={f}><input type="hidden" name="_back" value={back} /><input type="hidden" name="id" value={a.id} /><button className="btn">{tt("Сақлаш")}</button></form></td>
                  </tr>
                );
              })}
              {list.length === 0 && <tr><td colSpan={7} className="muted">{tt("Топилмади")}</td></tr>}
            </tbody>
          </table>
        </div>
        <p className="small muted">{tt("Кўрсатилди: {0} / {1}. Код — IATA (2 белги) ёки ICAO (3 ҳарф); операцияси бор авиакомпания коди ўзгармайди. Ном такрорланмайди. Авиакомпания ўчирилмайди — нофаол қилинади: янги операцияларда чиқмайди, эски ҳисоботларда қолади.", list.length, all.length)}</p>
      </div>
      <div className="grid two">
        <div className="card">
          <h2>{tt("Янги авиакомпания")}</h2>
          <form action={saveAirline} className="row-flex">
            <input type="hidden" name="_back" value={back} />
            <input name="code" placeholder="IATA/ICAO" style={{ width: 90 }} required />
            <input name="name" placeholder={tt("Номи")} style={{ width: 260 }} required />
            <button className="btn primary">{tt("Қўшиш")}</button>
          </form>
        </div>
        <div className="card">
          <h2>{tt("Excel орқали юклаш")}</h2>
          <div className="row-flex">
            <a className="btn" href="/api/settings/airlines">{tt("Жорий рўйхат (Excel)")}</a>
            <form action={importAirlines} className="row-flex">
              <input type="hidden" name="_back" value={back} />
              <input type="file" name="file" accept=".xlsx" required style={{ width: 210 }} />
              <button className="btn primary">{tt("Юклаш")}</button>
            </form>
          </div>
          <p className="small muted">{tt("Жорий рўйхатни юклаб олинг, ўзгартиринг ёки янги қаторлар қўшинг ва қайта юкланг. Код бўйича бор ёзув янгиланади (ном, фаоллик), янги код қўшилади. Битта хато бўлса ҳам ҳеч нарса ёзилмайди.")}</p>
        </div>
      </div>
    </>
  );
}
