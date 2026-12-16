'use server';
import { requireSession } from '@/lib/auth';
import { runForm } from '@/lib/action';
import { FormError } from '@/lib/form';
import { importMigration, MigrationError } from '@/lib/migration';
import { getTT } from '@/lib/i18n/server';

export async function uploadMigration(fd: FormData) {
  const tt = await getTT();
  const s = await requireSession(['ADMIN']);
  return runForm(fd, '/migration', async () => {
    const file = fd.get('file');
    if (!(file instanceof File) || file.size === 0) throw new FormError(tt("Файл танланмаган"));
    if (file.size > 10 * 1024 * 1024) throw new FormError(tt("Файл 10 МБ дан катта"));
    try {
      const r = await importMigration(Buffer.from(await file.arrayBuffer()), s.uid);
      const parts = [];
      if (r.openings) parts.push(tt("қолдиқ: {0} қатор ({1})", r.openings, r.openingAirports.join(', ')));
      if (r.history) parts.push(tt("сарф тарихи: {0} қатор ({1})", r.history, r.historyAirports.join(', ')));
      return tt("Импорт қилинди — {0}", parts.join('; '));
    } catch (e) {
      if (e instanceof MigrationError) throw new FormError(e.message);
      throw e;
    }
  });
}
