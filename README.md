# MARKET MIND AI
Marketplace Intelligence & Business Simulator · MIRA Creative · 0.1.0

Аналитика виртуального магазина товаров для творчества на Ozon. В Supabase сохранены 90 дней синтетической истории с 15.09 по 13.12.2026. Веб-интерфейс и ИИ ещё в разработке.

## Быстрый старт
Из корня проекта в Node.js 24.2+ выполните
```sh
npm ci --offline --ignore-scripts --no-audit
npm test
npm run generate
```
Внешних пакетов нет. Последняя команда пишет catalog.sql для проверки и ничего не отправляет в облако. Версия для развёртывания уже включена в supabase/migrations.

## База
[Проект Supabase](https://supabase.com/dashboard/project/wrdvynxqeixkksalhfnm) · eu-west-1. Пять миграций применены. В SQL Editor можно выполнить SELECT * FROM public.mira_catalog ORDER BY sku LIMIT 20.

Для новой пустой базы Supabase примените файлы supabase/migrations по порядку, каждый в отдельной транзакции BEGIN / COMMIT с остановкой при ошибке. Затем выполните supabase/seed.sql по одной команде за раз и проверки из TESTING.md. Не запускайте foundation повторно на заполненной базе. В обычном PostgreSQL нужны роли anon и authenticated.
Для продолжения начните с AGENTS.md и ROADMAP.md.
## Проверка истории
В SQL Editor администратора запустите scripts/periods.sql. Для оценки риска дефицита выполните SELECT * FROM mira.inventory_outlook ORDER BY days_left NULLS LAST LIMIT 10. У гостя прав на эти запросы нет.
## Кризисные сценарии
[Сравнение и условия сценариев](SCENARIOS.md). В SQL Editor можно безопасно запустить scripts/scenario.sql целиком. В конце тестовая сессия откатывается. Реальные интеграции и открытый клиентский доступ к симуляции пока не включены.
