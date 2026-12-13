set local search_path=mira,pg_catalog;

-- No client grants. The trusted backend holds a separate random capability per session.
create table demo_sessions(
 world uuid primary key references worlds,
 access_digest bytea not null unique,
 anchor date not null, scenario text not null,
 check(scenario in ('normal','ad_crisis','surge','shortage','excess','cost','freight',
 'delay','returns','conversion','war','slump','campaign'))
);
alter table demo_sessions enable row level security;
revoke all on demo_sessions from public,anon,authenticated;

create function new_demo(token uuid,requested text) returns uuid
language plpgsql security invoker set search_path=pg_catalog,mira as $$
declare src uuid; w uuid:=gen_random_uuid(); cutoff date; k bigint; selected text:=requested;
 options text[]:=array['ad_crisis','surge','shortage','excess','cost','freight','delay','returns','conversion','war','slump','campaign'];
begin
 if token is null or requested is null or (requested not in ('normal','random') and requested<>all(options))
 then raise exception 'Invalid demo input'; end if;
 select id,virtual_day,seed into strict src,cutoff,k from worlds where mode='main' for share;
 if requested='random' then selected:=options[1+floor(draw(k,cutoff,token::text,'event')*array_length(options,1))::int]; end if;
 insert into worlds values(w,'demo',k,cutoff,now()+interval '60 minutes');
 insert into demo_sessions values(w,sha256(uuid_send(token)),cutoff,selected);
 insert into tariffs select w,since,commission,delivery,reverse,tax from tariffs where world=src;
 if selected='freight' then
  insert into tariffs select w,cutoff+1,commission,round(delivery*1.8,2),round(reverse*1.8,2),tax
  from tariffs where world=src and since<=cutoff order by since desc limit 1
  on conflict(world,since) do update set delivery=excluded.delivery,reverse=excluded.reverse;
 end if;
 insert into inventory select w,sku,warehouse,on_hand,reserved from inventory where world=src;
 insert into supplies select w,sku,warehouse,id,units,amount,ordered,
  eta+case when selected='delay' then 10 else 0 end,received,status from supplies where world=src and received is null;
 insert into simulation_runs(world,day,operation)
  select w,day,operation from simulation_runs where world=src and day between cutoff-13 and cutoff;
 insert into order_cohorts select w,sku,ordered,batch,units,price,unit_cost,cancelled,shipped,bought,returned,restocked
  from order_cohorts where world=src and ordered between cutoff-13 and cutoff;
 insert into daily_sales select w,day,sku,impressions,views,orders,cancelled,shipped,bought,returned,order_value,gross,refunds,net_cogs
  from daily_sales where world=src and day between cutoff-13 and cutoff;
 insert into daily_advertising select w,day,sku,campaign,impressions,clicks,spend,orders,attributed
  from daily_advertising where world=src and day between cutoff-13 and cutoff;
 insert into expenses select w,day,sku,kind,amount from expenses where world=src and day between cutoff-13 and cutoff;
 insert into stock_days select w,day,sku,warehouse,opening,receipts,restocked,sent,closing,lost_orders,capital
  from stock_days where world=src and day between cutoff-13 and cutoff;
 return w;
end $$;
revoke all on function new_demo(uuid,text) from public,anon,authenticated;

create function resolve_demo(token uuid) returns uuid language plpgsql security invoker
set search_path=pg_catalog,mira as $$
declare w uuid;
begin
 select s.world into strict w from demo_sessions s join worlds t on t.id=s.world
 where s.access_digest=sha256(uuid_send(token)) and t.mode='demo' and t.expires_at>now() for update of t;
 return w;
end $$;
revoke all on function resolve_demo(uuid) from public,anon,authenticated;
create or replace function simulate(w uuid,first_day date,n int) returns int
language plpgsql security invoker set search_path=pg_catalog,mira as $$
declare
 k bigint; last_day date; d date; done int:=0; initial boolean; p record;
 inbound_qty int; back_qty int; available int; potential int; ordered_qty int; cancels int;
 sent_qty int; return_qty int; paid int; paid_back int; balance int; lot int;
 season numeric; clicks_qty int; ad_cost numeric; ad_sales numeric; sale_price numeric;
 traffic int; ad_impressions int; ready boolean;
 event_name text; base_day date; cpc numeric; quality numeric; supply_cost numeric; conversion numeric; demand_factor numeric; before_conversion numeric; extra int;
