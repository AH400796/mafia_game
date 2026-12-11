# Мафія — записник гри

Сайт-автоведучий для гри в мафію між друзями. Next.js (App Router, JavaScript), styled-components, Postgres (Neon) + Drizzle, хостинг — Vercel.

## Запуск локально
1. Встанови Node.js (LTS).
2. `npm install`
3. Скопіюй `.env.example` у `.env.local` і заповни значення (файл не потрапляє в git).
4. `npm run dev` → http://localhost:3000

## Структура
- `src/app` — сторінки (App Router)
- `src/components` — компоненти (Header тощо)
- `src/lib` — тема, глобальні стилі, реєстр styled-components
- `src/db` — схема Drizzle та підключення до бази
- `public/header` — малюнок шапки (1x/2x)

## Секрети
`DATABASE_URL` і `SESSION_SECRET` — лише в `.env.local` та змінних середовища Vercel. Ніколи не комітити.
