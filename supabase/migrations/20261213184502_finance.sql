-- One row per group of identical single-unit orders with the same lifecycle.
set local search_path=mira,pg_catalog;
create table order_cohorts(
 world uuid not null, sku text not null, ordered date not null, batch int not null check(batch>0),
 units int not null check(units>0), price numeric(12,2) not null check(price>0),
 unit_cost numeric(12,2) not null check(unit_cost>0),
 cancelled boolean not null default false, shipped date, bought date, returned date,
 restocked boolean not null default false,
 primary key(world,ordered,sku,batch),
 foreign key(world,ordered) references simulation_runs, foreign key(sku) references products,
 check(shipped is null or (not cancelled and shipped>=ordered)),
 check(bought is null or (shipped is not null and bought>=shipped)),
 check(returned is null or (bought is not null and returned>=bought)),
 check(not restocked or returned is not null));
alter table order_cohorts enable row level security;
revoke all on order_cohorts from public,anon,authenticated;
create index orders_ship on order_cohorts(world,shipped) where shipped is not null;
create index orders_buy on order_cohorts(world,bought) where bought is not null;
create index orders_return on order_cohorts(world,returned) where returned is not null;
alter table expenses add constraint expense_scope check((sku is null)=(kind in ('overhead','tax')));
alter table expenses add foreign key(world,day,sku) references daily_sales;
create view cohort_metrics with(security_invoker=true) as
select world,ordered,sku,sum(units) orders,
 coalesce(sum(units) filter(where bought is not null),0)::numeric/sum(units) buyout_rate,
 coalesce(sum(units) filter(where returned is not null),0)::numeric/nullif(sum(units) filter(where bought is not null),0) return_rate
from order_cohorts group by world,ordered,sku;

-- Refresh only derived fields. Preserve traffic and manually posted costs.
create function refresh_finance(w uuid,d date) returns void language plpgsql
security invoker set search_path=pg_catalog,mira as $$
declare t mira.tariffs%rowtype;
begin
 perform 1 from mira.simulation_runs where world=w and day=d for update;
 if not found then raise exception 'Missing simulation day'; end if;
 select * into strict t from mira.tariffs where world=w and since<=d order by since desc limit 1;
 with flow as (
 select sku,
 sum(case when ordered=d then units else 0 end) orders,
 sum(case when ordered=d and cancelled then units else 0 end) cancelled,
 sum(case when shipped=d then units else 0 end) shipped,
 sum(case when bought=d then units else 0 end) bought,
 sum(case when returned=d then units else 0 end) returned,
 sum(case when ordered=d then units*price else 0 end) order_value,
 sum(case when bought=d then units*price else 0 end) gross,
 sum(case when returned=d then units*price else 0 end) refunds,
 sum(unit_cost*((case when bought=d then units else 0 end)-
 (case when returned=d and restocked then units else 0 end))) net_cogs
 from mira.order_cohorts where world=w and (ordered=d or shipped=d or bought=d or returned=d) group by sku)
 insert into mira.daily_sales(world,day,sku,impressions,views,orders,cancelled,shipped,bought,returned,order_value,gross,refunds,net_cogs)
 select w,d,p.sku,0,0,coalesce(f.orders,0),coalesce(f.cancelled,0),coalesce(f.shipped,0),
 coalesce(f.bought,0),coalesce(f.returned,0),coalesce(f.order_value,0),coalesce(f.gross,0),
 coalesce(f.refunds,0),coalesce(f.net_cogs,0)
 from mira.products p left join flow f using(sku)
 where p.active or f.sku is not null or exists(select from mira.daily_sales s where s.world=w and s.day=d and s.sku=p.sku)
 on conflict(world,day,sku) do update set
 orders=excluded.orders,cancelled=excluded.cancelled,shipped=excluded.shipped,
 bought=excluded.bought,returned=excluded.returned,order_value=excluded.order_value,
 gross=excluded.gross,refunds=excluded.refunds,net_cogs=excluded.net_cogs;

 insert into mira.expenses(world,day,sku,kind,amount)
 select w,d,s.sku,x.kind,x.amount from mira.daily_sales s
 cross join lateral (values ('commission',round((s.gross-s.refunds)*t.commission,2)),
 ('delivery',s.shipped*t.delivery),('reverse',s.returned*t.reverse)) x(kind,amount)
 where s.world=w and s.day=d
 on conflict(world,day,sku,kind) do update set amount=excluded.amount;
 if t.tax is not null then
 insert into mira.expenses(world,day,sku,kind,amount)
 select w,d,null,'tax',round(greatest(0,sum(gross-refunds))*t.tax,2)
 from mira.daily_sales where world=w and day=d
 on conflict(world,day,sku,kind) do update set amount=excluded.amount;
 else
 delete from mira.expenses where world=w and day=d and kind='tax';
 end if;
end $$;
revoke all on function refresh_finance(uuid,date) from public,anon,authenticated;

create view sku_financials with(security_invoker=true) as
with ad as (
 select world,day,sku,sum(spend) spend,sum(attributed) attributed,sum(clicks) clicks,
 sum(impressions) ad_views,sum(orders) ad_orders from daily_advertising group by 1,2,3
), costs as (
 select world,day,sku,sum(amount) variable_costs from expenses where sku is not null group by 1,2,3
), ledger as (
 select s.*,gross-refunds revenue,coalesce(spend,0) advertising,coalesce(variable_costs,0) variable_expenses,
 coalesce(clicks,0)::numeric/nullif(ad_views,0) ctr, spend/nullif(clicks,0) cpc,
 spend/nullif(ad_orders,0) cpa,attributed/nullif(spend,0) roas
 from daily_sales s left join ad using(world,day,sku) left join costs using(world,day,sku)
), pnl as (
 select *,revenue-net_cogs-advertising-variable_expenses contribution from ledger
)
select *,contribution/nullif(revenue,0) margin,advertising/nullif(revenue,0) ad_share,
 order_value/nullif(orders,0) avg_ticket from pnl;

create view daily_financials with(security_invoker=true) as
with totals as (
 select world,day,sum(orders) orders,sum(order_value) order_value,sum(gross) gross,
 sum(refunds) refunds,sum(revenue) revenue,sum(net_cogs) net_cogs,sum(advertising) advertising,
 sum(variable_expenses) variable_expenses,sum(contribution) contribution
 from sku_financials group by 1,2
), fixed as (
 select world,day,sum(amount) filter(where kind='overhead') overhead,
 sum(amount) filter(where kind='tax') estimated_tax from expenses where sku is null group by 1,2
)
select totals.*,coalesce(overhead,0) overhead,estimated_tax,
 contribution-coalesce(overhead,0) operating_profit,contribution/nullif(revenue,0) margin,
 advertising/nullif(revenue,0) ad_share,order_value/nullif(orders,0) avg_ticket
from totals left join fixed using(world,day);
revoke all on cohort_metrics,sku_financials,daily_financials from public,anon,authenticated;
