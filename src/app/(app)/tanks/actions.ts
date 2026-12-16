'use server';
import { prisma } from '@/lib/prisma';
import { requireSession, isScoped } from '@/lib/auth';
import { runForm } from '@/lib/action';
import { D, audit, monthClosed, today } from '@/lib/queries';
import { FormError, int, num, str, isDay, massErrorText } from '@/lib/form';
import { massKg } from '@/lib/domain/mass';
import { inventoryFor } from '@/lib/inventory';
import { getTT } from '@/lib/i18n/server';
import { volumeByLevel, parseCalibrationXlsx, calibrationOf } from '@/lib/calibration';
import { volumeDeviationPct, CALIBRATION_TOLERANCE_PCT } from '@/lib/domain/calibration';

const ROLES = ['ADMIN', 'OPERATOR', 'AIRPORT_HEAD'] as const;

/** Rezervuar o'lchovi: sath (ixtiyoriy), hajm, zichlik, harorat -> massa */
export async function addMeasurement(fd: FormData) {
  const tt = await getTT();
  const s = await requireSession([...ROLES]);
  return runForm(fd, '/tanks', async () => {
    const tank = await prisma.tank.findUnique({ where: { id: int(fd, 'tankId') ?? 0 } });
    if (!tank || (isScoped(s) && tank.airportId !== s.airportId)) throw new FormError(tt("Резервуар топилмади"));
    if (!tank.inService) throw new FormError(tt("Резервуар таъмирда"));
    const at = str(fd, 'at');
    if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(at)) throw new FormError(tt("Сана ва вақт нотўғри"));
    if (at.slice(0, 10) > today()) throw new FormError(tt("Келажак санага ўлчов киритиб бўлмайди"));
    const levelMm = int(fd, 'levelMm'), density = num(fd, 'density'), temp = num(fd, 'temperature');
    let volumeL = int(fd, 'volumeL');
    // Kalibrovka jadvali bo'lsa — hajm sath bo'yicha hisoblanadi; qo'lda kiritilgan hajm undan farq qilsa, xato (sath yoki hajm noto'g'ri)
    let calNote = '';
    if (levelMm !== null) {
      if (levelMm < 0) throw new FormError(tt("Сатҳ манфий бўлмайди"));
      const cal = await volumeByLevel(tank.id, levelMm, tt);
      if (cal) {
        if (volumeL !== null && volumeDeviationPct(volumeL, cal.volumeL) > CALIBRATION_TOLERANCE_PCT)
          throw new FormError(tt("Киритилган ҳажм {0} л калибровка бўйича {1} л дан {2}% фарқ қилади (рухсат {3}%). Сатҳ ёки ҳажмни текширинг, ёки ҳажм майдонини бўш қолдиринг", volumeL.toLocaleString('ru-RU'), cal.volumeL.toLocaleString('ru-RU'), volumeDeviationPct(volumeL, cal.volumeL).toFixed(2), CALIBRATION_TOLERANCE_PCT));
        volumeL = cal.volumeL;
        calNote = tt(" (сатҳ {0} мм → {1} л, калибровка)", levelMm.toLocaleString('ru-RU'), cal.volumeL.toLocaleString('ru-RU'));
      }
    }
    if (volumeL === null && levelMm !== null) throw new FormError(tt("Бу резервуарда калибровка жадвали йўқ — ҳажмни киритинг"));
    if (volumeL === null || volumeL < 0 || density === null || temp === null) throw new FormError(tt("Ҳажм, зичлик ва ҳароратни киритинг"));
    if (temp < -50 || temp > 60) throw new FormError(tt("Ҳарорат −50…+60 °C оралиғида бўлиши керак"));
    let mass: number;
    try { mass = massKg(volumeL, density); } catch (e) { throw new FormError(massErrorText(e, tt)); }
    if (mass > tank.capacityKg * 1.05) throw new FormError(tt("Масса резервуар сиғимидан катта ({0} тн). Ҳажмни текширинг", (tank.capacityKg / 1000).toLocaleString('ru-RU')));
    const row = await prisma.tankMeasurement.create({
      data: { tankId: tank.id, airportId: tank.airportId, at: new Date(at + ':00+05:00'), levelMm,
        volumeL, densityKgM3: density, temperatureC: temp, massKg: mass, createdById: s.uid, note: str(fd, 'note') || null },
    });
    await audit(s.uid, 'TankMeasurement', row.id, 'CREATE', row);
    return tt("{0}: {1} кг", tank.code, mass.toLocaleString('ru-RU')) + calNote;
  });
}

/**
 * Inventarizatsiya akti: tanlangan kun bo'yicha o'lchov va hisob qoldig'i farqi
 * INVENTORY_SURPLUS / INVENTORY_SHORTAGE operatsiyasi sifatida yoziladi (tasdiqlashga yuboriladi).
 */
