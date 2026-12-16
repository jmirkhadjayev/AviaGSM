// TOTP (RFC 6238, HMAC-SHA1, 30 s, 6 raqam) — Google Authenticator / Microsoft Authenticator bilan mos
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

const ALPHA = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export function base32Encode(buf: Uint8Array): string {
  let bits = 0, value = 0, out = '';
  for (const b of buf) {
    value = (value << 8) | b;
    bits += 8;
    while (bits >= 5) { out += ALPHA[(value >>> (bits - 5)) & 31]; bits -= 5; }
  }
  if (bits > 0) out += ALPHA[(value << (5 - bits)) & 31];
  return out;
}

export function base32Decode(s: string): Buffer {
  const clean = s.replace(/=+$/, '').replace(/\s/g, '').toUpperCase();
  let bits = 0, value = 0;
  const out: number[] = [];
  for (const ch of clean) {
    const i = ALPHA.indexOf(ch);
    if (i < 0) throw new Error('base32 нотўғри');
    value = (value << 5) | i;
    bits += 5;
    if (bits >= 8) { out.push((value >>> (bits - 8)) & 255); bits -= 8; }
  }
  return Buffer.from(out);
}

export const newTotpSecret = () => base32Encode(randomBytes(20));

export function hotp(secret: Buffer, counter: number, digits = 6): string {
  const msg = Buffer.alloc(8);
  msg.writeBigUInt64BE(BigInt(counter));
  const h = createHmac('sha1', secret).update(msg).digest();
  const off = h[h.length - 1] & 0xf;
  const code = ((h[off] & 0x7f) << 24) | (h[off + 1] << 16) | (h[off + 2] << 8) | h[off + 3];
  return String(code % 10 ** digits).padStart(digits, '0');
}

export const totp = (secretB32: string, timeMs = Date.now(), digits = 6) => hotp(base32Decode(secretB32), Math.floor(timeMs / 30_000), digits);

/** Soat farqi uchun ±1 qadam (±30 s) qabul qilinadi */
export function verifyTotp(secretB32: string, code: string, timeMs = Date.now()): boolean {
  const c = code.replace(/\s/g, '');
  if (!/^\d{6}$/.test(c)) return false;
  const key = base32Decode(secretB32);
  const step = Math.floor(timeMs / 30_000);
  for (const d of [0, -1, 1]) {
    const exp = Buffer.from(hotp(key, step + d));
    if (timingSafeEqual(exp, Buffer.from(c))) return true;
  }
  return false;
}

export const otpauthUri = (secret: string, login: string) =>
  `otpauth://totp/AviaGMS:${encodeURIComponent(login)}?secret=${secret}&issuer=AviaGMS&algorithm=SHA1&digits=6&period=30`;
