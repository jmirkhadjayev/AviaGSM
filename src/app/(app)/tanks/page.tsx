import { requireSession, isScoped } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { balances, today } from '@/lib/queries';
import { isDay } from '@/lib/form';
import { inventoryFor, lastMeasurements } from '@/lib/inventory';
import Flash from '../flash';
import { addMeasurement, createInventoryAct, uploadCalibration } from './actions';
import { getTT } from '@/lib/i18n/server';
import { tankState, suggestTanks } from '@/lib/domain/tankhall';

// Marka ranglari (rezervuar zali): kod bo'yicha, noma'lum marka — kulrang
const FRESH_MS = 36 * 3600_000; // rezervuar zalida o'lchov shu muddatgacha amal qiladi
const GRADE_COLOR: Record<string, string> = { TS1: '#1b6ca8', JETA1: '#c98314', RT: '#6a4fb3', JETA1_SS: '#2a8f7b' };

export const dynamic = 'force-dynamic';
const tn = (kg: number) => Math.round(kg / 1000).toLocaleString('ru-RU');
const kgf = (kg: number) => kg.toLocaleString('ru-RU');
const hm = (d: Date) => new Date(d.getTime() + 5 * 3600_000).toISOString().slice(5, 16).replace('T', ' ').replace(/^(\d\d)-(\d\d)/, '$2.$1');

