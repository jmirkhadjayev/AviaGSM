'use server';
import { prisma } from '@/lib/prisma';
import { requireSession, isScoped } from '@/lib/auth';
import { runForm } from '@/lib/action';
import { D, audit, today, balances, lastClosedMonth, monthEnd } from '@/lib/queries';
import { FormError, int, str } from '@/lib/form';
import { getTT } from '@/lib/i18n/server';

const monthRange = (m: string) => {
  const last = new Date(Date.UTC(Number(m.slice(0, 4)), Number(m.slice(5, 7)), 0)).toISOString().slice(0, 10);
  return { from: `${m}-01`, to: last };
};

/** Oyni yopish: oy tugagan, barcha kunlar tasdiqlangan, qoralama qolmagan bo'lishi kerak */
export async function closeMonth(fd: FormData) {
  const tt = await getTT();
  const s = await requireSession(['ACCOUNTANT', 'ADMIN']);
  return runForm(fd, '/reports/close', async () => {
    const airportId = isScoped(s) ? s.airportId! : int(fd, 'airportId');
    const month = str(fd, 'month');
    if (!airportId || !/^\d{4}-\d{2}$/.test(month)) throw new FormError(tt("Аэропорт ва ойни танланг"));
    const { from, to } = monthRange(month);
    if (to >= today()) throw new FormError(tt("Ой ҳали тугамаган"));
    const last = await lastClosedMonth(airportId);
    if (last && month <= last) throw new FormError(tt("Ой аллақачон ёпилган"));
    // Davr yopiladi: shu oy va undan oldingi barcha ochiq kunlar ham qulflanadi — hammasi tasdiqlangan bo'lishi kerak
    const since = last ? { gt: D(monthEnd(last)) } : {};
    const [notApproved, drafts, firstBad] = await Promise.all([
      prisma.dayApproval.count({ where: { airportId, day: { ...since, lte: D(to) }, status: { not: 'APPROVED' } } }),
      prisma.operation.count({ where: { airportId, day: { ...since, lte: D(to) }, status: { in: ['DRAFT', 'SUBMITTED', 'RETURNED'] } } }),
      prisma.dayApproval.findFirst({ where: { airportId, day: { ...since, lt: D(from) }, status: { not: 'APPROVED' } }, orderBy: { day: 'asc' } }),
    ]);
    if (firstBad) throw new FormError(tt("Аввал олдинги ойни ёпинг: {0} куни тасдиқланмаган", firstBad.day.toISOString().slice(0, 10)));
    if (notApproved || drafts) throw new FormError(tt("Ёпиб бўлмайди: {0} кун тасдиқланмаган, {1} операция тасдиқланмаган/қоралама", notApproved, drafts));
    await prisma.monthClose.upsert({
      where: { airportId_month: { airportId, month } },
      create: { airportId, month, closedById: s.uid },
      update: { closedAt: new Date(), closedById: s.uid, reopenReason: null },
    });
    // Oy oxiridagi qoldiq snapshot'i: keyingi hisoblar shundan boshlanadi
    const bal = await balances({ airportId, upTo: to });
    await prisma.$transaction([
      prisma.balanceSnapshot.deleteMany({ where: { airportId, month } }),
      prisma.balanceSnapshot.createMany({ data: bal.map((b) => ({ airportId, gradeId: b.gradeId, ownerId: b.ownerId, month, massKg: b.massKg })) }),
    ]);
    await audit(s.uid, 'MonthClose', `${airportId}:${month}`, 'CLOSE', { snapshot: bal.length });
    return tt("{0} ёпилди", month);
  });
}

/** Faqat admin, asos bilan (TZ 3-bo'lim: audit) */
export async function reopenMonth(fd: FormData) {
  const tt = await getTT();
  const s = await requireSession(['ADMIN']);
  return runForm(fd, '/reports/close', async () => {
    const airportId = int(fd, 'airportId')!, month = str(fd, 'month'), reason = str(fd, 'reason');
    if (reason.length < 10) throw new FormError(tt("Очиш асосини батафсил ёзинг (камида 10 белги)"));
    const row = await prisma.monthClose.findUnique({ where: { airportId_month: { airportId, month } } });
    if (!row || row.reopenReason) throw new FormError(tt("Ой ёпилмаган"));
    // Faqat oxirgi yopilgan oy: keyingi oy yopiq turganda oldingisini ochib bo'lmaydi (snapshot buziladi)
    const last = await lastClosedMonth(airportId);
    if (last !== month) throw new FormError(tt("Аввал кейинги ёпилган ойни ({0}) очинг", last ?? '—'));
    await prisma.$transaction([
      prisma.monthClose.update({ where: { id: row.id }, data: { reopenReason: reason } }),
      prisma.balanceSnapshot.deleteMany({ where: { airportId, month: { gte: month } } }),
    ]);
    await audit(s.uid, 'MonthClose', `${airportId}:${month}`, 'REOPEN', { reason });
    return tt("{0} қайта очилди", month);
  });
}
