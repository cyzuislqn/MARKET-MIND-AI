set local search_path=mira,pg_catalog;
create table stock_days(
 world uuid,day date,sku text,warehouse int not null,
 opening int not null check(opening>=0),receipts int not null check(receipts>=0),
 restocked int not null check(restocked>=0),sent int not null check(sent>=0),
 closing int not null check(closing>=0 and closing=opening+receipts+restocked-sent),
 lost_orders int not null check(lost_orders>=0),capital numeric(16,2) not null check(capital>=0),
 primary key(world,day,sku,warehouse),foreign key(world,day) references simulation_runs,
 foreign key(world,sku,warehouse) references inventory);
alter table stock_days enable row level security;
revoke all on stock_days from public,anon,authenticated;
create index stock_series on stock_days(world,sku,day);
create index inbound on supplies(world,sku,warehouse,eta) where received is null;
create index movement_date on inventory_movements(world,day);
create index order_sku on order_cohorts(sku);
create function draw(k bigint,d date,item text,tag text) returns numeric
language sql immutable strict parallel safe set search_path=pg_catalog as $$
 select ('x'||left(md5(k::text||':'||(d-date '2000-01-01')::text||':'||item||':'||tag),8))::bit(32)::bigint/4294967296::numeric
$$;
revoke all on function draw(bigint,date,text,text) from public,anon,authenticated;

create function init_shop(w uuid,k bigint,first_day date,is_demo boolean default true)
returns void language plpgsql security invoker set search_path=pg_catalog,mira as $$
begin
 insert into worlds(id,mode,seed,virtual_day,expires_at)
 values(w,case when is_demo then 'demo' else 'main' end,k,first_day-1,
 case when is_demo then now()+interval '24 hours' end);
 insert into tariffs values(w,first_day,.19,48,39,.06);
 -- One fulfillment location per SKU in v1. The first receipt is posted on day one.
 insert into inventory(world,sku,warehouse,on_hand,reserved)
 select w,sku,1+((row_number() over(order by sku)-1)%4)::int,0,0 from products where active;
end $$;
revoke all on function init_shop(uuid,bigint,date,boolean) from public,anon,authenticated;

create function simulate(w uuid,first_day date,n int) returns int
language plpgsql security invoker set search_path=pg_catalog,mira as $$
declare
 k bigint; last_day date; d date; done int:=0; initial boolean; p record;
 inbound_qty int; back_qty int; available int; potential int; ordered_qty int; cancels int;
 sent_qty int; return_qty int; paid int; paid_back int; balance int; lot int;
 season numeric; clicks_qty int; ad_cost numeric; ad_sales numeric; sale_price numeric;
 traffic int; ad_impressions int; ready boolean;