export default async function TanksPage({ searchParams }: { searchParams: Promise<{ ap?: string; day?: string; g?: string; ok?: string; e?: string }> }) {
  const tt = await getTT();
  const s = await requireSession();
  const sp = await searchParams;
  const airports = await prisma.airport.findMany({ where: { active: true, kind: 'AIRPORT' }, orderBy: { id: 'asc' } });
  const airportId = isScoped(s) ? s.airportId! : Number(sp.ap) || airports[0].id;
  const ap = airports.find((a) => a.id === airportId)!;
  const day = sp.day && isDay(sp.day) && sp.day <= today() ? sp.day : today();
  const canMeasure = ['ADMIN', 'OPERATOR', 'AIRPORT_HEAD'].includes(s.role);
  const [tanks, grades, bal, wagons, owners, meas] = await Promise.all([
    prisma.tank.findMany({ where: { airportId }, orderBy: { code: 'asc' } }),
    prisma.fuelGrade.findMany(),
    balances({ airportId }),
    prisma.wagon.findMany({ where: { airportId, status: { in: ['IN_TRANSIT', 'ARRIVED', 'UNLOADING'] } }, include: { batch: { include: { contract: true } } } }),
    prisma.owner.findMany({ orderBy: { id: 'asc' } }),
    lastMeasurements(airportId),
  ]);
  const cal = await prisma.tankCalibration.groupBy({ by: ['tankId'], where: { tankId: { in: tanks.map((t) => t.id) } }, _count: true, _min: { levelMm: true }, _max: { levelMm: true, volumeL: true } });
  const calOf = (id: number) => cal.find((c) => c.tankId === id);
  const canCalibrate = s.role === 'ADMIN' || s.role === 'AIRPORT_HEAD';
  const gradeIds = [...new Set(tanks.map((t) => t.gradeId).filter((g): g is number => g !== null))];
  const gname = (id: number | null) => tt(grades.find((g) => g.id === id)?.name) ?? '';
  const gcolor = (id: number | null) => GRADE_COLOR[grades.find((g) => g.id === id)?.code ?? ''] ?? '#7b8794';
  const inv = await Promise.all(gradeIds.map(async (g) => ({ g, ...(await inventoryFor(airportId, g, day)) })));
  const back = `/tanks?ap=${airportId}&day=${day}`;
  const company = owners.find((o) => o.kind === 'COMPANY')?.id;

  const summaries = gradeIds.map((g) => {
    const gt = tanks.filter((t) => t.gradeId === g && t.inService);
    const capacity = gt.reduce((a, t) => a + t.capacityKg, 0);
    const tech = gt.reduce((a, t) => a + t.techKg, 0);
    const fact = bal.filter((b) => b.gradeId === g).reduce((a, b) => a + b.massKg, 0);
    const transit = wagons.filter((w) => w.batch.contract.gradeId === g).reduce((a, w) => a + w.enaklWeightKg, 0);
    return { g, name: gname(g), capacity, usable: capacity - tech, tech, fact, free: capacity - tech - fact, transit };
  });

  // Rezervuar zali: har rezervuarning fizik massasi (o'lchov yoki taxmin) va holati
  const gf = gradeIds.includes(Number(sp.g)) ? Number(sp.g) : null;
  const hall = tanks.map((t) => {
    const sum = summaries.find((x) => x.g === t.gradeId);
    const last = meas.last.get(t.id);
    // Eski o'lchov (36 soatdan oshgan) bo'sh joyni noto'g'ri ko'rsatadi — bunday holda taxmin ishlatiladi
    const m = last && Date.now() - last.at.getTime() <= FRESH_MS ? last : undefined;
    const share = t.inService && sum && sum.capacity ? t.capacityKg / sum.capacity : 0;
    // Yangi o'lchov bo'lsa — o'lchangan fizik massa; bo'lmasa — marka qoldig'idan sig'imga mutanosib (taxminiy)
    const physicalKg = m ? m.massKg : sum ? (sum.fact + sum.tech) * share : 0;
    return { t, st: tankState({ ...t, physicalKg }), measured: m?.at ?? null, stale: m ? null : last?.at ?? null };
  });
  const incoming = wagons
    .map((w) => ({ id: w.id, number: w.number, gradeId: w.batch.contract.gradeId, kg: w.enaklWeightKg, status: w.status, at: w.expectedAt.getTime(), eta: w.expectedAt.toISOString().slice(5, 10).split('-').reverse().join('.') }))
    .sort((a, b) => (a.status === 'IN_TRANSIT' ? 1 : 0) - (b.status === 'IN_TRANSIT' ? 1 : 0) || a.at - b.at);
  const suggestion = suggestTanks(hall.map((h) => ({ ...h.t, physicalKg: 0, freeKg: h.st.freeKg })), incoming);

  return (
    <>
      <h1>{tt("Резервуарлар — {0}", tt(ap.nameUz))}</h1>
      <Flash sp={sp} />
      <form className="filters">
        {!isScoped(s) && <label className="f">{tt("Аэропорт")}<select name="ap" defaultValue={airportId}>{airports.map((a) => <option key={a.id} value={a.id}>{tt(a.nameUz)}</option>)}</select></label>}
        <label className="f">{tt("Инвентаризация куни")}<input type="date" name="day" defaultValue={day} max={today()} /></label>
        <button className="btn">{tt("Кўрсатиш")}</button>
      </form>
      <div className="hall-head">
        <h2>{tt("Резервуар зали")}</h2>
        {gradeIds.length > 1 && (
          <nav className="chips" aria-label={tt("Марка")}>
            <a href={`/tanks?ap=${airportId}&day=${day}`} className={gf ? '' : 'on'} aria-current={gf ? undefined : 'true'}>{tt("Барчаси, {0}", tanks.length)}</a>
            {gradeIds.map((g) => (
              <a key={g} href={`/tanks?ap=${airportId}&day=${day}&g=${g}`} className={gf === g ? 'on' : ''} aria-current={gf === g ? 'true' : undefined}>
                <i style={{ background: gcolor(g) }} />{gname(g)}
              </a>
            ))}
          </nav>
        )}
      </div>
      <div className="card hall">
        {hall.filter((h) => !gf || h.t.gradeId === gf).map(({ t, st, measured, stale }) => (
          <div key={t.id} className={`ht ${t.inService ? '' : 'off'}`}>
            <div className="cyl" role="img" aria-label={t.inService
              ? tt("{0}, {1}: {2}% тўла, бўш {3} тн", t.code, gname(t.gradeId), st.pct.toFixed(0), tn(st.freeKg))
              : tt("{0}: таъмирда", t.code)}>
              <span className="cy-code" aria-hidden="true">{t.code}</span>
              <div className="glass">
                {t.inService && <div className={`liq lv-${st.level}`} style={{ height: `${st.pct}%`, background: gcolor(t.gradeId) }} />}
                <div className="tl" style={{ bottom: `${st.techPct}%` }} />
              </div>
              <div className="scale" aria-hidden="true"><span>100</span><span>75</span><span>50</span><span>25</span><span>0</span></div>
            </div>
            <div className="ht-g"><i style={{ background: gcolor(t.gradeId) }} />{gname(t.gradeId)}</div>
            {t.inService ? (
              <>
                <div className={`ht-pct ${st.level === 'FULL' ? 'c-RED' : st.level === 'HIGH' ? 'c-YELLOW' : ''}`}>{st.pct.toFixed(0)}%</div>
                <div className="small muted">{tt("{0} / {1} тн", tn(st.factKg), tn(t.capacityKg))}</div>
                <div className="small">{tt("бўш {0} тн", tn(st.freeKg))}</div>
                <div className="small muted">{measured ? tt("ўлчов {0}", hm(measured)) : stale ? tt("тахминий, ўлчов {0}", hm(stale)) : tt("тахминий")}</div>
              </>
            ) : (
              <>
                <div className="ht-pct muted">{tt("таъмирда")}</div>
                <div className="small muted">{tt("сиғимга қўшилмайди")}</div>
              </>
            )}
          </div>
        ))}
      </div>
      <p className="muted small">{tt("Қизил чизиқ — технологик (ўлик) қолдиқ. Охирги 36 соатда ўлчанган резервуар ўлчов бўйича, қолганлари марка қолдиғидан сиғимга мутаносиб (тахминий) кўрсатилади.")}</p>

      <div className="grid two">
        <div className="card">
          <h2>{tt("Слив учун жой")}</h2>
          {incoming.length === 0 ? <p className="small muted">{tt("Бу аэропортга йўлда ёки тушириш кутаётган вагон йўқ.")}</p> : (
            <div className="scroll">
              <table className="t">
                <thead><tr><th>{tt("Вагон")}</th><th>{tt("Марка")}</th><th>{tt("Қабул қилиш")}</th><th className="n">{tt("Енакл, тн")}</th><th>{tt("Ҳолат")}</th></tr></thead>
                <tbody>
                  {incoming.map((w) => {
                    const to = suggestion.get(w.id);
                    return (
                      <tr key={w.id}>
                        <td>{w.number}</td><td>{gname(w.gradeId)}</td>
                        <td>{to ? <b>{to}</b> : <span className="c-RED">{tt("жой етмайди")}</span>}</td>
                        <td className="n">{(w.kg / 1000).toFixed(1)}</td>
                        <td>{w.status === 'IN_TRANSIT' ? tt("йўлда, {0}", w.eta) : tt("етиб келди")}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          <p className="small muted">{tt("Таклиф: аввал келадиган вагон шу маркадаги энг кўп бўш жойли резервуарга. Якуний қарорни оператор ўлчовдан кейин қабул қилади.")}</p>
        </div>
        <div className="grid">
          {summaries.map((x) => (
            <div key={x.g} className="card">
              <h2><i className="gdot" style={{ background: gcolor(x.g) }} />{tt("{0} бўйича", tt(x.name))}</h2>
              <div>{tt("Эксплуатацион сиғим:")}{' '}<b>{tt("{0} тн", tn(x.usable))}</b></div>
              <div>{tt("Фактик қолдиқ:")}{' '}<b>{tt("{0} тн", tn(x.fact))}</b></div>
              <div>{tt("Бўш жой:")}{' '}<b className={x.free < x.transit ? 'c-YELLOW' : ''}>{tt("{0} тн", tn(x.free))}</b></div>
              <div>{tt("Йўлда келаётган:")}{' '}<b>{tt("{0} тн", tn(x.transit))}</b></div>
              {x.transit > x.free && <div className="alert YELLOW" style={{ marginTop: 8 }}>{tt("Тушириш учун {0} тн жой етмайди", tn(x.transit - x.free))}</div>}
            </div>
          ))}
        </div>
      </div>
      <p className="muted small">{tt("Бўш жой = Резервуар сиғими − Технологик қолдиқ − Фактик қолдиқ (таъмирдаги резервуарлар ҳисобга кирмайди).")}</p>

      <h2 style={{ marginTop: 18 }}>{tt("Инвентаризация — {0}", day.split('-').reverse().join('.'))}</h2>
      <div className="grid two">
        {inv.map(({ g, tanks: rows, result: r }) => (
          <div key={g} className="card">
            <h2>{gname(g)}</h2>
            <table className="t">
              <thead><tr><th>{tt("Резервуар")}</th><th className="n">{tt("Тех. қолдиқ, кг")}</th><th className="n">{tt("Ўлчов, кг")}</th><th>{tt("Вақт")}</th></tr></thead>
              <tbody>
                {rows.map((t) => (
                  <tr key={t.tankId}><td>{t.code}</td><td className="n">{kgf(t.techKg)}</td>
                    <td className="n">{t.measuredKg === null ? <span className="c-RED">{tt("ўлчанмаган")}</span> : kgf(t.measuredKg)}</td>
                    <td>{t.at ? hm(t.at) : '—'}</td></tr>
                ))}
              </tbody>
            </table>
            {!r.complete ? (
              <p className="small muted">{tt("Солиштириш учун шу кунда барча ишлаётган резервуарлар ўлчаниши керак. Ўлчанмаган: {0}.", r.missing.join(', '))}</p>
            ) : (
              <>
                <div className="scroll"><table className="t" style={{ marginTop: 8 }}>
                  <tbody>
                    <tr><td>{tt("Ўлчов бўйича (жами − тех. қолдиқ)")}</td><td className="n">{kgf(r.physicalKg)} − {kgf(r.techKg)} = <b>{kgf(r.measuredBookKg)}</b></td></tr>
                    <tr><td>{tt("Ҳисоб бўйича (кун охирига)")}</td><td className="n"><b>{kgf(r.bookKg)}</b></td></tr>
                    <tr><td>{tt("Фарқ")}</td><td className={`n ${r.diffKg < 0 ? 'c-RED' : r.diffKg > 0 ? 'c-YELLOW' : 'c-GREEN'}`}><b>{tt("{0}{1} кг ({2}{3}%)", r.diffKg > 0 ? '+' : '', kgf(r.diffKg), r.diffPct > 0 ? '+' : '', r.diffPct)}</b></td></tr>
                  </tbody>
                </table></div>
                {r.type && canMeasure && (
                  <form action={createInventoryAct} className="form" style={{ gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', marginTop: 8 }}>
                    <input type="hidden" name="_back" value={back} />
                    <input type="hidden" name="airportId" value={airportId} />
                    <input type="hidden" name="gradeId" value={g} />
                    <input type="hidden" name="day" value={day} />
                    <label className="f">{tt("Акт рақами")}<input name="docNo" required placeholder={tt("ИНВ-…")} /></label>
                    <label className="f">{tt("Мулк эгаси")}<select name="ownerId" defaultValue={company}>{owners.map((o) => <option key={o.id} value={o.id}>{tt(o.name)}</option>)}</select></label>
                    <label className="f">&nbsp;<button className="btn primary" style={{ whiteSpace: 'normal' }}>{r.type === 'INVENTORY_SHORTAGE' ? tt("Камомад акти") : tt("Ортиқча акти")}</button></label>
                  </form>
                )}
                {!r.type && <p className="small c-GREEN">{tt("Ҳисоб ва ўлчов мос.")}</p>}
              </>
            )}
          </div>
        ))}
      </div>
      <p className="muted small">{tt("Акт кун охирига «Инвентаризация ортиқча / камомад» операцияси сифатида ёзилади ва аэропорт раҳбари тасдиқлашига юборилади. Ҳисоб қолдиғи технологик қолдиқсиз юритилади, шунинг учун ўлчовдан технологик қолдиқ айирилади.")}</p>

      <div className="grid two" style={{ marginTop: 12 }}>
        {canMeasure && (
          <div className="card">
            <h2>{tt("Ўлчов киритиш")}</h2>
            <form action={addMeasurement} className="form" style={{ gridTemplateColumns: '1fr 1fr 1fr' }}>
              <input type="hidden" name="_back" value={back} />
              <label className="f">{tt("Резервуар")}<select name="tankId" required>{tanks.filter((t) => t.inService).map((t) => <option key={t.id} value={t.id}>{t.code} · {gname(t.gradeId)}{calOf(t.id) ? tt(" · калибровка") : ''}</option>)}</select></label>
              <label className="f">{tt("Сана ва вақт")}<input type="datetime-local" name="at" required defaultValue={new Date(Date.now() + 5 * 3600_000).toISOString().slice(0, 16)} /></label>
              <label className="f">{tt("Сатҳ, мм")}<input name="levelMm" inputMode="numeric" /></label>
              <label className="f">{tt("Ҳажм, литр")}<input name="volumeL" inputMode="numeric" placeholder={tt("калибровкадан")} /></label>
              <label className="f">{tt("Зичлик, кг/м³")}<input name="density" inputMode="decimal" required placeholder="796.4" /></label>
              <label className="f">{tt("Ҳарорат, °C")}<input name="temperature" inputMode="decimal" required /></label>
              <label className="f wide">{tt("Изоҳ")}<input name="note" /></label>
              <label className="f">&nbsp;<button className="btn primary">{tt("Сақлаш")}</button></label>
            </form>
            <p className="small muted">{tt("Масса = ҳажм × зичлик, 1 кг аниқликда. Калибровка жадвали бор резервуарда сатҳни киритинг — ҳажм жадвалдан ҳисобланади (ҳажм ҳам киритилса, фарқ 0,5% дан ошмаслиги керак). Жадвал бўлмаса — ҳажмни киритинг.")}</p>
          </div>
        )}
        <div className="card">
          <h2>{tt("Охирги ўлчовлар")}</h2>
          {meas.recent.length === 0 ? <p className="small muted">{tt("Ўлчов ҳали киритилмаган.")}</p> : (
            <div className="scroll"><table className="t">
              <thead><tr><th>{tt("Вақт")}</th><th>{tt("Резервуар")}</th><th className="n">{tt("Ҳажм, л")}</th><th className="n">{tt("Зичлик")}</th><th className="n">°C</th><th className="n">{tt("Масса, кг")}</th></tr></thead>
              <tbody>
                {meas.recent.map((m) => (
                  <tr key={m.id}><td>{hm(m.at)}</td><td>{tanks.find((t) => t.id === m.tankId)?.code}</td><td className="n">{kgf(m.volumeL)}</td>
                    <td className="n">{Number(m.densityKgM3).toFixed(1)}</td><td className="n">{Number(m.temperatureC).toFixed(1)}</td><td className="n">{kgf(m.massKg)}</td></tr>
                ))}
              </tbody>
            </table></div>
          )}
        </div>
      </div>

      <div className="card" style={{ marginTop: 12 }}>
        <h2>{tt("Калибровка жадваллари")}</h2>
        <table className="t">
          <thead><tr><th>{tt("Резервуар")}</th><th>{tt("Марка")}</th><th className="n">{tt("Номинал, м³")}</th><th>{tt("Жадвал")}</th><th /></tr></thead>
          <tbody>
            {tanks.map((t) => {
              const c = calOf(t.id);
              return (
                <tr key={t.id}>
                  <td>{t.code}</td><td>{gname(t.gradeId)}</td><td className="n">{kgf(t.capacityM3)}</td>
                  <td>{c ? tt("{0} нуқта · {1}–{2} мм · {3} л гача", c._count, c._min.levelMm ?? 0, kgf(c._max.levelMm ?? 0), kgf(c._max.volumeL ?? 0)) : <span className="muted">{tt("йўқ — ҳажм қўлда киритилади")}</span>}</td>
                  <td><div className="row-flex">
                    <a className="btn" href={`/api/tanks/calibration?tank=${t.id}`}>{c ? tt("Юклаб олиш") : tt("Шаблон")}</a>
                    {canCalibrate && (
                      <form action={uploadCalibration} className="row-flex">
                        <input type="hidden" name="_back" value={back} />
                        <input type="hidden" name="tankId" value={t.id} />
                        <input type="file" name="file" accept=".xlsx" required style={{ width: 210 }} />
                        <button className="btn">{c ? tt("Алмаштириш") : tt("Юклаш")}</button>
                      </form>
                    )}
                  </div></td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <p className="small muted">{tt("Жадвал Excel'да: A устун — сатҳ (мм), B устун — ҳажм (л), 1-қатор сарлавҳа. Юклаганда бутун жадвал алмаштирилади ва аудитда қайд этилади. Оралиқ қийматлар чизиқли ҳисобланади.")}</p>
      </div>
    </>
  );
}
