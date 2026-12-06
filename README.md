# Учёт товаров и остатков (замена BILLZ, этап 1)

Next.js + Prisma + PostgreSQL. Спецификация: ТЗ этапа 1 (в проекте Billz).

## Запуск локально
```
cp .env.example .env            # DATABASE_URL на локальный Postgres
npm i && npx prisma migrate deploy
ADMIN_PHONE=+994... ADMIN_PASSWORD=... npm run db:seed
npm run dev
```
## Тесты
`npm test` (нужна база `billz_test` с применёнными миграциями: `DATABASE_URL=.../billz_test npx prisma migrate deploy`).

## Продакшен
`DB_PASSWORD=... ADMIN_PHONE=... ADMIN_PASSWORD=... docker compose up -d --build`. Ночной pg_dump пишется в `./backups`, хранятся 30 последних; копию вне сервера настройте отдельно. Перед публикацией поставьте HTTPS-прокси (Caddy/nginx).

## Остаток
Остаток не редактируется напрямую: любое изменение — запись в `stock_movements` плюс обновление `stock` в одной транзакции (`lib/stock.ts`). Журнал защищён триггером БД от UPDATE/DELETE.

## Импорт из BILLZ (шаг 6)
Ждёт API-ключ (`BILLZ_SECRET_TOKEN`), см. ТЗ.
