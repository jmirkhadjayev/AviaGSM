# AviaGMS — TZ tahlili va ishga tushirish rejasi

Manba: «AviaGMS_TZ_qisqa.pdf» (14.12.2026, qisqa versiya 1.0). Ushbu hujjat — ishlab chiquvchi tomonining tahlili: TZ ning tekshiruvi, tuzatilgan formulalarning dasturdagi joyi, qo'shimcha topilgan nomuvofiqliklar, ochiq savollar va bosqichlar.

## 1. Tizim mohiyati

Yoqilg'i zavod yoki importdan vagonda keladi → aeroport rezervuariga to'kiladi (sliv) → aviakompaniyalarga quyiladi (zapravka). Tizim har bir qadamni **massa (kg)** bo'yicha, **aeroport × marka × mulk egasi** kesimida hisobga oladi va shu asosda qoldiq, ta'minlanganlik, tannarx va hisobotlarni chiqaradi.

| Modul | TZ bo'limi | Holat (v0.9) |
|---|---|---|
| Spravochniklar (aeroport, rezervuar, marka, ega, aviakompaniya, stavka, T/Y matritsa, MB kursi) | 2.1 | ✅ Sanali stavka qo'shish, MB kursini qo'lda kiritish, T/Y matritsa, rezervuarlar, aviakompaniyalar tahriri |
| Foydalanuvchilar | 3 | ✅ Yaratish, rol/aeroport, bloklash, parol tiklash (admin). Admin bergan parol bilan birinchi kirishda o'z parolini qo'yish majburiy |
| Shartnomalar va partiyalar | 2.4 | ✅ Shartnoma kiritish, yuklangan/qolgan hajm avtomatik, to'lov holati; partiya qo'shilganda prognoz tannarx avtomatik |
| Vagonlar: kiritish va holatlar | 2.4 | ✅ Kiritish (ETA avtomatik), yetib keldi / slivga tayyor / rad (sabab bilan) / boshqa aeroportga yo'naltirish (ETA qayta hisoblanadi) |
| E-nakl Excel importi | 3 | ✅ Shablon + import; xato bo'lsa hech narsa yozilmaydi, takrorlar rad etiladi |
| Oyni yopish | 3 | ✅ Davr ketma-ket yopiladi: oy yopilsa u va undan oldingi barcha oylar qulflanadi, oxirgi yopilgandan keyingi barcha kunlar tasdiqlangan bo'lishi kerak. Admin asos bilan faqat oxirgi yopilgan oyni qayta ochadi. Yopishda oy oxiri qoldig'i saqlanadi (snapshot) — keyingi hisoblar undan boshlanadi, yillar o'tsa ham tez |
| Audit jurnali | 3 | ✅ Ko'rish sahifasi (filtr, sahifalash) |
| Ombor va kunlik operatsiyalar | 2.2 | ✅ Kiritish (9 tur), massa avtomatik, qoralama/yuborish, rahbar tasdiqlashi/qaytarishi, manfiy qoldiq ogohlantirishi. Excel'dan ommaviy import (zapravka jurnali, bir necha kun): shablon aeroport spravochniklari bilan, nomlar o'zbekcha/ruscha/kod bo'yicha; bitta xato bo'lsa hech narsa yozilmaydi (qator raqamlari bilan), tasdiqlangan kun, yopilgan oy va takror hujjat raqami rad etiladi; sliv — faqat formadan |
| Tasdiqlangan kunni tuzatish | 2.2, 3 | ✅ Operator sabab bilan so'rov yuboradi (qiymatni tuzatish yoki faqat storno), aeroport rahbari tasdiqlaydi/rad etadi (o'z so'rovini tasdiqlab bo'lmaydi). Asl yozuv o'chirilmaydi — «Сторно» (CANCELLED), to'g'ri qiymat yangi operatsiya (`correctsId`). Sliv bo'lsa vagon fakt vazni ham tuzatiladi. Tasdiqlangan kunni qaytarish — faqat sabab bilan. Telegram: rahbarga xabar |
| Rezervuarlar va bo'sh joy | 2.2 | ✅ Vizual holat, bo'sh joy, yo'ldagi yuk bilan solishtirish. Rezervuar o'lchovi (sath, hajm, zichlik, harorat → massa); o'lchangan rezervuar vizualda o'lchov bo'yicha. Kalibrovka jadvali (Excel, sath mm → hajm l, chiziqli interpolyatsiya): jadval bo'lsa hajm sathdan hisoblanadi, qo'lda hajm 0,5% dan ko'p farq qilsa rad etiladi |
| Inventarizatsiya | 2.2 | ✅ Kun bo'yicha barcha rezervuar o'lchovi − texnologik qoldiq vs hisob qoldig'i; farq akti (ortiqcha/kamomad operatsiyasi, rahbar tasdiqlaydi) |
| Ta'minlanganlik va ogohlantirishlar | 2.3 | ✅ Hisob, panel. Panelda dinamika: kun oxiri qoldig'i va kunlik sarf (30/60/90 kun, aeroport filtri, jadval ko'rinishi). Ta'minot rejasi «Срочно» bo'lsa logistika va rahbariyatga kuniga bir marta Telegram. Telegram: har bir foydalanuvchi Profil'da botni bog'laydi (/start KOD), xabarlar rol va aeroport bo'yicha (`domain/notify.ts`) + ixtiyoriy umumiy guruh |
| Ta'minot rejasi (logistika) | 2.3, 2.4 | ✅ Aeroport × marka: ishlatish mumkin qoldiq, kunlik sarf, yo'ldagi vagonlar kelish kunida, tugash sanasi, yetkazish muddati (T/Y tariflari bo'yicha), maqsad zaxira uchun tavsiya (t, vagon), rezervuarga sig'ishi. Maqsad kun va vagon tonnaji sozlanadi; Excel |
| Vagon ro'yxati | 2.4 | ✅ ETA, kechikish, qabul farqi. Boshqa aeroportga yo'naltirilganda vagon shu shartnomaning yangi manzildagi partiyasiga o'tadi (yo'q bo'lsa yaratiladi, prognoz yangi T/Y tarifi bilan) |
| Partiya hujjatlari | 2.4 | ✅ Invoys, ST-1, sifat pasporti, nakladnoy, BYuD, T/Y hisob-fakturasi: yuklash (PDF/JPG/PNG/XLSX/DOCX, ≤10 MB, mazmun tekshiriladi), yuklab olish (audit), majburiy ro'yxat; ST-1 yuklansa vagonlarga belgi; tannarx qulfi BYuD (import) va T/Y hujjatisiz qo'yilmaydi |
| Tannarx kalkulyatori | 2.5 | ✅ Prognoz/fakt, qulflash, rentabellik, sotuv narxlari |
| Hisobotlar | 2.6 | ✅ Oylik moddiy hisobot + Excel, Rais svodkasi (Excel), akt-sverka: yoqilg'i qarzlari, perebroska solishtiruvi, aviakompaniya bilan (Excel, imzo joylari bilan). Rais namunalari kelgach shakli moslashtiriladi. Moddiy hisobot va akt-sverka — bitta «Моддий ҳисобот» bo'limida tablar bilan (rol bo'yicha), tab almashganda aeroport va davr saqlanadi |
| Integratsiyalar (E-nakl, MB, 1C) | 3 | ✅ MB: cbu.uz dan avtomatik (har 30 daq., qo'lda kiritilgan kurs ustidan yozilmaydi) + tugma. 1C: oylik Excel eksport (Harakat, Sarf, Tannarx; barqaror lotin ustun kodlari). E-nakl: Excel import. API'lar — hujjatlari kelgach |
| Ma'lumot ko'chirish | 3 | ✅ Excel shablon: ishga tushirish kunidagi qoldiqlar + oldingi sarf tarixi (ta'minlanganlik birinchi kundan to'g'ri). Operatsiyasi bor aeroport qoldig'i o'zgarmaydi |
| O'rnatish | 3 | ✅ Docker (standalone obraz), PostgreSQL, kundalik zaxira (pg_dump, saqlash muddati), nginx HTTPS namunasi, `/api/health`, production bootstrap — `docs/DEPLOY.md`. O'quv muhiti (alohida baza, demo bugungi sanaga, banner, Telegram o'chiq) — 8-bo'lim. Sxema versiyalangan migratsiyalar bilan (`prisma/migrations`, `migrate deploy`), `db push` production'da ishlatilmaydi. «Тизим ҳолати» (admin): fon vazifalari, MB kursi, Telegram, oxirgi zaxira nusxa, migratsiyalar, tasdiqlanmagan kunlar, yopilmagan oylar |
| Qo'llanma | — | ✅ «Ёрдам» sahifasi: har bir rol uchun qadamlar, ikki tilda; o'z roli bo'limlari ochiq |
| Xavfsizlik va audit | 3 | Login + rollar + aeroport bo'yicha cheklash + audit jurnali ✅. 2FA (TOTP, QR) ✅, `REQUIRE_2FA_ROLES` bilan majburiy; kirish urinishlari cheklangan (15 daq. ichida 5 xato → 15 daq. blok). Bloklash, rol/aeroport o'zgarishi, parol tiklash/almashtirish — ochiq sessiyalar darhol bekor (har so'rovda DB tekshiriladi); «Boshqa qurilmalardan chiqish». Bosma ko'rinish (menyu, filtr, tugmalarsiz). Content-Security-Policy (har so'rovga nonce, begona/inline skript yo'q), X-Frame-Options, Permissions-Policy, COOP |
| Telefon va planshet | — | ✅ Mobil ko'rinish (☰ menyu, bir ustunli forma, 16 px maydonlar), PWA: «Bosh ekranga qo'shish» |
| Til (o'zbek / rus) | 3 | ✅ Butun interfeys, xabarlar, Excel hisobotlar va Telegram ikki tilda. Tugma har sahifa tepasida va kirish sahifasida; tanlov foydalanuvchiga saqlanadi. Telegram har kimga o'z tilida, umumiy guruh va audit — o'zbekcha. Ko'chirish shabloni va 1C eksporti ma'lumot nomlarini o'zgartirmaydi (moslashtirish uchun) |

## 2. TZ dagi 7 ta tuzatish va ularning koddagi joyi

| # | Tuzatish | Qayerda | Test |
|---|---|---|---|
| 1 | Aksiz 321 000 ÷ 12 300 = 26.10 $ | `src/lib/domain/cost.ts` — kurs sanali jadvaldan olinadi | ✅ |
| 2 | Import tannarxiga T/Y qo'shildi | `calcCost()` — `railUsd` barcha turlarda | ✅ |
| 3 | Mahalliy va import narxi QQSsiz solishtiriladi | `baseUsdNoVat()` | ✅ |
| 4 | Moddiy hisobotda perebroska va qarz | `src/lib/domain/balance.ts` — `OP_SIGN` | ✅ (8-rasm raqamlari) |
| 5 | Massa 1 kg aniqlikda, hajm × zichlikdan | `src/lib/domain/mass.ts`, DB da `Int` kg | ✅ (12 500 L × 796.4 = 9 955) |
| 6 | Ta'minlanganlikdan Hukumat, MO, texnologik qoldiq ayiriladi | `src/lib/domain/supply.ts`, `Owner.excludeFromSupply` | ✅ |
| 7 | Rentabellik uchun sotuv narxi manbai | `SalePrice` jadvali, Tijorat kiritadi | ✅ |

Macketlardagi barcha raqamlar avtomatik testlarda tekshiriladi (`npm test`, 15 test).

## 3. Tahlilda qo'shimcha topilgan nomuvofiqliklar

1. **Rentabellik formulasi aniqlanmagan.** 7-rasmda 905 va 844.40 → **+6.7%**. Bu *marja* ((sotuv − tannarx) ÷ sotuv). *Ustama* (÷ tannarx) usulida 7.2% chiqadi. Dastur hozircha marjani ko'rsatadi, ustamani esa izohda beradi. **Buyurtmachi tasdiqlashi kerak.**
2. **Texnologik qoldiq (6-tuzatish) — hal qilindi.** Hisob qoldig'i texnologik qoldiqsiz yuritiladi: bo'sh joy = sig'im − texnologik − fakt (3-rasm: 1520 − 1400 = 120 t), inventarizatsiya = o'lchov − texnologik. Shuning uchun ta'minlanganlikda texnologik qoldiq qayta ayirilmaydi — aks holda ikki marta hisobga olinardi. Natija maket bilan mos: Farg'ona 180 ÷ 50 = **3.6 kun** (4-rasm). Ma'lumot ko'chirishda ochilish qoldig'i ham texnologik qoldiqsiz kiritiladi.
3. **Sig'im birligi aralash.** Rezervuar m³ da (3-rasm: 1 000 m³), bo'sh joy esa tonnada. Zichlik o'zgaruvchan bo'lgani uchun dasturda ikkalasi saqlanadi: `capacityM3` (nominal) va `capacityKg` (ekspluatatsion, aeroport tasdiqlaydi). Konvertatsiya zichligini buyurtmachi tasdiqlashi kerak. Endi saqlashda nisbat tekshiriladi: tn ÷ m³ 0.70–0.86 oralig'idan chiqsa rad etiladi, spravochnikda har rezervuar zichligi ko'rsatiladi.
4. **Zichlik qaysi haroratda?** 2-rasmda 796.4 × 12 500 = 9 955 kg, ya'ni zichlik *haqiqiy haroratda* olingan. Agar laboratoriya 15 °C dagi zichlikni bersa, tuzatish kerak. Buning uchun `densityAtTemp()` tayyor, lekin koeffitsient jadvali TZ ilovasida yo'q.
5. **Inventarizatsiya balans formulasida yo'q.** 1-rasmda bor, 2.2 dagi formulada esa yo'q. Dasturda alohida kirim/chiqim turlari sifatida qo'shildi (`INVENTORY_SURPLUS/SHORTAGE`).
6. **"Partiya" ta'rifi yo'q.** Bir shartnoma bo'yicha vagonlar turli aeroportlarga ketadi (6-rasm: БНПЗ-24/31 → Toshkent va Nukus), T/Y tarifi esa manzilga bog'liq. Dasturda: **partiya = shartnoma × manzil aeroport**.
7. **Qarz kim bilan?** Qarz — boshqa mulk egasigami yoki boshqa aeroportgami? Dasturda: qarz kontragenti — *mulk egasi*, aeroportlararo harakat esa — perebroska.
8. **Qo'shimcha boj formulasi noaniq** (TZ savoli 3). Vaqtincha: `max(narx × 5%, 90 $/tn)`, ikkala qiymat ham spravochnikda.
9. **Yo'ldagi tabiiy yo'qotish normasi** ko'rsatilmagan. Demo 0.5% (spravochnikda).
10. **Rejadagi muddat.** Gantt bo'yicha integratsiya 13-hafta, pilot 20-hafta. E-nakl API mavjudligi aniqlanmasa, bu xavf. Fallback sifatida fayl importi birinchi bo'lib qilinishi kerak.

## 4. Buyurtmachiga savollar (TZ dagi 6 ta + tahlildan)

TZ dan: ichki kurs 12 000; IM-74 va IM-40 bir partiyaga; qo'shimcha boj bazasi; kurs sanasi (BYuD, hisob-faktura yoki jo'natish); Samarqand bozor ulushidan nega chiqariladi; Vostochniy — aeroportmi yoki ombormi.

Qo'shimcha:
- (a) Rentabellik: marjami yoki ustamami?
- (b) Zichlik haqiqiy haroratdami yoki 15 °C da?
- (c) Rezervuar sig'imi tonnada qaysi zichlik bilan?
- (d) Qarz kontragenti — egami yoki aeroportmi?
- (e) Ta'minlanganlik barcha markalar birgami yoki marka bo'yicha alohidami?
- (f) Tasdiqlangan kunni kim va qanday tuzatadi? Dasturda (v0.6): operator so'raydi → aeroport rahbari tasdiqlaydi, storno + yangi yozuv; tushib qolgan operatsiya uchun rahbar kunni sabab bilan qaytaradi. Buxgalteriya tasdiqlashi kerakmi?
- (g) Inventarizatsiya farqi qaysi mulk egasiga yoziladi? Dasturda: akt tuzuvchi tanlaydi (standart — AO «Uzbekistan Airports»). Farq qaysi chegaradan oshsa, komissiya akti majburiy? (norma — spravochnikka)
- (h) Rezervuar kalibrovka jadvallari — v0.6 da kiritildi (Excel import). Aeroportlarning haqiqiy jadvallari (metrologiya) va ruxsat etilgan farq (hozir 0,5%) kerak. Demo jadval — faqat Toshkent Р-5, Р-6.
- (i) Ruscha terminologiya: «Таннарх» → «Себестоимость», «Моддий ҳисобот» → «Материальный отчёт», «Ж/Д» va hokazo — korxonada qabul qilingan atamalar bilan mosmi?
- (j) Ta'minot rejasi: maqsad zaxira (hozir 15 kun) va vagon tonnaji (hozir 60 t) qancha bo'lishi kerak? Aeroport/marka bo'yicha har xilmi? Yetkazish muddati T/Y tariflaridan olinadi (+1 kun tushirish) — haqiqiy muddatlar shunga mosmi?
- (k) Oy yopish: davr ketma-ket yopiladi (oldingi oyda tasdiqlanmagan kun qolsa keyingisi yopilmaydi). Buxgalteriya amaliyotiga mosmi?
- (l) Operatsiyalar importi: aeroportlarda zapravka jurnali qaysi shaklda yuritiladi (Excel, qog'oz, yoqilg'i quyish mashinasi dasturi)? Namuna bo'lsa, shablonni unga moslashtiramiz.

## 5. Arxitektura (v0.1)

- **Stek:** Next.js 15 (App Router, server actions) + TypeScript + Prisma + PostgreSQL + exceljs. Bu sizning boshqa loyihangiz (tas-aao-warehouse) bilan bir xil stek.
- **Hisob yadrosi** (`src/lib/domain/`) — DB'ga bog'lanmagan sof funksiyalar, alohida testlanadi.
- **Kun boshi saqlanmaydi** — har safar ochilish qoldig'i va operatsiyalardan hisoblanadi, shuning uchun uni qo'lda o'zgartirib bo'lmaydi.
- **Stavkalar sanali** (`Rate`, `ExchangeRate`, `RailTariff`). Har bir tannarx varag'i stavkalarning snapshot'ini saqlaydi, shuning uchun eski partiyalar o'zgarmaydi.
- **Rollar:** 7 ta. Operator, aeroport rahbari va buxgalter faqat o'z aeroportini ko'radi (server tomonda majburlanadi).
- **Audit:** `AuditLog` (kim, qachon, nima, oldin/keyin).

## 6. Keyingi bosqichlar (taklif)

1. ~~Spravochnik tahrirlash, foydalanuvchilar, shartnoma/vagon formalari, E-nakl Excel importi~~ — v0.2 da bajarildi. E-nakl XML formati — namuna fayl kerak.
2. ~~Oyni yopish va qayta ochish~~ — v0.2. ~~2FA (TOTP)~~ — v0.3.
   - ~~Yo'naltirilgan vagon yangi manzil partiyasiga o'tadi~~ — v0.6.
3. Rais hisobotlari amaldagi namunalar shaklida — **namunalar kerak**. ~~Akt-sverka, 1C eksporti~~ — v0.3 (1C yuklash shablonini buxgalteriya bilan kelishish kerak).
4. ~~MB kursi avtomatik, Telegram uchun rejalashtiruvchi~~ — v0.3. ~~Telegram: har bir foydalanuvchiga rol va aeroport bo'yicha~~ — v0.4.
5. ~~Rus tili~~ — v0.5. Ruscha terminlarni (ГТД, Ж/Д, НДС, ЦБ, ТС-1 va h.k.) buyurtmachi mutaxassislari ko'rib chiqishi kerak — lug'at: `src/lib/i18n/ru.ts`.
6. Pilot: Toshkent + 2 aeroport (TZ rejasi bo'yicha). ~~Ma'lumot ko'chirish, rezervuar o'lchovi va inventarizatsiya, Docker/zaxira/HTTPS~~ — v0.4. ~~Tasdiqlangan kunni tuzatish, kalibrovka, qo'llanma~~ — v0.6. ~~Sessiyalarni bekor qilish, qoldiq snapshot'lari, ta'minot rejasi~~ — v0.7. ~~Operatsiyalar importi, panel dinamikasi, o'quv muhiti~~ — v0.8. ~~Migratsiyalar, CSP, mobil ko'rinish, tizim holati~~ — v0.9. Qolgani: server (buyurtmachi tomonidan), real spravochniklar va kalibrovka jadvallari, xodimlarni o'qitish (o'quv muhitida).

**Tezlik (v0.8 o'lchovi):** 11 aeroport, 3 yillik sun'iy tarix (335 ming operatsiya). Oylar yopilgan (snapshot bilan): panel 66 ms, ta'minot rejasi 19 ms, operatsiyalar 17 ms, rezervuarlar 18 ms, oylik hisobot 19 ms — demo baza (3,9 ming) darajasida. Oylar yopilmasa: 70–300 ms. Shuning uchun oylarni o'z vaqtida yopish tavsiya etiladi.
