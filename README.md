# AviaGMS

Aviatsiya yoqilg'isi ta'minoti, ombor hisobi, logistika va tannarx tizimi (AO «Uzbekistan Airports»).
TZ tahlili: [docs/TAHLIL.md](docs/TAHLIL.md). Serverga o'rnatish: [docs/DEPLOY.md](docs/DEPLOY.md).

## Ishga tushirish

```bash
npm install
# .env: DATABASE_URL va JWT_SECRET (.env.example ga qarang)
npm run db:migrate   # jadvallarni yaratish (prisma/migrations)
npm run db:seed      # demo ma'lumot (bazani tozalab qayta yozadi — faqat dev!)
npm run dev          # http://localhost:3100
npm run build        # production: .next/standalone (Docker obrazi shundan)
npm test             # hisob yadrosi testlari
npm run i18n:check   # ruscha tarjimasi yo'q matn qolmaganini tekshiradi
```

## Demo foydalanuvchilar (parol: `Avia2026!`)

| Login | Rol |
|---|---|
| admin | Administrator |
| rais | Rahbariyat |
| logist | Logistika |
| tijorat | Tijorat |
| op.fer / head.fer / buh.fer | Farg'ona: operator / rahbar / buxgalter |
| op.tas / head.tas | Toshkent: operator / rahbar |

## Sozlamalar (.env)

- `REQUIRE_2FA_ROLES` — 2FA majburiy rollar (masalan `ADMIN,MANAGEMENT`). Bu rollar 2FA yoqmaguncha faqat `/profile` ochiladi.
- `SCHEDULER=off` — fon vazifalarini o'chirish (MB kursi va ogohlantirishlar har 30 daqiqada).
- `TELEGRAM_BOT_TOKEN`, `TELEGRAM_BOT_USERNAME` — bot. Har bir foydalanuvchi Profil'da o'z chatini bog'laydi va xabarlarni roli/aeroporti bo'yicha oladi (`src/lib/domain/notify.ts`). `TELEGRAM_CHAT_ID` — ixtiyoriy umumiy guruh. Xabarlarda narx/tannarx raqamlari yo'q.
- `COOKIE_SECURE` — production'da cookie faqat HTTPS orqali; `false` faqat vaqtinchalik HTTP sinov uchun.

## Til (o'zbek / rus)

Interfeys o'zbek kirillda yoziladi; o'zbekcha matnning o'zi kalit. Ruscha tarjima — `src/lib/i18n/ru.ts` (topilmasa o'zbekcha chiqadi).

- Server komponent / action: `const tt = await getTT();` → `tt("Сақлаш")`, o'zgaruvchi bilan: `tt("{0} кг", n)`.
- Mijoz komponenti: `const tt = useTT();` (`I18nProvider` ichida — hozir faqat operatsiya formasi).
- DB dagi spravochnik nomlari ham `tt(a.nameUz)` orqali chiqadi — yangi aeroport/ega qo'shilsa, ruscha nomini lug'atga qo'shing. Tahrir maydonlari (`defaultValue`) tarjima qilinmaydi, aks holda ruscha nom bazaga yozilib qoladi.
- Yangi matn qo'shgach `npm run i18n:check` — tarjimasiz qolgan matnlarni ko'rsatadi.
- Til tanlovi `agms_lang` cookie va `User.lang` da saqlanadi; Telegram xabari foydalanuvchi tilida yuboriladi.

## Tuzilma

- `prisma/schema.prisma` — ma'lumotlar modeli
- `src/lib/domain/` — hisob yadrosi (massa, balans, ta'minlanganlik, tannarx, vagon, inventarizatsiya, kalibrovka, tuzatish, Telegram qabul qiluvchilari, TOTP) + testlar
- `src/lib/queries.ts`, `alerts.ts`, `batches.ts`, `monthly.ts` — server so'rovlari
- `src/app/(app)/` — sahifalar: panel, operatsiyalar, rezervuarlar, vagonlar, tannarx, moddiy hisobot, spravochniklar
- `src/lib/i18n/` — tarjima (core, server, client, ru lug'ati)
- `src/app/api/` — Excel hisobotlar, 1C eksport, ogohlantirishlarni yuborish, `/api/health`
- `src/app/(app)/corrections/` — tasdiqlangan kunni tuzatish (so'rov → rahbar tasdig'i → storno + yangi yozuv)
- `src/lib/calibration.ts` — rezervuar kalibrovka jadvali (Excel), `src/lib/help.ts` — «Ёрдам» qo'llanmasi (ikki tilda)
- `src/lib/opimport.ts` — operatsiyalarni Excel'dan import (shablon `/api/operations/template`), `src/lib/domain/opcheck.ts` — forma va import uchun umumiy tekshiruv
- `src/lib/trend.ts`, `src/app/(app)/trend-chart.tsx` — panel dinamikasi; `src/lib/mode.ts` — o'quv muhiti (`AVIAGMS_TRAINING=1`)
- `src/lib/plan.ts`, `src/lib/domain/plan.ts` — logistika ta'minot rejasi (`/plan`, Excel)
- `src/lib/auth.ts` — sessiya har so'rovda DB bilan tekshiriladi (`User.sessionVersion`); `BalanceSnapshot` — yopilgan oy oxiri qoldig'i
- `prisma/migrations/` — sxema migratsiyalari (`npm run db:migrate`; yangi: `npm run db:migrate:new -- <nom>`)
- `src/lib/system.ts`, `/system` — «Тизим ҳолати» (admin); `src/middleware.ts` — sessiya va CSP (nonce)
- `src/lib/migration.ts` — ishga tushirishda ma'lumot ko'chirish (qoldiqlar, sarf tarixi)
- `prisma/bootstrap.mjs` — production uchun spravochniklar va birinchi admin (hech narsani o'chirmaydi)
- `Dockerfile`, `docker-compose.yml`, `scripts/backup.sh`, `deploy/nginx.conf` — o'rnatish
