# Архитектура
Сейчас Node.js формирует детерминированную миграцию. PostgreSQL 17 хранит справочники и проверяет ограничения. Представление public.mira_catalog работает с правами вызывающей роли.

## План облака
React + TypeScript + Vite в apps/web. Статика Cloudflare Workers и API в apps/worker на одном домене. Статические страницы отделены от запросов к модели. Проверять JWT Supabase Auth и отдельный список владельцев на сервере. Гостю выдавать подписанный идентификатор сессии с TTL. Не принимать world из тела запроса как доказательство доступа.
Принимать только разрешённые RPC. Закрытая схема mira не выставляется в Data API. Для ежедневной генерации использовать одну транзакцию в БД, Worker Cron вызывает её и отдельно ставит задачу на отчёт. Telegram и n8n необязательны. При отказе Gemini отдавать сохранённые отчёты с датой.
Бесплатный Supabase допускает 2 активных проекта, 500 МБ базы на проект и паузу после недели простоя. Перед демо проверять доступность. Контролировать pg_database_size, очищать истёкшие демо, историю основной компании сохранять. Тяжёлые расчёты не переносить в ограниченное CPU время Worker. Квоту Gemini проверить в AI Studio перед подключением.
Справка — [Supabase](https://supabase.com/pricing), [RLS](https://supabase.com/docs/guides/database/postgres/row-level-security), [Cloudflare](https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/), [Gemini](https://ai.google.dev/gemini-api/docs/pricing), [Vite](https://vite.dev/guide/).
