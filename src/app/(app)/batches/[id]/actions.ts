'use server';
import { prisma } from '@/lib/prisma';
import { requireSession } from '@/lib/auth';
import { runForm } from '@/lib/action';
import { audit } from '@/lib/queries';
import { FormError, int, str } from '@/lib/form';
import { ALLOWED_MIME, DOC_LABEL, MAX_DOC_BYTES, sniffOk, type DocKind } from '@/lib/docs';
import { getTT } from '@/lib/i18n/server';

export async function uploadDoc(fd: FormData) {
  const tt = await getTT();
  const s = await requireSession(['ADMIN', 'LOGISTICS']);
  const batchId = int(fd, 'batchId')!;
  return runForm(fd, `/batches/${batchId}`, async () => {
    const kind = str(fd, 'kind') as DocKind;
    if (!(kind in DOC_LABEL)) throw new FormError(tt("Ҳужжат тури нотўғри"));
    const file = fd.get('file');
    if (!(file instanceof File) || file.size === 0) throw new FormError(tt("Файл танланмаган"));
    if (file.size > MAX_DOC_BYTES) throw new FormError(tt("Файл 10 МБ дан катта"));
    if (!ALLOWED_MIME[file.type]) throw new FormError(tt("Фақат PDF, JPG, PNG, XLSX, DOCX"));
    const data = new Uint8Array(await file.arrayBuffer());
    if (!sniffOk(file.type, Buffer.from(data))) throw new FormError(tt("Файл мазмуни унинг турига мос эмас"));
    const wagonId = int(fd, 'wagonId');
    if (wagonId) {
      const w = await prisma.wagon.findUnique({ where: { id: wagonId } });
      if (!w || w.batchId !== batchId) throw new FormError(tt("Вагон бу партияга тегишли эмас"));
    }
    const fileName = file.name.replace(/[^\p{L}\p{N}._ -]/gu, '_').slice(0, 120) || `doc.${ALLOWED_MIME[file.type]}`;
    const doc = await prisma.document.create({
      data: { batchId, wagonId, kind, number: str(fd, 'number') || null, fileName, mime: file.type, size: file.size, data, uploadedById: s.uid },
      select: { id: true, kind: true, fileName: true, size: true, number: true },
    });
    // ST-1 yuklansa — partiya vagonlarida ST-1 belgisi qo'yiladi (qo'shimcha boj 0)
    if (kind === 'ST1') await prisma.wagon.updateMany({ where: wagonId ? { id: wagonId } : { batchId }, data: { hasSt1: true } });
    await audit(s.uid, 'Document', doc.id, 'UPLOAD', doc);
    return tt("{0} юкланди", tt(DOC_LABEL[kind]));
  });
}

export async function deleteDoc(fd: FormData) {
  const tt = await getTT();
  const s = await requireSession(['ADMIN', 'LOGISTICS']);
  const batchId = int(fd, 'batchId')!;
  return runForm(fd, `/batches/${batchId}`, async () => {
    const id = int(fd, 'id')!;
    const doc = await prisma.document.findUnique({ where: { id }, select: { id: true, batchId: true, kind: true, fileName: true, batch: { select: { cost: { select: { locked: true } } } } } });
    if (!doc || doc.batchId !== batchId) throw new FormError(tt("Ҳужжат топилмади"));
    if (doc.batch.cost?.locked) throw new FormError(tt("Таннарх қулфланган — ҳужжатни ўчириб бўлмайди"));
    await prisma.document.delete({ where: { id } });
    await audit(s.uid, 'Document', id, 'DELETE', null, { kind: doc.kind, fileName: doc.fileName });
    return tt("Ҳужжат ўчирилди");
  });
}
