-- Run after seed.sql. Check the original 90 days even when the clock advances.
do $$
declare w uuid; a date:='2026-09-15'; b date:='2026-12-13';
begin
 select id into strict w from mira.worlds where mode='main';
 if (select count(*) from mira.simulation_runs where world=w and day between a and b)<>90
 or (select count(*) from mira.daily_sales where world=w and day between a and b)<>13500
 or (select count(*) from mira.daily_advertising where world=w and day between a and b)<>13500
 or (select count(*) from mira.stock_days where world=w and day between a and b)<>13500
 then raise exception 'Missing history'; end if;
 if exists(
 with m as (
 select day,sku,warehouse,sum(units) filter(where kind='receipt') receipts,
 sum(units) filter(where kind='return') back_qty,sum(units) filter(where kind='ship') sent
 from mira.inventory_movements where world=w and day between a and b group by 1,2,3
 ), stock as (
 select *,lag(closing,1,0) over(partition by sku,warehouse order by day) prev
 from mira.stock_days where world=w and day between a and b
 ), incoming as (
 select received as day,sku,warehouse,sum(units) qty from mira.supplies
 where world=w and received between a and b group by 1,2,3
 )
 select from stock s left join m using(day,sku,warehouse)
 left join incoming q using(day,sku,warehouse) left join mira.daily_sales f using(world,day,sku)
 where s.opening<>s.prev or s.sent<>coalesce(m.sent,0) or s.restocked<>coalesce(m.back_qty,0)
 or s.receipts<>coalesce(m.receipts,0) or (s.day>a and s.receipts<>coalesce(q.qty,0))
 or s.sent is distinct from f.shipped or s.restocked is distinct from f.returned
 or f.orders<>f.shipped+f.cancelled or f.orders>s.opening+s.receipts+s.restocked)
 then raise exception 'Stock reconciliation'; end if;
 if exists(select from mira.daily_advertising ad join mira.advertising_campaigns c on ad.campaign=c.id
 where ad.world=w and ad.day between a and b group by ad.day,c.id,c.budget having sum(spend)>c.budget)
 then raise exception 'Campaign overspend'; end if;
 if exists(select from mira.inventory i join mira.worlds t on t.id=i.world
 left join mira.stock_days s on s.world=i.world and s.sku=i.sku and s.warehouse=i.warehouse and s.day=t.virtual_day
 where i.world=w and i.on_hand is distinct from s.closing)
 then raise exception 'Closing mismatch'; end if;
 if exists(
 with x as (select day,sum(amount) amount from mira.expenses where world=w and kind<>'tax' group by day),
 y as (select day,sum(spend) spend from mira.daily_advertising where world=w group by day)
 select from mira.daily_financials f join x using(day) join y using(day)
 where f.world=w and f.day between a and b and f.operating_profit<>f.gross-f.refunds-f.net_cogs-x.amount-y.spend)
 then raise exception 'Profit reconciliation'; end if;
end $$;
select 'history checks passed' as status;
