set local search_path=mira,pg_catalog;
create table decision_trials(world uuid primary key references worlds on delete cascade,action jsonb not null);
alter table decision_trials enable row level security;
revoke all on decision_trials from public,anon,authenticated;
create or replace function simulate(w uuid,first_day date,n int) returns int
language plpgsql security invoker set search_path=pg_catalog,mira as $$
declare
 policy jsonb;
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
 select action into policy from decision_trials where world=w;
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
    a.active and not coalesce(policy->>'kind'='pause' and policy->>'target'=a.title,false) as enabled,
    a.budget*(case when policy->>'kind'='budget' and policy->>'target'=a.title then 1+(policy->>'value')::numeric/100 else 1 end)/(select count(*) from campaign_products z where z.campaign=a.id) as allocation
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
   sale_price:=round(p.price*(case when policy->>'kind'='price' and policy->>'target'=p.sku then 1+(policy->>'value')::numeric/100 else 1 end)*(case when event_name='war' then .76 else 1 end)*(.96+.06*draw(k,d,p.sku,'price')),2);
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

create function mira.attach_trial(w uuid,action jsonb) returns void language plpgsql set search_path=pg_catalog,mira as $$
declare k text:=action->>'kind'; t text:=action->>'target'; v int:=(action->>'value')::int;
begin
 if not exists(select from worlds join demo_sessions on world=id where id=w and mode='demo' and virtual_day=anchor and scenario='normal')
 or v is null or not coalesce(
 (k in ('price','supply') and exists(select from products where sku=t) and
 ((k='price' and v between -30 and 30 and v<>0) or (k='supply' and v between 1 and 5000)))
 or (k in ('budget','pause') and exists(select from advertising_campaigns where title=t) and
 ((k='budget' and v between -80 and 100 and v<>0) or (k='pause' and v=0))),false)
 then raise exception 'invalid trial' using errcode='PT400'; end if;
 insert into decision_trials values(w,action);
 if k='supply' then
 insert into supplies select w,i.sku,i.warehouse,gen_random_uuid(),v,v*p.cost,d.anchor+1,d.anchor+1+p.lead_days,null,'ordered'
 from inventory i join products p using(sku) join demo_sessions d using(world) where i.world=w and i.sku=t;
 end if;
end $$;
revoke all on function mira.attach_trial(uuid,jsonb) from public,anon,authenticated;

set local search_path=mira,pg_catalog;
create table ai_conversations(id uuid primary key default gen_random_uuid(), owner_id uuid not null references auth.users on delete cascade, scope text not null,title text not null,pinned boolean default false, summary text default '', updated timestamptz default now());
create table ai_runs(id uuid primary key, conversation uuid not null references ai_conversations on delete cascade, period jsonb, status text default 'running',started timestamptz default now(),duration int,tokens int default 0, requests int default 0);
create table ai_messages(id bigint generated always as identity primary key, run uuid not null references ai_runs on delete cascade,role text,body text);
create table ai_tool_calls(id bigint generated always as identity primary key,run uuid not null references ai_runs on delete cascade,detail jsonb);
create table ai_decisions(id uuid primary key default gen_random_uuid(),run uuid not null references ai_runs on delete cascade, details jsonb,status text default 'Новая', comment text default '',created timestamptz default now());
create table ai_evaluations(id uuid primary key default gen_random_uuid(), decision uuid references ai_decisions on delete cascade,run uuid references ai_runs on delete cascade,world uuid references worlds on delete set null, horizon int, result jsonb, created timestamptz default now());
create table ai_usage(owner_id uuid references auth.users on delete cascade,d date,requests int default 0,tokens int default 0,primary key(owner_id,d));
do $$declare t text;begin foreach t in array array['ai_conversations','ai_runs','ai_messages','ai_tool_calls','ai_decisions','ai_evaluations','ai_usage'] loop
 execute format('alter table mira.%I enable row level security',t);
 execute format('revoke all on mira.%I from public,anon,authenticated',t);
