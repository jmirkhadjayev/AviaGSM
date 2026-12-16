// Partiya hujjatlari: turlar, majburiy ro'yxat, fayl cheklovlari
export type DocKind = 'INVOICE' | 'ST1' | 'QUALITY_PASSPORT' | 'WAYBILL' | 'CUSTOMS_DECL' | 'RAIL_INVOICE' | 'OTHER';

export const DOC_LABEL: Record<DocKind, string> = {
  INVOICE: 'Инвойс / ҳисоб-фактура',
  ST1: 'СТ-1 сертификати',
  QUALITY_PASSPORT: 'Сифат паспорти',
  WAYBILL: 'Накладной',
  CUSTOMS_DECL: 'БЮД',
  RAIL_INVOICE: 'Т/Й ҳисоб-фактураси',
  OTHER: 'Бошқа',
};

/** Partiya uchun kutiladigan hujjatlar (ST-1 — ixtiyoriy: yo'q bo'lsa qo'shimcha boj) */
export const requiredDocs = (supplierKind: string): DocKind[] =>
  supplierKind === 'IMPORT_USD' ? ['INVOICE', 'QUALITY_PASSPORT', 'CUSTOMS_DECL', 'RAIL_INVOICE'] : ['INVOICE', 'QUALITY_PASSPORT', 'WAYBILL', 'RAIL_INVOICE'];

/** Tannarxni qulflash uchun: BYuD (import) va T/Y hujjatlari (TZ 2.5) */
export const lockDocs = (supplierKind: string): DocKind[] => (supplierKind === 'IMPORT_USD' ? ['CUSTOMS_DECL', 'RAIL_INVOICE'] : ['RAIL_INVOICE']);

export const MAX_DOC_BYTES = 10 * 1024 * 1024;
export const ALLOWED_MIME: Record<string, string> = {
  'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/png': 'png',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'xlsx',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'docx',
};

/** Fayl mazmuni e'lon qilingan turga mosligini tekshirish (magic bytes) */
export function sniffOk(mime: string, buf: Buffer): boolean {
  if (mime === 'application/pdf') return buf.subarray(0, 5).toString() === '%PDF-';
  if (mime === 'image/jpeg') return buf[0] === 0xff && buf[1] === 0xd8;
  if (mime === 'image/png') return buf.subarray(1, 4).toString() === 'PNG';
  if (mime.includes('openxmlformats')) return buf[0] === 0x50 && buf[1] === 0x4b; // ZIP
  return false;
}