begin
 if first_day is null or n is null or n not in (1,7,30) then raise exception 'Expected 1, 7 or 30 dated days'; end if;
 select seed,virtual_day into strict k,last_day from worlds
 where id=w and (expires_at is null or expires_at>now()) for update;
 if exists(select from inventory where world=w group by sku having count(*)<>1 or max(reserved)>0)
 or exists(select from inventory i left join campaign_products cp using(sku)
 where i.world=w group by i.sku having count(cp.campaign)<>1)
 then raise exception 'Expected one location, no outstanding reserves and one campaign per SKU'; end if;
 for j in 0..n-1 loop
  d:=first_day+j;
  if exists(select from simulation_runs where world=w and day=d) then continue; end if;
  if d<>last_day+1 then raise exception 'Non-contiguous day %',d; end if;
  initial:=not exists(select from simulation_runs where world=w);
  insert into simulation_runs(world,day,operation)
  values(w,d,md5(w::text||':'||(d-date '2000-01-01')::text)::uuid);
  -- Only post events when due. No future returns are visible in financial views.
  update order_cohorts set bought=d where world=w and ordered=d-2 and not cancelled;
  update order_cohorts set returned=d,restocked=true where world=w and ordered=d-6 and batch in (2,4);
  for p in
   select pr.*,i.warehouse,i.on_hand,c.holiday_share,cp.campaign,
    a.active as enabled,a.budget/(select count(*) from campaign_products z where z.campaign=a.id) as allocation
   from inventory i join products pr using(sku) join categories c on c.id=pr.category_id
   join campaign_products cp using(sku) join advertising_campaigns a on a.id=cp.campaign
   where i.world=w order by i.sku
  loop
   if initial then
    inbound_qty:=ceil(p.demand*(p.lead_days+3+draw(k,d,p.sku,'opening')*15));
   else
    with arrivals as (
     update supplies set received=d,status='received' where world=w and sku=p.sku
      and warehouse=p.warehouse and received is null and eta<=d returning units
    ) select coalesce(sum(units),0) into inbound_qty from arrivals;
   end if;
   select coalesce(sum(units),0) into back_qty from order_cohorts
    where world=w and ordered=d-6 and sku=p.sku and returned=d and restocked;
   available:=p.on_hand+inbound_qty+back_qty;
   ready:=available>0 and p.active;
   season:=case extract(month from d) when 11 then 1+.17*p.holiday_share
    when 12 then 1+.38*p.holiday_share when 1 then 1-.30*p.holiday_share else 1 end;
   sale_price:=round(p.price*(.96+.06*draw(k,d,p.sku,'price')),2);
   clicks_qty:=case when ready and p.enabled then least(floor(p.allocation/p.bid),
    round(p.demand*(1.6+draw(k,d,p.sku,'clicks')*2.7)))::int else 0 end;
   ad_cost:=clicks_qty*p.bid;
   ad_impressions:=round(clicks_qty/(.018+.025*draw(k,d,p.sku,'ctr')));
   potential:=case when p.active then floor(
    p.demand*.73*season*(.65+.65*draw(k,d,p.sku,'demand'))*
    case when extract(isodow from d)>=6 then 1.12 else .97 end*
    (p.price/sale_price)+clicks_qty*.065+draw(k,d,p.sku,'round'))::int else 0 end;
   ordered_qty:=least(available,potential);
   cancels:=floor(ordered_qty*.064+draw(k,d,p.sku,'cancel'));
   sent_qty:=ordered_qty-cancels;
   paid:=least(sent_qty,clicks_qty,floor(clicks_qty*.072+draw(k,d,p.sku,'paid'))::int);
   return_qty:=floor((sent_qty-paid)*.045+draw(k,d,p.sku,'returns'));
   paid_back:=floor(paid*.045+draw(k,d,p.sku,'adreturns'));
   balance:=available-sent_qty;
   insert into order_cohorts(world,ordered,sku,batch,units,price,unit_cost,cancelled,shipped)
    select w,d,p.sku,b,q,sale_price,p.cost,b=5,case when b<>5 then d end
    from (values (1,sent_qty-paid-return_qty),(2,return_qty),(3,paid-paid_back),(4,paid_back),(5,cancels)) v(b,q)
    where q>0;
   insert into inventory_movements(world,day,sku,warehouse,event_id,kind,units)
    select w,d,p.sku,p.warehouse,gen_random_uuid(),kind,q from
    (values ('receipt',inbound_qty),('return',back_qty),('ship',sent_qty)) v(kind,q) where q>0;
   update inventory set on_hand=balance where world=w and sku=p.sku and warehouse=p.warehouse;
   insert into stock_days values(w,d,p.sku,p.warehouse,p.on_hand,inbound_qty,back_qty,
     sent_qty,balance,potential-ordered_qty,balance*p.cost);
   if p.active and balance<=p.reorder_units and not exists(
    select from supplies where world=w and sku=p.sku and received is null) then
    lot:=ceil(p.demand*(p.lead_days+19))-balance;
    insert into supplies values(w,p.sku,p.warehouse,gen_random_uuid(),greatest(1,lot),
     greatest(1,lot)*p.cost,d,d+p.lead_days,null,'ordered');
   end if;
   traffic:=clicks_qty+potential*7;
   insert into daily_sales values(w,d,p.sku,ad_impressions+potential*180,traffic,0,0,0,0,0,0,0,0,0);
   select coalesce(sum(price*units*(case when bought=d then 1 else -1 end)),0) into ad_sales
    from order_cohorts where world=w and sku=p.sku and ordered in (d-2,d-6)
    and batch in (3,4) and (bought=d or returned=d);
   insert into daily_advertising values(w,d,p.sku,p.campaign,ad_impressions,clicks_qty,ad_cost,paid,ad_sales);
   insert into expenses values(w,d,p.sku,'packing',sent_qty*11),(w,d,p.sku,'storage',balance*.09),
    (w,d,p.sku,'other',sent_qty*4);
  end loop;
  if exists(select from stock_days s join warehouses h on h.id=s.warehouse
   where s.world=w and s.day=d group by h.id,h.capacity having sum(s.opening+s.receipts+s.restocked)>h.capacity)
  then raise exception 'Warehouse capacity exceeded'; end if;
  insert into expenses values(w,d,null,'overhead',42000);
  perform refresh_finance(w,d);
  last_day:=d; done:=done+1;
 end loop;
 update worlds set virtual_day=last_day where id=w;
 return done;
end $$;
revoke all on function simulate(uuid,date,int) from public,anon,authenticated;
create view inventory_outlook with(security_invoker=true) as
with recent as (
 select s.world,s.sku,s.warehouse,
 avg(s.sent) filter(where s.opening+s.receipts+s.restocked>0 and s.lost_orders=0) velocity,
 count(*) filter(where s.opening+s.receipts+s.restocked>0 and s.lost_orders=0) observations,
 sum(s.lost_orders) unmet_14d,sum(f.net_cogs)/nullif(avg(s.capital),0) turns_14d
 from stock_days s join worlds w on w.id=s.world join daily_sales f using(world,day,sku)
 where s.day between w.virtual_day-13 and w.virtual_day group by 1,2,3
), pending as (
 select world,sku,warehouse,min(eta) eta,sum(units) incoming from supplies where received is null group by 1,2,3
)
select r.*,i.on_hand-i.reserved available,i.on_hand*p.cost capital,
 (i.on_hand-i.reserved)/nullif(r.velocity,0) days_left,
 q.eta,coalesce(q.incoming,0) incoming,
 case when i.on_hand=i.reserved then 'empty' when r.observations<4 or r.velocity=0 then 'unknown'
 when i.on_hand-i.reserved<r.velocity*coalesce(q.eta-w.virtual_day,p.lead_days) then 'risk'
 else 'ok' end as risk
from recent r join inventory i using(world,sku,warehouse) join products p using(sku)
join worlds w on w.id=r.world left join pending q using(world,sku,warehouse);
revoke all on inventory_outlook from public,anon,authenticated;
