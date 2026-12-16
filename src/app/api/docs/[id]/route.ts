import { NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { audit } from '@/lib/queries';

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const s = await getSession();
  if (!s || !['ADMIN', 'LOGISTICS', 'MANAGEMENT', 'COMMERCE'].includes(s.role)) return NextResponse.json({ error: 'forbidden' }, { status: 403 });
  const id = Number((await params).id);
  const d = Number.isInteger(id) ? await prisma.document.findUnique({ where: { id } }) : null;
  if (!d) return NextResponse.json({ error: 'not found' }, { status: 404 });
  await audit(s.uid, 'Document', id, 'DOWNLOAD');
  const inline = d.mime === 'application/pdf' || d.mime.startsWith('image/');
  return new NextResponse(new Uint8Array(d.data), {
    headers: {
      'Content-Type': d.mime,
      'Content-Disposition': `${inline ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(d.fileName)}`,
      'Cache-Control': 'private, no-store',
      'Content-Security-Policy': "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox",
    },
  });
}