export async function createInventoryAct(fd: FormData) {
  const tt = await getTT();
  const s = await requireSession([...ROLES]);
  return runForm(fd, '/tanks', async () => {
    const airportId = isScoped(s) ? s.airportId! : int(fd, 'airportId') ?? 0;
    const gradeId = int(fd, 'gradeId') ?? 0, ownerId = int(fd, 'ownerId') ?? 0, day = str(fd, 'day');
    const docNo = str(fd, 'docNo');
    if (!isDay(day)) throw new FormError(tt("Сана нотўғри"));
    if (!docNo) throw new FormError(tt("Акт рақамини киритинг"));
    if (!(await prisma.owner.findUnique({ where: { id: ownerId } }))) throw new FormError(tt("Мулк эгасини танланг"));
    if (await monthClosed(airportId, day)) throw new FormError(tt("Бу ой ёпилган"));
    const dayRow = await prisma.dayApproval.findUnique({ where: { airportId_day: { airportId, day: D(day) } } });
    if (dayRow?.status === 'APPROVED') throw new FormError(tt("Бу кун тасдиқланган. Акт учун аэропорт раҳбари кунни қайтариши керак"));
    const dup = await prisma.operation.findFirst({ where: { airportId, gradeId, day: D(day), type: { in: ['INVENTORY_SURPLUS', 'INVENTORY_SHORTAGE'] }, status: { notIn: ['RETURNED', 'CANCELLED'] } } });
    if (dup) throw new FormError(tt("Бу кун ва марка бўйича акт аллақачон бор ({0})", dup.docNo ?? '#' + dup.id));

    const inv = await inventoryFor(airportId, gradeId, day);
    if (!inv.result.complete) throw new FormError(tt("Ўлчанмаган резервуарлар: {0}", inv.result.missing.join(', ')));
    const r = inv.result;
    if (!r.type) throw new FormError(tt("Фарқ йўқ — акт керак эмас"));
    const op = await prisma.operation.create({
      data: {
        airportId, day: D(day), at: new Date(day + 'T23:59:00+05:00'), type: r.type, gradeId, ownerId,
        massKg: Math.abs(r.diffKg), status: 'SUBMITTED', createdById: s.uid, docNo,
        note: tt("Инвентаризация: ўлчов {0} кг − тех. {1} кг = {2} кг; ҳисоб {3} кг; фарқ {4} кг ({5}%)", r.physicalKg, r.techKg, r.measuredBookKg, r.bookKg, r.diffKg, r.diffPct),
      },
    });
    await prisma.dayApproval.upsert({
      where: { airportId_day: { airportId, day: D(day) } },
      create: { airportId, day: D(day), status: 'PENDING' }, update: { status: 'PENDING' },
    });
    await audit(s.uid, 'Operation', op.id, 'INVENTORY_ACT', { ...r, docNo, measurements: inv.tanks.map((t) => t.measurementId) });
    return tt("Акт {0}: {1} {2} кг тасдиқлашга юборилди", docNo, r.diffKg > 0 ? tt("ортиқча") : tt("камомад"), Math.abs(r.diffKg).toLocaleString('ru-RU'));
  });
}

/** Kalibrovka jadvalini yuklash (butun jadval almashtiriladi). Admin yoki shu aeroport rahbari. */
export async function uploadCalibration(fd: FormData) {
  const tt = await getTT();
  const s = await requireSession(['ADMIN', 'AIRPORT_HEAD']);
  return runForm(fd, '/tanks', async () => {
    const tank = await prisma.tank.findUnique({ where: { id: int(fd, 'tankId') ?? 0 } });
    if (!tank || (isScoped(s) && tank.airportId !== s.airportId)) throw new FormError(tt("Резервуар топилмади"));
    const file = fd.get('file');
    if (!(file instanceof File) || file.size === 0) throw new FormError(tt("Файл танланмаган"));
    if (file.size > 5 * 1024 * 1024) throw new FormError(tt("Файл 5 МБ дан катта"));
    const points = await parseCalibrationXlsx(Buffer.from(await file.arrayBuffer()), tt);
    const maxL = points[points.length - 1].volumeL;
    // Jadval oxiri nominal sig'imdan 10% dan ko'p farq qilsa — boshqa rezervuar jadvali bo'lishi mumkin
    if (Math.abs(maxL - tank.capacityM3 * 1000) > tank.capacityM3 * 100)
      throw new FormError(tt("Жадвалдаги энг катта ҳажм {0} л резервуар номинал сиғимидан ({1} м³) 10% дан кўп фарқ қилади — бошқа резервуар жадвали эмасми?", maxL.toLocaleString('ru-RU'), tank.capacityM3.toLocaleString('ru-RU')));
    const before = (await calibrationOf(tank.id)).length;
    await prisma.$transaction([
      prisma.tankCalibration.deleteMany({ where: { tankId: tank.id } }),
      prisma.tankCalibration.createMany({ data: points.map((p) => ({ tankId: tank.id, ...p })) }),
    ]);
    await audit(s.uid, 'TankCalibration', tank.id, 'REPLACE', { points: points.length, range: [points[0].levelMm, points[points.length - 1].levelMm], maxL, file: file.name }, { points: before });
    return tt("{0}: калибровка жадвали юкланди — {1} нуқта, {2}–{3} мм", tank.code, points.length, points[0].levelMm, points[points.length - 1].levelMm.toLocaleString('ru-RU'));
  });
}