begin
 if first_day is null or n is null or n not in (1,7,30) then raise exception 'Expected 1, 7 or 30 dated days'; end if;
 select seed,virtual_day into strict k,last_day from worlds
 where id=w and (expires_at is null or expires_at>now()) for update;
 select scenario,anchor into event_name,base_day from demo_sessions where world=w;
 event_name:=coalesce(event_name,'normal');
 if base_day is not null and (first_day<=base_day or first_day+n-1>base_day+30) then raise exception 'Demo window exceeded'; end if;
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
  if event_name<>'normal' then
   insert into business_events values(w,d,event_name,jsonb_build_object(
    'version',1,'start',base_day+1,'factor',case event_name
     when 'surge' then 1.85 when 'slump' then .55 when 'ad_crisis' then 2.4
     when 'cost' then 1.35 when 'freight' then 1.8 when 'war' then .76
     when 'returns' then .24 when 'conversion' then .52 when 'campaign' then .08
     when 'shortage' then .04 when 'delay' then 10 when 'excess' then 30 end));
  end if;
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
   supply_cost:=round(p.cost*case when event_name='cost' then 1.35 else 1 end,2);
   if event_name='excess' and d=base_day+1 then
    extra:=ceil(p.demand*30);
    insert into supplies values(w,p.sku,p.warehouse,gen_random_uuid(),extra,extra*supply_cost,d,d,d,'received');
    inbound_qty:=inbound_qty+extra;
   end if;
   available:=p.on_hand+inbound_qty+back_qty;
   -- Temporarily limit dispatches for two high-volume categories without destroying stock.
   if event_name='shortage' and p.category_id in (1,2) then available:=floor(available*.04); end if;
   quality:=case when event_name='campaign' and p.campaign=4 then .08
                 when event_name='ad_crisis' then .45 else 1 end;
   cpc:=round(p.bid*case when event_name='ad_crisis' then 2.4 else 1 end,2);
   conversion:=case when event_name='conversion' then .52 else 1 end;
   demand_factor:=case event_name when 'surge' then 1.85 when 'slump' then .55 else 1 end;
   ready:=available>0 and p.active;
   season:=case extract(month from d) when 11 then 1+.17*p.holiday_share
    when 12 then 1+.38*p.holiday_share when 1 then 1-.30*p.holiday_share else 1 end;
   sale_price:=round(p.price*(case when event_name='war' then .76 else 1 end)*(.96+.06*draw(k,d,p.sku,'price')),2);
   clicks_qty:=case when ready and p.enabled then least(floor(p.allocation/cpc),
    round(p.demand*(1.6+draw(k,d,p.sku,'clicks')*2.7)))::int else 0 end;
   ad_cost:=clicks_qty*cpc;
   ad_impressions:=round(clicks_qty/(.018+.025*draw(k,d,p.sku,'ctr')));
   before_conversion:=case when p.active then (
    p.demand*.73*season*(.65+.65*draw(k,d,p.sku,'demand'))*
    case when extract(isodow from d)>=6 then 1.12 else .97 end*
    (p.price/sale_price)*demand_factor+clicks_qty*.065*quality) else 0 end;
   potential:=floor(before_conversion*conversion+draw(k,d,p.sku,'round'));
   ordered_qty:=least(available,potential);
   cancels:=floor(ordered_qty*.064+draw(k,d,p.sku,'cancel'));
   sent_qty:=ordered_qty-cancels;
   paid:=least(sent_qty,clicks_qty,floor(clicks_qty*.072*quality*conversion+draw(k,d,p.sku,'paid'))::int);
   return_qty:=floor((sent_qty-paid)*(case when event_name='returns' then .24 else .045 end)+draw(k,d,p.sku,'returns'));
   paid_back:=floor(paid*(case when event_name='returns' then .24 else .045 end)+draw(k,d,p.sku,'adreturns'));
   balance:=p.on_hand+inbound_qty+back_qty-sent_qty;
   insert into order_cohorts(world,ordered,sku,batch,units,price,unit_cost,cancelled,shipped)
    select w,d,p.sku,b,q,sale_price,supply_cost,b=5,case when b<>5 then d end
    from (values (1,sent_qty-paid-return_qty),(2,return_qty),(3,paid-paid_back),(4,paid_back),(5,cancels)) v(b,q)
    where q>0;
   insert into inventory_movements(world,day,sku,warehouse,event_id,kind,units)
    select w,d,p.sku,p.warehouse,gen_random_uuid(),kind,q from
    (values ('receipt',inbound_qty),('return',back_qty),('ship',sent_qty)) v(kind,q) where q>0;
   update inventory set on_hand=balance where world=w and sku=p.sku and warehouse=p.warehouse;
   insert into stock_days values(w,d,p.sku,p.warehouse,p.on_hand,inbound_qty,back_qty,
     sent_qty,balance,potential-ordered_qty,balance*supply_cost);
   if p.active and balance<=p.reorder_units and not exists(
    select from supplies where world=w and sku=p.sku and received is null) then
    lot:=ceil(p.demand*(p.lead_days+19))-balance;
    insert into supplies values(w,p.sku,p.warehouse,gen_random_uuid(),greatest(1,lot),
     greatest(1,lot)*supply_cost,d,d+p.lead_days+case when event_name='delay' then 10 else 0 end,null,'ordered');
   end if;
   traffic:=clicks_qty+(case when event_name='conversion' then ceil(before_conversion)::int else potential end)*7;
   insert into daily_sales values(w,d,p.sku,ad_impressions+(traffic-clicks_qty)/7*180,traffic,0,0,0,0,0,0,0,0,0);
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

