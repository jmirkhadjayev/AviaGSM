import { NextResponse, type NextRequest } from 'next/server';
import { COOKIE, verifySession } from './lib/session';

// Kirishsiz ochiladigan yo'llar (CSP baribir qo'yiladi)
const PUBLIC = /^\/(login(\/.*)?|api\/health|icon\.svg|manifest\.webmanifest|favicon\.ico)$/;

/**
 * Content-Security-Policy: har so'rovga yangi nonce — faqat Next.js o'z skriptlari ishlaydi (inline/begona skript — yo'q).
 * Uslublar: React style atributlari uchun 'unsafe-inline' (skript emas). Rasm: QR (data:), Excel/hujjat — o'z domen.
 */
function csp(nonce: string) {
  const dev = process.env.NODE_ENV !== 'production';
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev ? " 'unsafe-eval'" : ''}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    "connect-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join('; ');
}

function withCsp(req: NextRequest, nonce: string, res?: NextResponse) {
  const policy = csp(nonce);
  if (!res) {
    // Next.js nonce'ni so'rov sarlavhasidagi CSP'dan oladi va o'z <script> teglariga qo'yadi
    const headers = new Headers(req.headers);
    headers.set('x-nonce', nonce);
    headers.set('Content-Security-Policy', policy);
    res = NextResponse.next({ request: { headers } });
  }
  res.headers.set('Content-Security-Policy', policy);
  return res;
}

export async function middleware(req: NextRequest) {
  const nonce = btoa(crypto.randomUUID());
  const path = req.nextUrl.pathname;
  if (PUBLIC.test(path)) return withCsp(req, nonce);

  const s = await verifySession(req.cookies.get(COOKIE)?.value);
  if (!s) {
    if (path.startsWith('/api/')) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
    return NextResponse.redirect(new URL('/login', req.url));
  }
  // 2FA majburiy rol, lekin hali yoqilmagan — faqat profil (sozlash) sahifasi
  if (s.needs2faSetup && path !== '/profile') {
    if (path.startsWith('/api/')) return NextResponse.json({ error: '2fa setup required' }, { status: 403 });
    return NextResponse.redirect(new URL('/profile?setup=1', req.url));
  }
  // Admin bergan parol — avval almashtiriladi
  if (s.mustChangePw && path !== '/profile') {
    if (path.startsWith('/api/')) return NextResponse.json({ error: 'password change required' }, { status: 403 });
    return NextResponse.redirect(new URL('/profile?pw=1', req.url));
  }
  return withCsp(req, nonce);
}

// Statik fayllar — middleware'siz (tez, nonce kerak emas)
export const config = { matcher: ['/((?!_next/static|_next/image).*)'] };
