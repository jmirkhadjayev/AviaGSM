// Ta'minot rejasi — Excel
import { NextResponse, type NextRequest } from 'next/server';
import { getSession } from '@/lib/auth';
import { supplyPlan, supplyPlanXlsx, PLAN_DEFAULTS } from '@/lib/plan';
import { getTT } from '@/lib/i18n/server';
import { today } from '@/lib/queries';

const clamp = (v: string | null, lo: number, hi: number, def: number) => { const n = Number(v); return Number.isFinite(n) && n >= lo && n <= hi ? n : def; };

export async function GET(req: NextRequest) {
  const s = await getSession();
  if (!s || !['ADMIN', 'MANAGEMENT', 'LOGISTICS'].includes(s.role)) return NextResponse.json({ error: 'forbidden' }, { status: 403 });
  const q = req.nextUrl.searchParams;
  const opts = { targetDays: clamp(q.get('target'), 1, 90, PLAN_DEFAULTS.targetDays), wagonT: clamp(q.get('wagon'), 20, 80, PLAN_DEFAULTS.wagonT) };
  const buf = await supplyPlanXlsx(await supplyPlan(opts), opts, await getTT());
  return new NextResponse(new Uint8Array(buf), {
    headers: { 'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'Content-Disposition': `attachment; filename="taminot-rejasi-${today()}.xlsx"` },
  });
}
