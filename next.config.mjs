import { readFileSync } from 'node:fs';

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'));

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // «Тизим ҳолати» sahifasida ko'rsatiladi
  env: { APP_VERSION: pkg.version },
  poweredByHeader: false,
  // Docker obrazi uchun: .next/standalone (node server.js) — faqat kerakli bog'liqliklar bilan
  output: 'standalone',
  // exceljs zanjiridagi generator-function / async-function paketlarining require.mjs fayllari
  // (Node 22+ require(esm) yo'li) tracer'dan tushib qoladi
  outputFileTracingIncludes: { '/**': ['./node_modules/generator-function/**/*', './node_modules/async-function/**/*'] },
  serverExternalPackages: ['exceljs'],
  // Hujjat (≤ 10 MB) va E-nakl Excel (≤ 5 MB) yuklash uchun; standart 1 MB yetmaydi
  experimental: { serverActions: { bodySizeLimit: '12mb' } },
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(), payment=(), usb=()' },
          { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
        ],
      },
    ];
  },
};

export default nextConfig;
