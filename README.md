# Мафія — записник гри

Сайт-автоведучий для гри в мафію між друзями. Next.js (App Router, JavaScript), styled-components, Postgres (Neon) + Drizzle, хостинг — Vercel.

## Запуск локально
1. Встанови Node.js (LTS).
2. `npm install`
3. Скопіюй `.env.example` у `.env.local` і заповни значення (файл не потрапляє в git).
4. Створи таблиці в базі: `npm run db:migrate` (один раз, а також після кожної нової міграції)
5. `npm run dev` → http://localhost:3000

## Структура
- `src/app` — сторінки (App Router)
- `src/components` — компоненти (Header тощо)
- `src/lib` — тема, глобальні стилі, реєстр styled-components
- `src/db` — схема Drizzle та підключення до бази
- `public/header` — малюнок шапки (1x/2x)

## Секрети
`DATABASE_URL` і `SESSION_SECRET` — лише в `.env.local` та змінних середовища Vercel. Ніколи не комітити.

## Вхід і реєстрація
- Сесія: підписаний cookie на 30 днів, можна з кількох пристроїв.
- `SESSION_SECRET` згенеруй так: `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`
- 5 хибних спроб входу поспіль → блокування логіна на 1 хвилину.
- Скидання забутого пароля адміном: `node scripts/reset-password.js <логін> <новий_пароль>`
- Таблиці на Vercel/Neon створюються тією ж командою `npm run db:migrate` з `.env.local`, у якому `DATABASE_URL` від Neon.
