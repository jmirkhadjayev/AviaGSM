# AviaGMS — serverga o'rnatish (pilot va production)

Bu hujjat serverga o'rnatadigan administrator uchun. Talablar: Linux server (Ubuntu 22.04/24.04 yoki shunga o'xshash), Docker Engine + Compose plugin, domen nomi yoki ichki DNS, HTTPS sertifikati. Server Ўзбекистон ҳудудида (shaxsiy va tijorat ma'lumotlari).

Tavsiya etilgan resurs (pilot, 3 aeroport → 11 aeroport): 2 vCPU, 4 GB RAM, 40 GB disk (+ zaxira nusxalar uchun alohida disk yoki tarmoq papkasi).

## 1. Fayllar va sozlamalar

```bash
git clone <repo> /opt/aviagms && cd /opt/aviagms     # yoki arxivdan ochish
cp .env.example .env
```

`.env` da albatta o'zgartiriladi:

| O'zgaruvchi | Qiymat |
|---|---|
| `POSTGRES_PASSWORD` | uzun tasodifiy parol (`openssl rand -base64 32`) |
| `JWT_SECRET` | uzun tasodifiy qiymat (`openssl rand -base64 48`). O'zgartirilsa, hamma qayta kiradi |
| `REQUIRE_2FA_ROLES` | kamida `ADMIN,MANAGEMENT` |
| `TELEGRAM_BOT_TOKEN`, `TELEGRAM_BOT_USERNAME` | @BotFather'dan olingan bot (ixtiyoriy) |
| `TELEGRAM_CHAT_ID` | umumiy guruh chati (ixtiyoriy) |
| `BACKUP_KEEP_DAYS` | zaxira necha kun saqlanadi (standart 30) |

`DATABASE_URL` ni compose o'zi tuzadi. `COOKIE_SECURE` ni o'rnatmang: tizim faqat HTTPS orqali ishlashi kerak.

## 2. Birinchi ishga tushirish

```bash
docker compose build
docker compose up -d db
docker compose run --rm tools npx prisma migrate deploy                 # jadvallar (prisma/migrations)
docker compose run --rm -e ADMIN_LOGIN=admin -e ADMIN_PASSWORD='<kamida 12 belgi>' tools node prisma/bootstrap.mjs
docker compose up -d app backup
curl -s http://127.0.0.1:3100/api/health        # {"ok":true,"db":"up"}
```

`bootstrap.mjs` aeroportlar (11 + Восточный), markalar, mulk egalari, mahalliy zavodlar, TZ stavkalari va birinchi administratorni yaratadi. Mavjud yozuvlarga tegmaydi, qayta ishga tushirish xavfsiz.

**Demo seed (`npm run db:seed`) ni production bazada ishlatmang** — u barcha jadvallarni tozalaydi (production'da o'zi rad etadi).

## 3. HTTPS (nginx)

Ilova faqat `127.0.0.1:3100` da tinglaydi. Tashqariga nginx orqali chiqariladi: namuna — `deploy/nginx.conf`.

```bash
sudo cp deploy/nginx.conf /etc/nginx/sites-available/aviagms   # server_name va sertifikat yo'llarini o'zgartiring
sudo ln -s /etc/nginx/sites-available/aviagms /etc/nginx/sites-enabled/
sudo nginx -t && sudo systemctl reload nginx
```

## 4. Tizim ichida birinchi sozlash (administrator)

1. Kirish → **Профиль**: 2FA ni yoqish, parolni o'zgartirish.
2. **Справочниклар**: T/Y tariflar matritsasi, rezervuarlar (sig'im, texnologik qoldiq), aviakompaniyalar, stavkalar (sanasi bilan). MB kursi cbu.uz dan avtomatik keladi.
3. **Фойдаланувчилар**: xodimlarni rol va aeroport bilan yaratish. Har bir xodim Profil'da o'z Telegram'ini bog'laydi.
4. **Маълумот кўчириш**: shablonni yuklab olish → ishga tushirish kunidagi qoldiqlar va oldingi kamida 30 kunlik sarf → import.
5. **Шартномалар**: ochiq shartnomalar va partiyalar. **Вагонлар**: yo'ldagi vagonlar (E-nakl Excel importi).

Ishga tushirish kunidan boshlab operatorlar kunlik operatsiyalarni kiritadi.

## 5. Zaxira nusxa va tiklash

`backup` xizmati har kuni 02:00 da (Тошкент vaqti) `./backups/aviagms-YYYYMMDD-HHMM.dump` yaratadi va `BACKUP_KEEP_DAYS` kundan eskilarini o'chiradi. Hujjatlar (invoys, BYuD va b.) bazada saqlangani uchun ular ham nusxaga kiradi.

- **Hozir qo'lda nusxa:** `docker compose run --rm -e BACKUP_NOW=1 backup`
- **Nusxani boshqa joyga ko'chirish:** `./backups` papkasini kuniga bir marta boshqa server yoki tarmoq diskiga nusxalang (rsync/cron). Bitta serverdagi nusxa disk ishdan chiqsa yordam bermaydi.
- **Tiklash (sinov bazasiga):**
  ```bash
  docker compose exec db createdb -U aviagms aviagms_restore
  docker compose exec -T db pg_restore -U aviagms -d aviagms_restore --no-owner < backups/aviagms-20261214-0200.dump
  ```
  Asosiy bazani tiklash: `app` ni to'xtatish → `dropdb`/`createdb aviagms` → `pg_restore` → `app` ni yoqish.
- Oyiga bir marta tiklashni sinab ko'ring.

## 6. Yangilash

```bash
cd /opt/aviagms && git pull          # yoki yangi arxiv
docker compose run --rm -e BACKUP_NOW=1 backup                      # avval nusxa
docker compose build
docker compose run --rm tools npx prisma migrate deploy             # yangi migratsiyalar
docker compose up -d app
```

Sxema o'zgarishlari `prisma/migrations/` dagi versiyalangan SQL fayllar bilan keladi. `migrate deploy` faqat hali qo'llanmaganlarini, tartib bilan qo'llaydi va har birini `_prisma_migrations` jadvalida belgilaydi. Migratsiya xato bersa, davom etmang: nusxadan tiklang va ishlab chiquvchiga murojaat qiling. `prisma db push` va `prisma migrate reset` ni production'da **ishlatmang**.

**v0.8 yoki undan oldingi versiyadan (`db push` bilan o'rnatilgan) birinchi yangilash** — bir marta, eski sxema baseline sifatida belgilanadi:

```bash
docker compose run --rm tools npx prisma migrate resolve --applied 0001_init
docker compose run --rm tools npx prisma migrate deploy
```

Ishlab chiquvchi uchun: sxemani o'zgartirgach `npm run db:migrate:new -- <nom>` (yangi migratsiya fayli yaratiladi va dev bazada qo'llanadi), fayl kod bilan birga yetkaziladi.

## 7. Monitoring

- `GET /api/health` — ochiq (login talab qilmaydi), `200 {"ok":true}` yoki `503`. Docker healthcheck ham shuni ishlatadi.
- **«Тизим ҳолати»** (admin menyusi, `/system`): fon vazifalarining oxirgi ishga tushishi, MB kursi, Telegram, oxirgi zaxira nusxa (`./backups` ilovaga faqat o'qish uchun ulangan, `BACKUP_DIR`), migratsiyalar, tasdiqlanmagan kunlar va yopilmagan oylar. Sariq/qizil qator izohida nima qilish kerakligi yozilgan — administrator kuniga bir marta qaraydi.
- Xavfsizlik sarlavhalari ilovaning o'zida (CSP nonce bilan, X-Frame-Options, Permissions-Policy). nginx'da qo'shimcha `Strict-Transport-Security` qo'ying (`deploy/nginx.conf` da bor).
- Loglar: `docker compose logs -f app` (MB kursi, ogohlantirishlar, xatolar).
- Fon vazifalari (MB kursi, ogohlantirishlar har 30 daqiqa) ilova ichida. Bir nechta ilova nusxasi ishga tushirilsa, faqat bittasida `SCHEDULER=on` qoldiring.

## 8. O'quv muhiti (xodimlarni o'qitish)

Ishchi tizimdan alohida nusxa: o'z bazasi, o'z porti, demo ma'lumotlar bugungi sanaga yuklanadi. Har sahifa tepasida «ЎҚУВ МУҲИТИ» banneri chiqadi, Telegram'ga hech narsa yuborilmaydi. Demo foydalanuvchilar va parol — `README.md` dagi kabi.

```bash
cp .env .env.training
# .env.training ichida: AVIAGMS_TRAINING="1", boshqa JWT_SECRET, POSTGRES_PASSWORD; TELEGRAM_* bo'sh qoldiring
export COMPOSE_PROJECT_NAME=aviagms-training ENV_FILE=.env.training APP_PORT=3101
docker compose --env-file .env.training up -d db
docker compose --env-file .env.training run --rm tools npx prisma migrate deploy
docker compose --env-file .env.training run --rm -e AVIAGMS_TRAINING=1 tools node prisma/seed.mjs   # demo ma'lumot (har safar boshidan)
docker compose --env-file .env.training up -d app
```

`COMPOSE_PROJECT_NAME` boshqa bo'lgani uchun baza hajmi (`aviagms-training_pgdata`) ishchi bazadan alohida. Mashg'ulotdan keyin ma'lumotni boshlang'ich holatga qaytarish uchun seed buyrug'ini qayta ishga tushiring. Seed ishchi bazada ishlamaydi: `AVIAGMS_TRAINING=1` bo'lmasa production'da o'zi rad etadi. O'quv muhitiga zaxira (`backup`) shart emas.

