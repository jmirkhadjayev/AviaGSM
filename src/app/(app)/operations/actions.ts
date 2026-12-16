'use server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { prisma } from '@/lib/prisma';
import { requireSession, isScoped } from '@/lib/auth';
import { can } from '@/lib/roles';
import { D, audit, monthClosed, balances } from '@/lib/queries';
import { checkOp } from '@/lib/domain/opcheck';
import { opCheckText, FormError } from '@/lib/form';
import { runForm } from '@/lib/action';
import { parseOpsXlsx } from '@/lib/opimport';
import { OP_SIGN, type OpType } from '@/lib/domain/balance';
import { getTT } from '@/lib/i18n/server';

export interface OpFormState { ok?: string; error?: string }

const num = (v: FormDataEntryValue | null) => (v === null || v === '' ? null : Number(String(v).replace(',', '.').replace(/\s/g, '')));
const int = (v: FormDataEntryValue | null) => { const n = num(v); return n === null || Number.isNaN(n) ? null : Math.round(n); };

export async function createOperation(_: OpFormState, fd: FormData): Promise<OpFormState> {
  const tt = await getTT();
  const s = await requireSession();
  if (!can.enterOps(s.role)) return { error: tt("Операция киритиш ҳуқуқи йўқ") };

  const airportId = isScoped(s) ? s.airportId! : Number(fd.get('airportId'));
  const at = String(fd.get('at') ?? '');
  const day = at.slice(0, 10);
  const type = String(fd.get('type')) as OpType;
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(at)) return { error: tt("Сана ва вақт нотўғри") };
  if (!(type in OP_SIGN)) return { error: tt("Операция тури нотўғри") };
  if (await monthClosed(airportId, day)) return { error: tt("Бу ой ёпилган — ўзгартириш мумкин эмас (фақат админ асос билан очади)") };
  const dayRow = await prisma.dayApproval.findUnique({ where: { airportId_day: { airportId, day: D(day) } } });
  if (dayRow?.status === 'APPROVED') return { error: tt("Бу кун тасдиқланган. Хато ёзувни «Тузатиш» сўрови орқали, тушиб қолган операцияни — раҳбар кунни қайтаргач киритинг") };

  const gradeId = int(fd.get('gradeId'));
  const ownerId = int(fd.get('ownerId'));
  if (!gradeId || !ownerId) return { error: tt("Ёқилғи маркаси ва мулк эгасини танланг") };

  const volumeL = int(fd.get('volumeL'));
  const density = num(fd.get('density'));
  const temperature = num(fd.get('temperature'));
  const airlineId = int(fd.get('airlineId'));
  const counterAirportId = int(fd.get('counterAirportId'));
  const counterOwnerId = int(fd.get('counterOwnerId'));
  const wagonId = int(fd.get('wagonId'));
  const chk = checkOp({ type, volumeL, density, massKg: int(fd.get('massKg')), airlineId, counterAirportId, counterOwnerId });
  if (!chk.ok) return { error: opCheckText(chk.error, tt) };
  const mass = chk.mass;

  const status = fd.get('mode') === 'draft' ? 'DRAFT' : 'SUBMITTED';
  const op = await prisma.operation.create({
    data: {
      airportId, day: D(day), at: new Date(at + ':00+05:00'), type, gradeId, ownerId,
      tankId: int(fd.get('tankId')), airlineId: type === 'REFUEL' ? airlineId : null,
      counterAirportId: type.startsWith('TRANSFER') ? counterAirportId : null,
      counterOwnerId: type.startsWith('LOAN') ? counterOwnerId : null,
      wagonId: type === 'DRAIN' ? wagonId : null,
      docNo: String(fd.get('docNo') ?? '') || null, aircraft: String(fd.get('aircraft') ?? '') || null,
      volumeL, densityKgM3: density, temperatureC: temperature, massKg: mass, status, createdById: s.uid,
      note: String(fd.get('note') ?? '') || null,
    },
  });
  // Sliv vagon bilan bog'lansa — vagon fakt vazn bilan qabul qilinadi
  if (type === 'DRAIN' && wagonId) {
    await prisma.wagon.update({ where: { id: wagonId }, data: { factWeightKg: mass, status: 'ACCEPTED', arrivedAt: D(day) } });
  }
  await prisma.dayApproval.upsert({
    where: { airportId_day: { airportId, day: D(day) } },
    create: { airportId, day: D(day), status: 'PENDING' },
    update: { status: 'PENDING' },
  });
  await audit(s.uid, 'Operation', op.id, 'CREATE', op);

  // Mulk egasi kesimida qoldiq minusga tushsa ogohlantirish (saqlanadi, qizil ko'rsatiladi — TZ 2.2)
  const bal = (await balances({ airportId, upTo: day })).find((b) => b.gradeId === gradeId && b.ownerId === ownerId)?.massKg ?? 0;
  revalidatePath('/operations');
  return { ok: tt("Сақланди: {0} кг{1}.{2}", mass.toLocaleString('ru-RU'), status === 'DRAFT' ? tt(" (қоралама)") : '', bal < 0 ? tt(" Диққат: мулк эгаси қолдиғи манфий!") : '') };
}

