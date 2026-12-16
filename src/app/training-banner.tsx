import { trainingMode } from '@/lib/mode';
import { getTT } from '@/lib/i18n/server';

/** O'quv muhitida har sahifa tepasida — ishchi tizim bilan adashtirmaslik uchun */
export default async function TrainingBanner() {
  if (!trainingMode()) return null;
  const tt = await getTT();
  return <div className="training-banner" role="status">{tt("ЎҚУВ МУҲИТИ — маълумотлар ҳақиқий эмас, Telegram хабарлари юборилмайди")}</div>;
}
