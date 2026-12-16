// Fon vazifalari (bitta server jarayoni ichida): har 30 daqiqada MB kursi va ogohlantirishlar (Telegram).
// O'chirish: SCHEDULER=off (masalan, bir nechta server nusxasi bo'lsa — faqat bittasida yoqing).
// Har ishga tushish natijasi JobRun jadvaliga yoziladi («Тизим ҳолати» sahifasi).
export async function register() {
  if (process.env.NEXT_RUNTIME !== 'nodejs' || process.env.SCHEDULER === 'off') return;
  const { syncCbuUsd } = await import('./lib/cbu');
  const { dispatchAlerts } = await import('./lib/alerts');
  const { prisma } = await import('./lib/prisma');
  const { today, D } = await import('./lib/queries');

  let running = false;
  const tick = async () => {
    if (running) return;
    running = true;
    const t0 = Date.now();
    const notes: string[] = [];
    let ok = true;
    try {
      const has = await prisma.exchangeRate.findUnique({ where: { date_currency: { date: D(today()), currency: 'USD' } } });
      if (!has) {
        try {
          const r = await syncCbuUsd();
          console.log(`[scheduler] MB kursi ${r.date}: ${r.rate}${r.saved ? '' : ` (saqlanmadi: ${r.reason})`}`);
          notes.push(`MB ${r.date}: ${r.rate}${r.saved ? '' : ` (${r.reason})`}`);
        } catch (e) {
          console.warn('[scheduler] MB kursini olib bo\'lmadi:', (e as Error).message);
          ok = false;
          notes.push(`MB: ${(e as Error).message}`);
        }
      }
      const a = await dispatchAlerts();
      if (a.created) console.log(`[scheduler] ogohlantirishlar: ${a.created} yangi, ${a.sent} Telegram'ga`);
      notes.push(`alerts: ${a.created}/${a.sent}`);
    } catch (e) {
      console.error('[scheduler]', e);
      ok = false;
      notes.push(String((e as Error)?.message ?? e).slice(0, 300));
    } finally {
      running = false;
      try {
        await prisma.jobRun.create({ data: { job: 'scheduler', startedAt: new Date(t0), durationMs: Date.now() - t0, ok, message: notes.join('; ') || null } });
        await prisma.jobRun.deleteMany({ where: { startedAt: { lt: new Date(Date.now() - 30 * 86_400_000) } } });
      } catch (e) {
        console.error('[scheduler] JobRun yozilmadi:', (e as Error).message);
      }
    }
  };
  setTimeout(tick, 15_000);
  setInterval(tick, 30 * 60_000).unref();
}