export async function decideDay(fd: FormData) {
  const tt = await getTT();
  const s = await requireSession();
  if (!can.approveDay(s.role)) throw new Error(tt("Ҳуқуқ йўқ"));
  const airportId = isScoped(s) ? s.airportId! : Number(fd.get('airportId'));
  const day = String(fd.get('day'));
  const decision = fd.get('decision') === 'approve' ? 'APPROVED' : 'RETURNED';
  const comment = String(fd.get('comment') ?? '') || null;
  if (await monthClosed(airportId, day)) throw new Error(tt("Ой ёпилган"));
  const current = await prisma.dayApproval.findUnique({ where: { airportId_day: { airportId, day: D(day) } } });
  // Tasdiqlangan kunni qaytarish — faqat asos bilan (auditda qoladi)
  if (current?.status === 'APPROVED' && decision === 'RETURNED' && !comment) redirect(`/operations?ap=${airportId}&day=${day}&e=${encodeURIComponent(tt("Тасдиқланган кунни қайтариш учун сабабни ёзинг"))}`);
  await prisma.$transaction([
    prisma.dayApproval.upsert({
      where: { airportId_day: { airportId, day: D(day) } },
      create: { airportId, day: D(day), status: decision, comment, userId: s.uid, decidedAt: new Date() },
      update: { status: decision, comment, userId: s.uid, decidedAt: new Date() },
    }),
    prisma.operation.updateMany({
      where: { airportId, day: D(day), status: { in: ['SUBMITTED', 'APPROVED', 'RETURNED'] } },
      data: { status: decision === 'APPROVED' ? 'APPROVED' : 'RETURNED' },
    }),
  ]);
  await audit(s.uid, 'DayApproval', `${airportId}:${day}`, decision, { comment });
  revalidatePath('/operations');
}

export async function submitDraft(fd: FormData) {
  const tt = await getTT();
  const s = await requireSession();
  if (!can.enterOps(s.role)) throw new Error(tt("Ҳуқуқ йўқ"));
  const id = Number(fd.get('id'));
  const op = await prisma.operation.findUnique({ where: { id } });
  if (!op || (isScoped(s) && op.airportId !== s.airportId)) throw new Error(tt("Топилмади"));
  if (!['DRAFT', 'SUBMITTED', 'RETURNED'].includes(op.status)) throw new Error(tt("Тасдиқланган операция ўзгармайди"));
  if (await monthClosed(op.airportId, op.day.toISOString().slice(0, 10))) throw new Error(tt("Ой ёпилган"));
  if (fd.get('do') === 'delete') {
    // Ilgari tuzatish so'rovi bo'lgan (keyin kun qaytarilgan) operatsiya: so'rovlar tarixi auditda qoladi
    await prisma.$transaction([prisma.correctionRequest.deleteMany({ where: { operationId: id } }), prisma.operation.delete({ where: { id } })]);
    await audit(s.uid, 'Operation', id, 'DELETE', null, op);
  } else {
    await prisma.operation.update({ where: { id }, data: { status: 'SUBMITTED' } });
    await audit(s.uid, 'Operation', id, 'SUBMIT');
  }
  revalidatePath('/operations');
}

/** Excel'dan ommaviy kiritish: hammasi to'g'ri bo'lsa bitta tranzaksiyada yoziladi, aks holda hech narsa */
export async function importOperations(fd: FormData) {
  const tt = await getTT();
  const s = await requireSession();
  const airportId = isScoped(s) ? s.airportId! : Number(fd.get('airportId'));
  return runForm(fd, `/operations?ap=${airportId}`, async () => {
    if (!can.enterOps(s.role)) throw new FormError(tt("Операция киритиш ҳуқуқи йўқ"));
    if (!airportId) throw new FormError(tt("Аэропортни танланг"));
    const file = fd.get('file');
    if (!(file instanceof File) || file.size === 0) throw new FormError(tt("Файл танланмаган"));
    if (file.size > 5 * 1024 * 1024) throw new FormError(tt("Файл 5 МБ дан катта"));
    const rows = await parseOpsXlsx(Buffer.from(await file.arrayBuffer()), airportId, tt);
    const days = [...new Set(rows.map((r) => r.day))].sort();
    await prisma.$transaction([
      prisma.operation.createMany({ data: rows.map(({ day, ...r }) => ({ ...r, day: D(day), status: 'SUBMITTED' as const, createdById: s.uid })) }),
      ...days.map((d) => prisma.dayApproval.upsert({
        where: { airportId_day: { airportId, day: D(d) } },
        create: { airportId, day: D(d), status: 'PENDING' },
        update: { status: 'PENDING' },
      })),
    ]);
    await audit(s.uid, 'Operation', `${airportId}:import`, 'IMPORT', { rows: rows.length, days, file: file.name });
    const neg = (await balances({ airportId })).filter((b) => b.massKg < 0).length;
    revalidatePath('/operations');
    return tt("Импорт: {0} операция, {1} кун ({2}). Раҳбар тасдиқлаши кутилмоқда.{3}", rows.length, days.length, days.length > 1 ? `${days[0]} … ${days[days.length - 1]}` : days[0], neg ? tt(" Диққат: мулк эгаси қолдиғи манфий!") : '');
  });
}
