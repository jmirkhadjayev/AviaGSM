// Yadro testlari: TZ maketlaridagi raqamlar bilan tekshiriladi. Ishga tushirish: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { massKg, densityAtTemp } from './mass.ts';
import { dailyRows, totalRow, freeSpaceKg, type MovementOp } from './balance.ts';
import { supplyDays, supplyLevel } from './supply.ts';
import { calcCost, profitability, type CostRates } from './cost.ts';
import { expectedArrival, acceptanceDiff, delayDays } from './wagon.ts';
import { base32Encode, base32Decode, hotp, totp, verifyTotp, newTotpSecret } from './totp.ts';

test('TOTP: RFC 4226/6238 test vektorlari', () => {
  const key = Buffer.from('12345678901234567890');
  assert.equal(hotp(key, 0), '755224'); // RFC 4226 ilova D
  assert.equal(hotp(key, 9), '520489');
  const b32 = base32Encode(key);
  assert.equal(b32, 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ');
  assert.deepEqual(base32Decode(b32), key);
  assert.equal(totp(b32, 59_000, 8), '94287082'); // RFC 6238, T=59
  assert.equal(totp(b32, 1_111_111_109_000, 8), '07081804');
  const now = 1_765_700_000_000;
  assert.equal(verifyTotp(b32, totp(b32, now), now), true);
  assert.equal(verifyTotp(b32, totp(b32, now - 30_000), now), true); // ±30 s
  assert.equal(verifyTotp(b32, totp(b32, now - 90_000), now), false);
  assert.equal(verifyTotp(b32, '12a456', now), false);
  assert.equal(newTotpSecret().length, 32);
});

test('massa: 12 500 L x 796.4 = 9 955 kg (2-rasm)', () => {
  assert.equal(massKg(12500, 796.4), 9955);
  assert.throws(() => massKg(100, 1000));
  assert.equal(densityAtTemp(800, 15), 800);
  assert.equal(densityAtTemp(800, 25), 793);
});

test('moddiy hisobot: Farg\'ona TS-1, 1–3 dekabr (8-rasm)', () => {
  const ops: MovementOp[] = [
    { day: '2026-12-01', type: 'DRAIN', massKg: 54700 },
    { day: '2026-12-01', type: 'REFUEL', massKg: 18210, airlineKey: 'Centrum Air' },
    { day: '2026-12-01', type: 'REFUEL', massKg: 22940, airlineKey: 'Uzbekistan Airways' },
    { day: '2026-12-01', type: 'NATURAL_LOSS', massKg: 35 },
    { day: '2026-12-02', type: 'LOAN_RETURN_IN', massKg: 6000 },
    { day: '2026-12-02', type: 'REFUEL', massKg: 17860, airlineKey: 'Centrum Air' },
    { day: '2026-12-02', type: 'REFUEL', massKg: 23100, airlineKey: 'Uzbekistan Airways' },
    { day: '2026-12-02', type: 'REFUEL', massKg: 9450, airlineKey: 'Аэрофлот' },
    { day: '2026-12-02', type: 'NATURAL_LOSS', massKg: 33 },
    { day: '2026-12-03', type: 'REFUEL', massKg: 18020, airlineKey: 'Centrum Air' },
    { day: '2026-12-03', type: 'REFUEL', massKg: 22760, airlineKey: 'Uzbekistan Airways' },
    { day: '2026-12-03', type: 'TRANSFER_OUT', massKg: 40000 },
    { day: '2026-12-03', type: 'NATURAL_LOSS', massKg: 31 },
  ];
  const rows = dailyRows(212400, ops, '2026-12-01', '2026-12-03');
  assert.deepEqual(rows.map((r) => [r.start, r.end]), [[212400, 225915], [225915, 181472], [181472, 100661]]);
  const t = totalRow(rows)!;
  assert.equal(t.start, 212400);
  assert.equal(t.end, 100661);
  assert.equal(t.refuelByAirline['Centrum Air'], 54090);
  assert.equal(t.refuelByAirline['Uzbekistan Airways'], 68800);
  assert.equal(t.naturalLoss, 99);
  // Balans tenglamasi jami qatorda ham bajariladi (4-tuzatish)
  assert.equal(t.start + t.drain + t.loanReturn - t.refuelTotal - t.transferOut - t.naturalLoss, t.end);
});

test('kun boshi = oldingi kun oxiri (davr o\'rtasidan boshlansa ham)', () => {
  const ops: MovementOp[] = [
    { day: '2026-12-01', type: 'DRAIN', massKg: 1000 },
    { day: '2026-12-02', type: 'REFUEL', massKg: 300 },
  ];
  const [r] = dailyRows(500, ops, '2026-12-02', '2026-12-02');
  assert.equal(r.start, 1500);
  assert.equal(r.end, 1200);
});

test('bo\'sh joy: ta\'mirdagi rezervuar sig\'imga qo\'shilmaydi (3-rasm)', () => {
  const tanks = [
    { capacityKg: 800_000, techKg: 40_000, inService: true },
    { capacityKg: 800_000, techKg: 40_000, inService: true },
    { capacityKg: 800_000, techKg: 40_000, inService: false },
  ];
  assert.equal(freeSpaceKg(tanks, 1_400_000), 120_000);
});

test('ta\'minlanganlik: zaxira va texnologik qoldiq ayiriladi (4-rasm, 6-tuzatish)', () => {
  const tas = supplyDays({ totalKg: 9_820_000, reservedKg: 0, consumption30dKg: 1_034_000 * 30 });
  assert.equal(tas.days!.toFixed(1), '9.5');
  assert.equal(tas.level, 'GREEN');
  const fer = supplyDays({ totalKg: 180_000, reservedKg: 0, consumption30dKg: 50_000 * 30 });
  assert.equal(fer.days!.toFixed(1), '3.6');
  assert.equal(fer.level, 'RED');
  // qoldiq texnologik qoldiqsiz: faqat Hukumat/MO zaxirasi ayiriladi
  const withReserve = supplyDays({ totalKg: 900_000, reservedKg: 300_000, consumption30dKg: 100_000 * 30 });
  assert.equal(withReserve.usableKg, 600_000);
  assert.equal(withReserve.days, 6);
  assert.equal(withReserve.level, 'YELLOW');
  assert.equal(supplyLevel(null), 'NONE');
});

const rates: CostRates = {
  usdRate: 12300, vatPct: 12, birja: 1.5, station: 2.5, im74: 4.5, im40: 5.0,
  exciseUzs: 321000, extraDutyPct: 5, extraDutyMinUsd: 90,
};

test('aksiz: 321 000 ÷ 12 300 = 26.10 $ (1-tuzatish)', () => {
  const r = calcCost({ kind: 'IMPORT_USD', price: 780, priceWithVat: false, railUsd: 23, hasSt1: true, rates });
  assert.equal(r.lines.find((l) => l.key === 'excise')!.usd, 26.1);
});

test('tannarx: Import-07 Jet A-1 Toshkent — prognoz 842.60, fakt 844.40 (7-rasm)', () => {
  const forecast = calcCost({ kind: 'IMPORT_USD', price: 780, priceWithVat: false, railUsd: 23, hasSt1: true, rates });
  const fact = calcCost({ kind: 'IMPORT_USD', price: 780, priceWithVat: false, railUsd: 24.8, hasSt1: true, rates });
  assert.equal(forecast.totalUsd, 842.6);
  assert.equal(forecast.totalUzs, 10_363_980);
  assert.equal(fact.totalUsd, 844.4);
  assert.equal(fact.totalUzs, 10_386_120);
  const p = profitability(905, fact.totalUsd);
  assert.equal(p.marginPct, 6.7);
  assert.equal(p.markupPct, 7.2);
  assert.equal(p.level, 'GREEN');
});

test('tannarx: mahalliy narx QQSsiz va T/Y bilan (2–3-tuzatish)', () => {
  const r = calcCost({ kind: 'LOCAL', price: 10_000_000, priceWithVat: true, railUsd: 20, hasSt1: false, rates });
  assert.equal(r.lines[0].usd, 725.9); // 10 000 000 ÷ 1.12 ÷ 12 300
  assert.equal(r.lines.find((l) => l.key === 'rail')!.usd, 20);
  assert.equal(r.lines.find((l) => l.key === 'excise')!.usd, 0);
  assert.equal(r.lines.find((l) => l.key === 'extraDuty')!.usd, 0);
  assert.equal(r.totalUsd, 749.9);
});

test('tannarx: ST-1 yo\'q -> qo\'shimcha boj qo\'llanadi', () => {
  const r = calcCost({ kind: 'IMPORT_USD', price: 780, priceWithVat: false, railUsd: 23, hasSt1: false, rates });
  assert.equal(r.lines.find((l) => l.key === 'extraDuty')!.usd, 90);
});

test('vagon: ETA, kechikish, qabuldagi farq (6-rasm)', () => {
  assert.equal(expectedArrival('2026-12-09', 4), '2026-12-14');
  assert.equal(delayDays('2026-12-14', '2026-12-16'), 2);
  assert.equal(delayDays('2026-12-14', '2026-12-13'), 0);
  const d = acceptanceDiff(59800, 59640);
  assert.equal(d.lossKg, 160);
  assert.equal(d.lossPct, 0.27);
  assert.equal(d.withinNorm, true);
});

test('Inventarizatsiya: o\'lchov − texnologik qoldiq − hisob = farq', async () => {
  const { inventoryCheck } = await import('./inventory.ts');
  // Toshkent Jet A-1: Р-5, Р-6 (har biri tex. 40 t), hisob 1 400 000 kg
  const tanks = [
    { tankId: 5, code: 'Р-5', techKg: 40_000, measuredKg: 740_000 },
    { tankId: 6, code: 'Р-6', techKg: 40_000, measuredKg: 739_580 },
  ];
  const r = inventoryCheck(tanks, 1_400_000);
  assert.ok(r.complete);
  if (!r.complete) return;
  assert.equal(r.physicalKg, 1_479_580);
  assert.equal(r.measuredBookKg, 1_399_580);
  assert.equal(r.diffKg, -420);
  assert.equal(r.diffPct, -0.03);
  assert.equal(r.type, 'INVENTORY_SHORTAGE');
  // Bitta rezervuar o'lchanmagan bo'lsa — natija yo'q
  const p = inventoryCheck([tanks[0], { ...tanks[1], measuredKg: null }], 1_400_000);
  assert.deepEqual(p, { complete: false, missing: ['Р-6'] });
  const eq = inventoryCheck(tanks, 1_399_580);
  assert.ok(eq.complete && eq.type === null && eq.diffKg === 0);
});

test('Telegram: rol va aeroport bo\'yicha qabul qiluvchilar', async () => {
  const { alertRecipients, alertKind } = await import('./notify.ts');
  const u = (id: number, role: string, airportId: number | null, chat: string | null = String(id), active = true) => ({ id, role, airportId, chat, active }) as never;
  const users = [
    u(1, 'ADMIN', null), u(2, 'MANAGEMENT', null), u(3, 'LOGISTICS', null), u(4, 'COMMERCE', null),
    u(5, 'AIRPORT_HEAD', 10), u(6, 'AIRPORT_HEAD', 11), u(7, 'OPERATOR', 10), u(8, 'ACCOUNTANT', 10),
    u(9, 'MANAGEMENT', null, null), u(10, 'LOGISTICS', null, '99', false),
  ];
  const ids = (k: string, ap: number | null) => alertRecipients(alertKind(k), ap, users).map((x) => x.id);
  assert.deepEqual(ids('supply:FEG:2026-12-14', 10), [1, 2, 3, 5]); // chat'siz va bloklangan — yo'q; boshqa aeroport rahbari — yo'q
  assert.deepEqual(ids('space:10:1:2026-12-14', 10), [3, 5, 7]);
  assert.deepEqual(ids('late:55', 11), [3, 6]);
  assert.deepEqual(ids('margin:3', null), [2, 4]); // aeroportsiz: aeroport rollari olmaydi
  assert.deepEqual(ids('approve:10:2026-12-13', 10), [5]);
});

test('Kalibrovka: tekshirish va sath -> hajm interpolyatsiyasi', async () => {
  const { validateCalibration, levelToVolume, volumeDeviationPct } = await import('./calibration.ts');
  assert.deepEqual(validateCalibration([{ levelMm: 0, volumeL: 0 }]), { ok: false, error: 'few' });
  assert.equal((validateCalibration([{ levelMm: 0, volumeL: 0 }, { levelMm: 0, volumeL: 5 }]) as { error: string }).error, 'dupLevel');
  assert.equal((validateCalibration([{ levelMm: 0, volumeL: 10 }, { levelMm: 100, volumeL: 10 }]) as { error: string }).error, 'notIncreasing');
  assert.equal((validateCalibration([{ levelMm: -1, volumeL: 0 }, { levelMm: 100, volumeL: 10 }]) as { error: string }).error, 'value');
  const v = validateCalibration([{ levelMm: 1000, volumeL: 81_000 }, { levelMm: 0, volumeL: 0 }, { levelMm: 500, volumeL: 39_500 }]);
  assert.ok(v.ok);
  const pts = v.ok ? v.points : [];
  assert.deepEqual(pts.map((p) => p.levelMm), [0, 500, 1000]); // tartiblandi
  assert.equal(levelToVolume(pts, 500), 39_500);
  assert.equal(levelToVolume(pts, 250), 19_750);
  assert.equal(levelToVolume(pts, 750), 60_250); // 39 500 + 41 500 / 2
  assert.equal(levelToVolume(pts, 1000), 81_000);
  assert.equal(levelToVolume(pts, 1001), null); // jadvaldan tashqari
  assert.equal(levelToVolume(pts, -1), null);
  assert.equal(Math.round(volumeDeviationPct(60_550, 60_250) * 100) / 100, 0.5);
});

test('Tuzatish: storno + yangi qiymatlar, massa qayta hisoblanadi', async () => {
  const { applyCorrection } = await import('./correction.ts');
  const refuel = { type: 'REFUEL', volumeL: 12_500, densityKgM3: 796.4, temperatureC: 4, massKg: 9955, ownerId: 1, airlineId: 2, docNo: 'FG-1', aircraft: 'A320' };
  const r = applyCorrection(refuel, { volumeL: 12_050 });
  assert.ok(r.ok);
  if (r.ok) { assert.equal(r.values.massKg, 9597); assert.deepEqual(r.changed, ['volumeL', 'massKg']); } // 12 050 x 796.4
  assert.deepEqual(applyCorrection(refuel, { volumeL: 12_500 }), { ok: false, error: 'noChange' });
  assert.deepEqual(applyCorrection(refuel, { airlineId: null }), { ok: false, error: 'airline' });
  assert.deepEqual(applyCorrection(refuel, { densityKgM3: 950 }), { ok: false, error: 'density' });
  assert.deepEqual(applyCorrection(refuel, { volumeL: null, massKg: 9000 }), { ok: false, error: 'volumeRequired' }); // zapravka hajmsiz bo'lmaydi
  const loss = { type: 'NATURAL_LOSS', volumeL: null, densityKgM3: null, temperatureC: null, massKg: 120, ownerId: 1, airlineId: null, docNo: 'A-7', aircraft: null };
  const l = applyCorrection(loss, { massKg: 95, ownerId: 3 });
  assert.ok(l.ok && l.values.massKg === 95 && l.values.ownerId === 3);
  assert.deepEqual(applyCorrection(loss, { massKg: 0 }), { ok: false, error: 'massRequired' });
});

test('Ta\'minot rejasi: tugash kuni, kerakli buyurtma, joy cheklovi', async () => {
  const { planSupply } = await import('./plan.ts');
  // Farg'ona kabi: 120 t ishlatsa bo'ladi, kuniga 50 t, yo'lda 2 vagon (60 t) 3-kuni, bo'sh joy 200 t
  const r = planSupply({ usableKg: 120_000, avgDailyKg: 50_000, freeKg: 200_000, transit: [{ day: 3, kg: 60_000 }, { day: 3, kg: 60_000 }], targetDays: 15, leadDays: 9, wagonKg: 60_000 });
  assert.equal(r.daysNow, 2.4);
  assert.equal(r.stockoutDay, 5); // 70, 20, 3-kun vagonlar: 90, 40, 5-kun: −10
  assert.equal(r.transitKg, 120_000);
  assert.equal(r.needKg, 50_000 * 24 - 120_000 - 120_000); // 960 t
  assert.equal(r.spaceAtArrivalKg, 200_000 + 50_000 * 9 - 120_000); // 530 t
  assert.equal(r.spaceLimited, true);
  assert.equal(r.orderKg, 530_000);
  assert.equal(r.wagons, 8); // 530 / 60 = 8.8 -> sig'adigan 8 vagon
  assert.equal(r.level, 'RED'); // yo'ldagi bilan ham buyurtma yetib kelguncha tugaydi
  const ok = planSupply({ usableKg: 900_000, avgDailyKg: 30_000, freeKg: 600_000, transit: [], targetDays: 15, leadDays: 9, wagonKg: 60_000 });
  assert.equal(ok.stockoutDay, 30);
  assert.equal(ok.needKg, 0);
  assert.equal(ok.level, 'GREEN');
  const order = planSupply({ usableKg: 400_000, avgDailyKg: 30_000, freeKg: 600_000, transit: [{ day: -2, kg: 60_000 }], targetDays: 15, leadDays: 9, wagonKg: 60_000 });
  assert.equal(order.needKg, 260_000); // 720 − 400 − 60
  assert.equal(order.wagons, 5); // 260 / 60 = 4.3 -> 5 vagon (joy yetadi)
  assert.equal(order.level, 'YELLOW');
  assert.equal(planSupply({ usableKg: 1, avgDailyKg: 0, freeKg: 0, transit: [], targetDays: 15, leadDays: 9, wagonKg: 60_000 }).level, 'NONE');
});

test('Operatsiya tekshiruvi (forma va Excel importi uchun umumiy)', async () => {
  const { checkOp } = await import('./opcheck.ts');
  const base = { type: 'REFUEL', volumeL: 12_500, density: 796.4, massKg: null, airlineId: 1, counterAirportId: null, counterOwnerId: null };
  assert.deepEqual(checkOp(base), { ok: true, mass: 9_955 });
  assert.deepEqual(checkOp({ ...base, airlineId: null }), { ok: false, error: 'airline' });
  assert.deepEqual(checkOp({ ...base, density: 950 }), { ok: false, error: 'density' });
  assert.deepEqual(checkOp({ ...base, volumeL: null }), { ok: false, error: 'volumeRequired' }); // zapravka hajmsiz bo'lmaydi
  assert.deepEqual(checkOp({ ...base, volumeL: 0 }), { ok: false, error: 'massPositive' });
  assert.deepEqual(checkOp({ ...base, type: 'XYZ' }), { ok: false, error: 'type' });
  const loss = { ...base, type: 'NATURAL_LOSS', volumeL: null, density: null, airlineId: null };
  assert.deepEqual(checkOp({ ...loss, massKg: 35 }), { ok: true, mass: 35 });
  assert.deepEqual(checkOp({ ...loss, massKg: null }), { ok: false, error: 'massRequired' });
  assert.deepEqual(checkOp({ ...loss, type: 'TRANSFER_OUT', massKg: 5_000 }), { ok: false, error: 'counterAirport' });
  assert.deepEqual(checkOp({ ...loss, type: 'LOAN_OUT', massKg: 5_000 }), { ok: false, error: 'counterOwner' });
});

test('Aviakompaniya: kod formati, takror nom va Excel importi rejasi', async () => {
  const { validAirlineCode, planAirlineImport, nameKey } = await import('./airline.ts');
  for (const c of ['HY', '6E', 'J2', 'UZB']) assert.ok(validAirlineCode(c), c);
  for (const c of ['H', '12', 'UZB1', 'Uzb', 'UZ B', 'U2B']) assert.ok(!validAirlineCode(c), c);
  assert.equal(nameKey('  Uzbekistan   AIRWAYS '), nameKey('uzbekistan airways'));
  const existing = [{ id: 1, code: 'HY', name: 'Uzbekistan Airways', active: true }, { id: 2, code: 'C6', name: 'Centrum Air', active: true }];
  const ok = planAirlineImport([
    { row: 2, code: 'HY', name: 'Uzbekistan Airways', active: true },
    { row: 3, code: 'C6', name: 'Centrum Air', active: false },
    { row: 4, code: 'KC', name: 'Air Astana', active: true },
  ], existing);
  assert.ok(ok.ok);
  if (ok.ok) { assert.equal(ok.same, 1); assert.equal(ok.update.length, 1); assert.equal(ok.create.length, 1); }
  const bad = planAirlineImport([
    { row: 2, code: 'UZB', name: 'uzbekistan airways', active: true }, // nom HY da bor
    { row: 3, code: 'KC', name: 'Air Astana', active: true },
    { row: 4, code: 'KC', name: 'Air Astana 2', active: true }, // kod takror
    { row: 5, code: 'XX1', name: 'Bad', active: true }, // format
  ], existing);
  assert.ok(!bad.ok);
  if (!bad.ok) assert.deepEqual(bad.errors.map((e) => [e.row, e.error]), [[2, 'nameTaken'], [4, 'dupCode'], [5, 'code']]);
});

test('Rezervuar zali: holat va vagon uchun rezervuar taklifi', async () => {
  const { tankState, suggestTanks } = await import('./tankhall.ts');
  const t = { id: 1, code: 'Р-1', gradeId: 1, inService: true, capacityKg: 2_340_000, techKg: 60_000, physicalKg: 2_210_000 };
  const st = tankState(t);
  assert.equal(st.factKg, 2_150_000);
  assert.equal(st.freeKg, 130_000);
  assert.equal(st.level, 'HIGH'); // 94,4%
  assert.equal(tankState({ ...t, inService: false }).freeKg, 0);
  assert.equal(tankState({ ...t, physicalKg: 2_400_000 }).freeKg, 0); // ortiqcha o'lchov — manfiy joy yo'q
  const tanks = [
    { ...t, freeKg: 130_000 },
    { ...t, id: 2, code: 'Р-2', freeKg: 270_000 },
    { ...t, id: 5, code: 'Р-5', gradeId: 3, capacityKg: 760_000, freeKg: 65_000 },
    { ...t, id: 6, code: 'Р-6', gradeId: 3, capacityKg: 760_000, freeKg: 55_000, inService: false },
  ];
  const s = suggestTanks(tanks, [
    { id: 10, number: 'A', gradeId: 1, kg: 56_000 }, // eng bo'sh: Р-2 (270 → 214)
    { id: 11, number: 'B', gradeId: 1, kg: 200_000 }, // Р-2 (214 → 14)
    { id: 12, number: 'C', gradeId: 1, kg: 120_000 }, // Р-1 (130)
    { id: 13, number: 'D', gradeId: 3, kg: 57_000 }, // Р-5 (65); Р-6 ta'mirda
    { id: 14, number: 'E', gradeId: 3, kg: 55_000 }, // joy yo'q
  ]);
  assert.deepEqual([...s.values()], ['Р-2', 'Р-2', 'Р-1', 'Р-5', null]);
});
