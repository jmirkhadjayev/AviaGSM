'use client';
import { useActionState, useMemo, useState } from 'react';
import { createOperation, type OpFormState } from './actions';
import { useTT } from '@/lib/i18n/client';

type Opt = { id: number; name: string };
type TankOpt = { id: number; name: string; gradeId: number | null };
type WagonOpt = { id: number; name: string; gradeId: number };

export interface OpFormProps {
  airportId: number;
  defaultAt: string;
  grades: Opt[];
  owners: Opt[];
  airlines: Opt[];
  airports: Opt[];
  tanks: TankOpt[];
  wagons: WagonOpt[];
  balances: Record<string, number>; // `${gradeId}:${ownerId}` -> kg
  supplyDays: number | null;
}

const TYPES: [string, string][] = [
  ['REFUEL', 'Заправка (чиқим)'], ['DRAIN', 'Слив (кирим)'], ['TRANSFER_OUT', 'Переброска — кетди'], ['TRANSFER_IN', 'Переброска — келди'],
  ['LOAN_OUT', 'Қарзга бериш'], ['LOAN_RETURN_IN', 'Қарз қайтарилди'], ['NATURAL_LOSS', 'Табиий камайиш'],
  ['INVENTORY_SURPLUS', 'Инвентаризация: ортиқча'], ['INVENTORY_SHORTAGE', 'Инвентаризация: камомад'],
];
const IN = new Set(['DRAIN', 'TRANSFER_IN', 'LOAN_RETURN_IN', 'INVENTORY_SURPLUS']);