end loop;end $$;
create function public.mira_private(u uuid,s uuid,op text,p jsonb default '{}',x uuid default null,y uuid default null) returns jsonb
language plpgsql security definer set search_path=pg_catalog,mira set jit=off as $$
declare cid uuid:=(p->>'cid')::uuid; rid uuid:=(p->>'rid')::uuid; rec uuid:=(p->>'rec')::uuid; sc text:=coalesce(x::text,'base'); z jsonb; z_trial jsonb; w uuid; c uuid; h int; n int; day0 date;
begin
 if not public.mira_owner(u,s) then raise exception 'owner' using errcode='PT403'; end if;
 if op in ('main','data','step','control','create','reset','trial') then
 z:=public.mira_web(case when op='trial' then 'create' else op end,encode(sha256(uuid_send(u)),'hex'),x,y,case when op='trial' then 'normal' else p->>'choice' end,(p->>'day')::int);
 if op='trial' then
 select a.details->'action',a.run into strict z,rid from ai_decisions a join ai_runs r on r.id=a.run join ai_conversations b on b.id=r.conversation where b.owner_id=u and a.id=rec;
 h:=(p->>'horizon')::int;
 if h is null or h not in (7,14,30) or p->>'confirm' is distinct from 'true' then raise exception 'confirm' using errcode='PT400'; end if;
 w:=resolve_demo(x);
 perform attach_trial(w,z);
 insert into ai_evaluations(decision,run,world,horizon) values(rec,rid,w,h);
 return (select jsonb_build_object('expires',expires_at) from worlds where id=w);
 end if;
 if op='data' then
 w:=resolve_demo(x);c:=resolve_demo(y);
 select anchor into day0 from demo_sessions where world=w;
 select horizon into h from ai_evaluations where world=w;
 if h is not null then
 z:=z||jsonb_build_object('horizon',h);
 if jsonb_array_length(z->'days')=h and jsonb_array_length(z->'control')=h then
 select jsonb_agg(to_jsonb(k)-'is_trial' order by is_trial desc) into z_trial from (
 select f.world=w is_trial,sum(f.revenue) revenue,sum(f.operating_profit) profit,sum(f.orders) orders,sum(f.advertising) ads,sum(f.contribution)/nullif(sum(f.revenue),0) margin,
 (select sum(closing) from stock_days where world=f.world and day=day0+h) stock,
 (select sum(lost_orders) from stock_days where world=f.world and day>day0 and day<=day0+h) missed,
 sum(f.refunds) refunds from daily_financials f where f.world in(w,c) and f.day>day0 and f.day<=day0+h group by f.world) k;
 update ai_evaluations set result=z_trial where world=w;
 z:=z||jsonb_build_object('trial',z_trial);
 end if; end if;
 end if;
 return z;
 end if;
 if cid is not null and not exists(select from ai_conversations where id=cid and owner_id=u and scope=sc) then raise no_data_found;end if;
 if op='list' then
 return jsonb_build_object('threads',(select coalesce(jsonb_agg(to_jsonb(k)),'[]') from (select id,title,pinned,updated from ai_conversations where owner_id=u and scope=sc order by pinned desc,updated desc limit 100) k),
 'usage',(select jsonb_build_object('requests',requests,'tokens',tokens) from ai_usage where owner_id=u and d=current_date));
 elsif op='decisions' then
 return (select coalesce(jsonb_agg(to_jsonb(k)),'[]') from (select a.*,r.period,(select jsonb_agg(jsonb_build_object('days',horizon,'result',result,'created',created) order by created desc) from ai_evaluations where decision=a.id and result is not null) trials from ai_decisions a join ai_runs r on a.run=r.id join ai_conversations b on b.id=r.conversation where b.owner_id=u order by a.created desc limit 60) k);
 elsif op='status' then
 update ai_decisions a set status=p->>'status',comment=left(p->>'comment',1000) from ai_runs r join ai_conversations b on b.id=r.conversation where a.run=r.id and a.id=rec and b.owner_id=u and p->>'status' in ('Новая','На рассмотрении','Одобрена','Отклонена','В работе','Выполнена');
 if not found then raise no_data_found;end if;
 elsif op='thread' then
 return jsonb_build_object('summary',(select summary from ai_conversations where id=cid),'runs',(select coalesce(jsonb_agg(to_jsonb(k) order by k.started),'[]') from (select r.id,r.status,r.period,r.duration,r.tokens,r.requests,r.started,
 (select jsonb_agg(jsonb_build_object('role',role,'text',body) order by id) from ai_messages where run=r.id) messages,
 (select jsonb_agg(detail order by id) from ai_tool_calls where run=r.id) calls from ai_runs r where conversation=cid order by started desc limit 16) k));
 elsif op='delete' then delete from ai_conversations where id=cid;
 elsif op='edit' then update ai_conversations set title=coalesce(nullif(left(trim(p->>'title'),100),''),title),pinned=coalesce((p->>'pin')::boolean,pinned) where id=cid;
 elsif op='begin' then
 perform consume(u::text,'runs',8);
 if cid is null then insert into ai_conversations(owner_id,scope,title) values(u,sc,left(p->>'question',70)) returning id into cid; end if;
 update ai_conversations set updated=now() where id=cid;
 update ai_runs set status='timeout' where conversation=cid and status='running' and started<now()-interval '2 minutes';
 if exists(select from ai_runs where conversation=cid and status='running') then raise exception 'busy' using errcode='PT409';end if;
 insert into ai_runs(id,conversation,period) values(rid,cid,p->'period');
 insert into ai_messages(run,role,body) values(rid,'user',p->>'question');
 return to_jsonb(cid);
 elsif exists(select from ai_runs where id=rid and conversation=cid and status='running') then
 if op='reserve' then
 perform consume(u::text,'model',24);
 insert into ai_usage(owner_id,d,requests) values(u,current_date,1) on conflict(owner_id,d) do update set requests=ai_usage.requests+1 returning requests into n;
 if n>40 or exists(select from ai_usage where owner_id=u and d=current_date and tokens>=120000) then raise exception 'quota' using errcode='PT429';end if;
 update ai_runs set requests=requests+1 where id=rid;
 elsif op='meter' then
 n:=(p->>'tokens')::int;
 update ai_usage set tokens=tokens+n where owner_id=u and d=current_date;
 update ai_runs set tokens=tokens+n where id=rid;
 elsif op='call' then insert into ai_tool_calls(run,detail) values(rid,p->'detail');
 elsif op='finish' then
 update ai_runs set status=p->>'state',duration=(p->>'elapsed')::int where id=rid;
 if p->>'state'='done' then
 insert into ai_messages(run,role,body) values(rid,'model',p->>'answer');
 update ai_conversations set summary=left(p->>'summary',1200) where id=cid;
 insert into ai_decisions(run,details) select rid,value from jsonb_array_elements(p->'ideas');
 end if;
 else raise no_data_found;end if;
 else raise no_data_found; end if;
 return '{}'::jsonb;
exception when no_data_found then raise exception 'missing' using errcode='PT410';
end $$;
revoke all on function public.mira_private(uuid,uuid,text,jsonb,uuid,uuid) from public,anon,authenticated;
grant execute on function public.mira_private(uuid,uuid,text,jsonb,uuid,uuid) to service_role;
