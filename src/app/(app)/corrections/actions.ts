'use server';
// Tasdiqlangan kundagi operatsiyani tuzatish: operator so'raydi -> aeroport rahbari tasdiqlaydi yoki rad etadi.
// Asl operatsiya o'chirilmaydi: CANCELLED (storno) bo'ladi, REPLACE bo'lsa yangi operatsiya yoziladi (correctsId bilan).
import { prisma } from '@/lib/prisma';
import { requireSession, isScoped } from '@/lib/auth';
import { can } from '@/lib/roles';
import { runForm } from '@/lib/action';
import { iso, audit, monthClosed, balances } from '@/lib/queries';
import { FormError, int, num, str } from '@/lib/form';
import { applyCorrection, type OpValues, type Proposed, type CorrectionError } from '@/lib/domain/correction';
import { getTT } from '@/lib/i18n/server';
import type { TT } from '@/lib/i18n/core';
import type { Operation } from '@prisma/client';

const opValues = (o: Operation): OpValues => ({
  type: o.type, volumeL: o.volumeL, densityKgM3: o.densityKgM3 === null ? null : Number(o.densityKgM3),
  temperatureC: o.temperatureC === null ? null : Number(o.temperatureC), massKg: o.massKg, ownerId: o.ownerId,
  airlineId: o.airlineId, docNo: o.docNo, aircraft: o.aircraft,
});

function correctionErrorText(e: CorrectionError, tt: TT): string {
  return {
    noChange: tt("Ҳеч нарса ўзгармаган — тузатиш учун қийматни ўзгартиринг"),
    volumeRequired: tt("Ҳажм (литр) ва зичликни киритинг — масса шулардан ҳисобланади"),
    massRequired: tt("Массани (кг) киритинг"),
    density: tt("Зичлик 700–900 кг/м³ оралиғида бўлиши керак"),
    airline: tt("Авиакомпанияни танланг"),
    owner: tt("Мулк эгасини танланг"),
  }[e];
}

/** Tuzatish mumkinligini tekshiradi: operatsiya tasdiqlangan, oy ochiq, foydalanuvchi o'sha aeroportda */
async function editableOp(id: number, s: Awaited<ReturnType<typeof requireSession>>, tt: TT) {
  const op = await prisma.operation.findUnique({ where: { id } });
  if (!op || (isScoped(s) && op.airportId !== s.airportId)) throw new FormError(tt("Операция топилмади"));
  if (op.status !== 'APPROVED') throw new FormError(tt("Фақат тасдиқланган операция тузатиш сўрови орқали ўзгаради. Тасдиқланмаганини операциялар саҳифасида ўчириб, қайта киритинг"));
  if (await monthClosed(op.airportId, iso(op.day))) throw new FormError(tt("Бу ой ёпилган — ўзгартириш мумкин эмас (фақат админ асос билан очади)"));
  return op;
}

export async function requestCorrection(fd: FormData) {
  const tt = await getTT();
  const s = await requireSession();
  return runForm(fd, '/corrections', async () => {
    if (!can.enterOps(s.role)) throw new FormError(tt("Ҳуқуқ йўқ"));
    const op = await editableOp(int(fd, 'operationId') ?? 0, s, tt);
    const kind = str(fd, 'kind') === 'CANCEL' ? 'CANCEL' : 'REPLACE';
    const reason = str(fd, 'reason');
    if (reason.length < 10) throw new FormError(tt("Сабабни батафсил ёзинг (камида 10 белги)"));
    const pending = await prisma.correctionRequest.findFirst({ where: { operationId: op.id, status: 'PENDING' } });
    if (pending) throw new FormError(tt("Бу операция бўйича кўриб чиқилмаган сўров бор (#{0})", pending.id));

    let proposed: Proposed | null = null;
    if (kind === 'REPLACE') {
      // Formada umuman bo'lmagan maydon — asl qiymati saqlanadi; bo'sh yuborilgan — tozalanadi
      const cur = opValues(op);
      const pick = <T,>(name: string, read: () => T, orig: T): T => (fd.has(name) ? read() : orig);
      proposed = {
        volumeL: pick('volumeL', () => int(fd, 'volumeL'), cur.volumeL),
        densityKgM3: pick('density', () => num(fd, 'density'), cur.densityKgM3),
        temperatureC: pick('temperature', () => num(fd, 'temperature'), cur.temperatureC),
        massKg: pick('massKg', () => int(fd, 'massKg') ?? 0, cur.massKg),
        ownerId: pick('ownerId', () => int(fd, 'ownerId') ?? 0, cur.ownerId),
        airlineId: pick('airlineId', () => int(fd, 'airlineId'), cur.airlineId),
        docNo: pick('docNo', () => str(fd, 'docNo') || null, cur.docNo),
        aircraft: pick('aircraft', () => str(fd, 'aircraft') || null, cur.aircraft),
      };
      const r = applyCorrection(opValues(op), proposed);
      if (!r.ok) throw new FormError(correctionErrorText(r.error, tt));
      if (!(await prisma.owner.findUnique({ where: { id: r.values.ownerId } }))) throw new FormError(tt("Мулк эгасини танланг"));
      if (r.values.airlineId && !(await prisma.airline.findUnique({ where: { id: r.values.airlineId } }))) throw new FormError(tt("Авиакомпанияни танланг"));
    }
    const row = await prisma.correctionRequest.create({
      data: { operationId: op.id, airportId: op.airportId, kind, proposed: proposed as object ?? undefined, reason, requestedById: s.uid },
    });
    await audit(s.uid, 'CorrectionRequest', row.id, 'CREATE', row);
    return tt("Тузатиш сўрови #{0} аэропорт раҳбарига юборилди", row.id);
  });
}

