# База данных
Схема mira, 19 таблиц. Источник точных типов и индексов — миграция foundation.
- categories → products → campaign_products ← advertising_campaigns. Общие демонстрационные справочники. warehouses хранит вместимость.
- worlds → simulation_runs → business_events и daily_sales. Один день на мир, один UUID операции на день. Причины событий закрыты.
- inventory связывает мир, SKU и склад. inventory_movements и supplies ссылаются на эту тройку. Резерв ограничен наличием.
- daily_advertising связывает день продаж и пару кампания–товар. expenses хранит прочие расходы, tariffs задаёт ставки по датам.
- ai_reports → ai_recommendations → recommendation_products. agent_logs отдельно хранит вызовы по миру.

Все таблицы с RLS. anon и authenticated могут читать активные товары и категории. Представление public.mira_catalog помечает строки is_demo. На 17 таблицах нет клиентских политик, доступ закрыт. Владелец пока не назначен. До запуска API добавить точечные серверные операции и проверить изоляцию двух сессий. Для изменения цен в демо понадобятся версии параметров по миру и дате.
