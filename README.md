# MARKET MIND AI
Marketplace Intelligence & Business Simulator · MIRA Creative · 0.1.0

Аналитика виртуального магазина товаров для творчества на Ozon. Готов первый этап — каталог и база. Интерфейс, продажи и живой агент ещё не запущены.

## Быстрый старт
Из корня проекта в Node.js 24.2+ выполните
```sh
npm ci --offline --ignore-scripts --no-audit
npm test
npm run generate
```
Внешних пакетов нет. Последняя команда пишет catalog.sql для проверки и ничего не отправляет в облако. Версия для развёртывания уже включена в supabase/migrations.

## База
[Проект Supabase](https://supabase.com/dashboard/project/wrdvynxqeixkksalhfnm) · eu-west-1. Обе миграции применены. В SQL Editor можно выполнить SELECT * FROM public.mira_catalog ORDER BY sku LIMIT 20.

Для новой пустой базы Supabase примените файлы supabase/migrations по порядку, каждый в отдельной транзакции BEGIN / COMMIT с остановкой при ошибке. Затем выполните tests/verify.sql. Не запускайте foundation повторно на заполненной базе. В обычном PostgreSQL нужны роли anon и authenticated.
В архиве — исходники. Для продолжения начните с AGENTS.md и ROADMAP.md.