export async function decideCorrection(fd: FormData) {
  const tt = await getTT();
  const s = await requireSession();
  return runForm(fd, '/corrections', async () => {
    if (!can.approveDay(s.role)) throw new FormError(tt("Ҳуқуқ йўқ"));
    const req = await prisma.correctionRequest.findUnique({ where: { id: int(fd, 'id') ?? 0 } });
    if (!req || (isScoped(s) && req.airportId !== s.airportId)) throw new FormError(tt("Сўров топилмади"));
    if (req.status !== 'PENDING') throw new FormError(tt("Сўров аллақачон кўриб чиқилган"));
    // Тўрт кўз тамойили: сўровни юборган одам ўзи тасдиқламайди
    if (req.requestedById === s.uid) throw new FormError(tt("Ўз сўровингизни ўзингиз тасдиқлай олмайсиз"));
    const comment = str(fd, 'comment') || null;
    const decidedAt = new Date();

    if (str(fd, 'decision') !== 'approve') {
      if (!comment) throw new FormError(tt("Рад этиш сабабини ёзинг"));
      await prisma.correctionRequest.update({ where: { id: req.id }, data: { status: 'REJECTED', decidedById: s.uid, decidedAt, decisionComment: comment } });
      await audit(s.uid, 'CorrectionRequest', req.id, 'REJECT', { comment });
      return tt("Сўров #{0} рад этилди", req.id);
    }

    const op = await editableOp(req.operationId, s, tt);
    let values: OpValues | null = null;
    if (req.kind === 'REPLACE') {
      const r = applyCorrection(opValues(op), (req.proposed ?? {}) as Proposed);
      if (!r.ok) throw new FormError(correctionErrorText(r.error, tt));
      values = r.values;
    }
    const note = tt("Тузатиш #{0}: {1}", req.id, req.reason);
    const newOp = await prisma.$transaction(async (tx) => {
      // Raqobat: boshqa so'rov orqali storno bo'lib ulgurgan bo'lsa — to'xtatamiz
      const upd = await tx.operation.updateMany({ where: { id: op.id, status: 'APPROVED' }, data: { status: 'CANCELLED' } });
      if (upd.count !== 1) throw new FormError(tt("Операция ўзгарган — саҳифани янгиланг"));
      let created: Operation | null = null;
      if (values) {
        created = await tx.operation.create({
          data: {
            airportId: op.airportId, day: op.day, at: op.at, type: op.type, gradeId: op.gradeId, tankId: op.tankId,
            counterAirportId: op.counterAirportId, counterOwnerId: op.counterOwnerId, wagonId: op.wagonId,
            ownerId: values.ownerId, airlineId: values.airlineId, docNo: values.docNo, aircraft: values.aircraft,
            volumeL: values.volumeL, densityKgM3: values.densityKgM3, temperatureC: values.temperatureC, massKg: values.massKg,
            status: 'APPROVED', createdById: req.requestedById, correctsId: op.id, note,
          },
        });
      }
      // Sliv vagonga bog'langan bo'lsa — vagon fakt vazni ham tuzatiladi; storno bo'lsa vagon qayta slivga qaytadi
      if (op.type === 'DRAIN' && op.wagonId) {
        await tx.wagon.update({ where: { id: op.wagonId }, data: created ? { factWeightKg: created.massKg } : { factWeightKg: null, status: 'UNLOADING' } });
      }
      await tx.correctionRequest.update({ where: { id: req.id }, data: { status: 'APPROVED', decidedById: s.uid, decidedAt, decisionComment: comment, newOperationId: created?.id ?? null } });
      return created;
    });
    await audit(s.uid, 'Operation', op.id, 'CANCEL', { correction: req.id, reason: req.reason }, opValues(op));
    if (newOp) await audit(s.uid, 'Operation', newOp.id, 'CORRECTION', newOp);
    await audit(s.uid, 'CorrectionRequest', req.id, 'APPROVE', { comment, newOperationId: newOp?.id });

    const bal = (await balances({ airportId: op.airportId, upTo: iso(op.day) })).filter((b) => b.massKg < 0);
    const warn = bal.length ? tt(" Диққат: мулк эгаси қолдиғи манфий!") : '';
    return newOp
      ? tt("Сўров #{0} тасдиқланди: операция сторно қилинди, тўғри қиймат ёзилди ({1} кг).{2}", req.id, newOp.massKg.toLocaleString('ru-RU'), warn)
      : tt("Сўров #{0} тасдиқланди: операция сторно қилинди.{1}", req.id, warn);
  });
}

