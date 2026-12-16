// JWT sessiya (edge va node'da ishlaydi — middleware ham shuni ishlatadi)
import { SignJWT, jwtVerify } from 'jose';

export const COOKIE = 'agms_session';
export const PENDING_COOKIE = 'agms_2fa'; // parol to'g'ri, TOTP kodi kutilmoqda (5 daqiqa)
export type Role = 'ADMIN' | 'MANAGEMENT' | 'LOGISTICS' | 'OPERATOR' | 'AIRPORT_HEAD' | 'ACCOUNTANT' | 'COMMERCE';
export interface Session {
  uid: number; role: Role; airportId: number | null; name: string;
  sv: number; // User.sessionVersion — bazadagidan farq qilsa sessiya bekor (auth.ts getSession)
  needs2faSetup?: boolean; // rol uchun 2FA majburiy, lekin hali yoqilmagan -> faqat /profile ochiladi
  mustChangePw?: boolean; // admin bergan parol — almashtirilmaguncha faqat /profile ochiladi
}

const key = () => {
  const s = process.env.JWT_SECRET;
  if (!s || s.length < 16) throw new Error('JWT_SECRET sozlanmagan');
  return new TextEncoder().encode(s);
};

export async function signSession(s: Session): Promise<string> {
  return new SignJWT({ ...s, typ: 'session' }).setProtectedHeader({ alg: 'HS256' }).setIssuedAt().setExpirationTime('10h').sign(key());
}

export async function verifySession(token: string | undefined): Promise<Session | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, key());
    if (payload.typ !== 'session') return null; // 2FA kutilayotgan token sessiya emas
    return {
      uid: Number(payload.uid), role: payload.role as Role, airportId: (payload.airportId as number | null) ?? null,
      name: String(payload.name), sv: typeof payload.sv === 'number' ? payload.sv : -1,
      needs2faSetup: payload.needs2faSetup === true, mustChangePw: payload.mustChangePw === true,
    };
  } catch {
    return null;
  }
}

export async function signPending(uid: number): Promise<string> {
  return new SignJWT({ uid, typ: '2fa' }).setProtectedHeader({ alg: 'HS256' }).setIssuedAt().setExpirationTime('5m').sign(key());
}

export async function verifyPending(token: string | undefined): Promise<number | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, key());
    return payload.typ === '2fa' ? Number(payload.uid) : null;
  } catch {
    return null;
  }
}

/**
 * Sessiya cookie sozlamalari. Production'da Secure (faqat HTTPS). Ichki tarmoqda vaqtincha HTTP orqali
 * sinash kerak bo'lsa: COOKIE_SECURE=false (tavsiya etilmaydi — parol va sessiya ochiq uzatiladi).
 */
export const cookieOptions = (maxAge: number) => ({
  httpOnly: true, sameSite: 'lax' as const, path: '/', maxAge,
  secure: process.env.COOKIE_SECURE ? process.env.COOKIE_SECURE !== 'false' : process.env.NODE_ENV === 'production',
});
