// O'quv muhiti (xodimlarni o'qitish): AVIAGMS_TRAINING=1. Har sahifada banner, Telegram'ga hech narsa yuborilmaydi.
// Alohida baza bilan ishlatiladi; demo ma'lumot `AVIAGMS_TRAINING=1 node prisma/seed.mjs` bilan bugungi sanaga yuklanadi.
export const trainingMode = () => process.env.AVIAGMS_TRAINING === '1';