create function run_demo(token uuid, first_day date,n int) returns int
language sql security invoker set search_path=pg_catalog,mira as $$
 select mira.simulate(mira.resolve_demo(token),first_day,n)
$$;
create function demo_metrics(token uuid) returns table(
 day date,orders numeric,revenue numeric,profit numeric,spend numeric,refunds numeric,capital numeric,missed bigint)
language plpgsql security invoker set search_path=pg_catalog,mira as $$
declare w uuid:=resolve_demo(token);
begin
 return query
 select f.day,f.orders::numeric,f.revenue,f.operating_profit,f.advertising,f.refunds,s.capital,s.missed
 from daily_financials f join (
  select x.day,sum(x.capital) capital,sum(x.lost_orders) missed from stock_days x where x.world=w group by x.day
 ) s on s.day=f.day where f.world=w order by f.day;
end $$;

-- Only demo worlds registered here may be removed.
create function discard_demo(w uuid) returns void language plpgsql
security invoker set search_path=pg_catalog,mira as $$
begin
 perform 1 from worlds t join demo_sessions s on s.world=t.id where t.id=w and t.mode='demo' for update of t;
 if not found then raise exception 'Unknown demo'; end if;
 delete from recommendation_products where world=w;
 delete from ai_recommendations where world=w;
 delete from ai_reports where world=w;
 delete from agent_logs where world=w;
 delete from business_events where world=w;
 delete from daily_advertising where world=w;
 delete from expenses where world=w;
 delete from order_cohorts where world=w;
 delete from daily_sales where world=w;
 delete from stock_days where world=w;
 delete from inventory_movements where world=w;
 delete from supplies where world=w;
 delete from inventory where world=w;
 delete from tariffs where world=w;
 delete from simulation_runs where world=w;
 delete from demo_sessions where world=w;
 delete from worlds where id=w and mode='demo';
end $$;
create function reset_demo(token uuid) returns void language sql
security invoker set search_path=pg_catalog,mira as $$
 select mira.discard_demo(mira.resolve_demo(token))
$$;
create function expire_demos() returns int language plpgsql
security invoker set search_path=pg_catalog,mira as $$
declare w uuid; total int:=0;
begin
 for w in select t.id from worlds t join demo_sessions s on s.world=t.id
 where t.expires_at<=now() and t.mode='demo' order by t.expires_at limit 5 for update of t skip locked
 loop perform discard_demo(w); total:=total+1; end loop;
 return total;
end $$;
revoke all on function run_demo(uuid,date,int),demo_metrics(uuid),discard_demo(uuid),reset_demo(uuid),expire_demos() from public,anon,authenticated;