export default function OpForm(p: OpFormProps) {
  const tt = useTT();
  const [state, action, pending] = useActionState<OpFormState, FormData>(createOperation, {});
  const [type, setType] = useState('REFUEL');
  const [gradeId, setGrade] = useState(p.grades.find((g) => g.name === 'Jet A-1')?.id ?? p.grades[0]?.id);
  const [ownerId, setOwner] = useState(p.owners[0]?.id);
  const [vol, setVol] = useState('');
  const [dens, setDens] = useState('');
  const [massDirect, setMassDirect] = useState('');

  const mass = useMemo(() => {
    if (!vol && type !== 'REFUEL' && type !== 'DRAIN') return Number(massDirect) || 0;
    const v = Number(vol), d = Number(dens.replace(',', '.'));
    return v > 0 && d > 0 ? Math.round((v * d) / 1000) : 0;
  }, [type, vol, dens, massDirect]);

  const before = p.balances[`${gradeId}:${ownerId}`] ?? 0;
  const after = before + (IN.has(type) ? mass : -mass);
  const fmt = (n: number) => n.toLocaleString('ru-RU');
  const gradeName = p.grades.find((g) => g.id === gradeId)?.name;
  const ownerName = p.owners.find((o) => o.id === ownerId)?.name;

  return (
    <form action={action} className="card">
      <h2>{tt("Янги операция")}</h2>
      {state.error && <div className="err">{state.error}</div>}
      {state.ok && <div className="ok">{state.ok}</div>}
      <input type="hidden" name="airportId" value={p.airportId} />
      <div className="form">
        <label className="f">{tt("Сана ва вақт")}<input type="datetime-local" name="at" defaultValue={p.defaultAt} required /></label>
        <label className="f">{tt("Операция тури")}<select name="type" value={type} onChange={(e) => setType(e.target.value)}>{TYPES.map(([v, l]) => <option key={v} value={v}>{tt(l)}</option>)}</select>
        </label>
        <label className="f">{tt("Ҳужжат / ордер рақами")}<input name="docNo" placeholder="FG-2026-04512" /></label>
        {type === 'REFUEL' && (
          <label className="f">{tt("Авиакомпания")}<select name="airlineId" required defaultValue=""><option value="" disabled>{tt("— танланг —")}</option>{p.airlines.map((a) => <option key={a.id} value={a.id}>{tt(a.name)}</option>)}</select>
          </label>
        )}
        {type.startsWith('TRANSFER') && (
          <label className="f">{type === 'TRANSFER_OUT' ? tt("Қаерга") : tt("Қаердан")}
            <select name="counterAirportId" required defaultValue=""><option value="" disabled>{tt("— аэропорт —")}</option>{p.airports.filter((a) => a.id !== p.airportId).map((a) => <option key={a.id} value={a.id}>{tt(a.name)}</option>)}</select>
          </label>
        )}
        {type.startsWith('LOAN') && (
          <label className="f">{tt("Контрагент (мулк эгаси)")}<select name="counterOwnerId" required defaultValue=""><option value="" disabled>{tt("— танланг —")}</option>{p.owners.filter((o) => o.id !== ownerId).map((o) => <option key={o.id} value={o.id}>{tt(o.name)}</option>)}</select>
          </label>
        )}
        {type === 'DRAIN' && (
          <label className="f">{tt("Вагон (келган)")}<select name="wagonId" defaultValue=""><option value="">{tt("— вагонсиз —")}</option>{p.wagons.filter((w) => w.gradeId === gradeId).map((w) => <option key={w.id} value={w.id}>{tt(w.name)}</option>)}</select>
          </label>
        )}

        <label className="f">{tt("Ёқилғи маркаси")}<select name="gradeId" value={gradeId} onChange={(e) => setGrade(Number(e.target.value))}>{p.grades.map((g) => <option key={g.id} value={g.id}>{tt(g.name)}</option>)}</select>
        </label>
        <label className="f">{tt("Мулк эгаси (кимнинг ёқилғиси)")}<select name="ownerId" value={ownerId} onChange={(e) => setOwner(Number(e.target.value))}>{p.owners.map((o) => <option key={o.id} value={o.id}>{tt(o.name)}</option>)}</select>
        </label>
        <label className="f">{tt("Резервуар")}<select name="tankId">{p.tanks.filter((t) => t.gradeId === gradeId).map((t) => <option key={t.id} value={t.id}>{tt(t.name)}</option>)}</select>
        </label>
        {type === 'REFUEL' ? <label className="f">{tt("ВС тури / борт")}<input name="aircraft" placeholder="A-320 / UK32021" /></label> : <span />}

        <label className="f">{tt("Ҳажм, литр")}<input name="volumeL" inputMode="numeric" value={vol} onChange={(e) => setVol(e.target.value.replace(/[^\d]/g, ''))} placeholder="12500" /></label>
        <label className="f">{tt("Зичлик, кг/м³")}<input name="density" inputMode="decimal" value={dens} onChange={(e) => setDens(e.target.value)} placeholder="796.4" /></label>
        <label className="f">{tt("Ҳарорат, °C")}<input name="temperature" inputMode="decimal" placeholder="+4.0" /></label>
        {!vol && type !== 'REFUEL' && type !== 'DRAIN' ? (
          <label className="f">{tt("Масса, кг (акт бўйича)")}<input name="massKg" inputMode="numeric" value={massDirect} onChange={(e) => setMassDirect(e.target.value.replace(/[^\d]/g, ''))} />
          </label>
        ) : (
          <label className="f">{tt("Масса, кг (автоматик)")}<input readOnly value={mass ? fmt(mass) : ''} /></label>
        )}
        <div className="hint">{tt("Масса тизимда ҳисобланади: ҳажм × зичлик, 1 кг аниқликда. Ҳисоботларда тоннага ўгирилади: {0} тн.", (mass / 1000).toFixed(3))}</div>
      </div>

      <div className="row-flex" style={{ marginTop: 14, justifyContent: 'space-between' }}>
        <div className="card" style={{ padding: '10px 14px' }}>
          <b>{tt("{0} қолдиғи ({1})", gradeName, ownerName)}</b>
          <div>{tt("Ҳозир:")}{' '}<b>{tt("{0} кг", fmt(before))}</b>{' '}{tt("→ сақлангач:")}{' '}<b className={after < 0 ? 'neg' : ''}>{tt("{0} кг", fmt(after))}</b></div>
          {p.supplyDays !== null && <div className="small muted">{tt("Аэропорт таъминланганлиги:")}{' '}<b className={p.supplyDays < 5 ? 'c-RED' : p.supplyDays <= 7 ? 'c-YELLOW' : 'c-GREEN'}>{tt("{0} кун", p.supplyDays.toFixed(1))}</b></div>}
        </div>
        <div className="row-flex">
          <button className="btn" type="reset" onClick={() => { setVol(''); setDens(''); setMassDirect(''); }}>{tt("Бекор қилиш")}</button>
          <button className="btn" name="mode" value="draft" disabled={pending}>{tt("Қоралама")}</button>
          <button className="btn primary" name="mode" value="send" disabled={pending}>{tt("Сақлаш ва тасдиқлашга юбориш")}</button>
        </div>
      </div>
    </form>
  );
}
