set local search_path=mira,pg_catalog;
create table api_limits(bucket timestamptz,client text,kind text,used int not null,primary key(bucket,client,kind));
alter table api_limits enable row level security;
revoke all on api_limits from public,anon,authenticated;
create function consume(client_id text,action_name text,cap int) returns void language plpgsql
security invoker set search_path=pg_catalog,mira as $$
declare hits int;
begin
 insert into api_limits values(date_trunc('hour',now()),client_id,action_name,1)
 on conflict(bucket,client,kind) do update set used=api_limits.used+1 returning used into hits;
 if hits>cap then raise exception 'limit' using errcode='PT429'; end if;
end $$;
revoke all on function consume(text,text,int) from public,anon,authenticated;

-- Compact positional records, one per SKU and simulation day. No world IDs or scenario fields.
create function web_data(w uuid,after_day date) returns jsonb language sql stable security invoker
set search_path=pg_catalog,mira as $$
with fees as (
 select day,sku,sum(amount) filter(where kind='commission') fee,
 sum(amount) filter(where kind='delivery') delivery,sum(amount) filter(where kind='reverse') back,
 sum(amount) filter(where kind='storage') storage,sum(amount) filter(where kind='packing') packing,
 sum(amount) filter(where kind='other') other
 from expenses where world=w and day>after_day and sku is not null group by day,sku
), adv as (
 select day,sku,sum(impressions) shows,sum(clicks) clicks,sum(orders) paid,sum(attributed) attributed
 from daily_advertising where world=w and day>after_day group by day,sku
), units as (
 select ordered,sku,max(price) price,max(unit_cost) unit_cost from order_cohorts
 where world=w and ordered>after_day group by ordered,sku
), packed as (
 select f.day,jsonb_agg(jsonb_build_array(f.sku,f.orders,f.bought,f.returned,f.order_value,
 f.gross,f.refunds,f.revenue,f.net_cogs,f.advertising,f.contribution,s.closing,s.capital,s.sent,s.lost_orders,
 e.fee,e.delivery,e.back,e.storage,e.packing,e.other,a.shows,a.clicks,a.paid,a.attributed,
 f.cancelled,f.views,f.impressions,u.price,u.unit_cost,s.warehouse) order by f.sku) as rows_by_sku
 from sku_financials f join stock_days s using(world,day,sku)
 left join fees e using(day,sku) left join adv a using(day,sku) left join units u on u.ordered=f.day and u.sku=f.sku
 where f.world=w and f.day>after_day group by f.day
)
select jsonb_build_object(
 'days',(select coalesce(jsonb_agg(jsonb_build_object('day',t.day,'overhead',t.overhead,
 'profit',t.operating_profit,'revenue',t.revenue,'rows',p.rows_by_sku) order by t.day),'[]')
 from daily_financials t join packed p using(day) where t.world=w and t.day>after_day),
 'catalog',(select jsonb_agg(jsonb_build_object('sku',p.sku,'name',p.title,'category',c.title,
 'price',p.price,'cost',p.cost,'lead',p.lead_days,'campaign',a.title,'warehouse',h.title,
 'risk',r.risk,'left',r.days_left,'eta',r.eta,'incoming',r.incoming) order by p.sku)
 from inventory i join products p using(sku) join categories c on c.id=p.category_id
 join warehouses h on h.id=i.warehouse join campaign_products cp using(sku)
 join advertising_campaigns a on a.id=cp.campaign left join inventory_outlook r on r.sku=p.sku and r.world=i.world
 where i.world=w),
 'supplies',(select coalesce(jsonb_agg(jsonb_build_object('sku',sku,'qty',units,'amount',amount,'ordered',ordered,
 'eta',eta,'received',received) order by ordered desc),'[]') from supplies where world=w)
);
$$;
revoke all on function web_data(uuid,date) from public,anon,authenticated;

create function public.mira_web(op text,client_id text,access_id uuid default null,control_id uuid default null,
 choice text default null,offset_day int default null) returns jsonb
language plpgsql security definer set search_path=pg_catalog,mira as $$
declare w uuid; c uuid; start_day date; result jsonb; last_day date; t uuid;
begin
 if client_id is null or length(client_id)<>64 or op is null or op not in ('main','create','data','step','control','reset') then
  raise exception 'invalid' using errcode='PT400'; end if;
 perform consume(client_id,'calls',480);
 if op='main' then
  perform consume(client_id,'reads',36);
  select id,virtual_day into strict w,last_day from worlds where mode='main';
  return web_data(w,last_day-90)||jsonb_build_object('anchor',last_day);
 end if;
 if access_id is null or control_id is null or access_id=control_id then raise exception 'invalid' using errcode='PT403'; end if;
 if op='create' then
  perform pg_advisory_xact_lock(481519);
  perform consume(client_id,'starts',4);
  perform consume('all','starts',20);
  if (select count(*) from demo_sessions)>=6 then raise exception 'capacity' using errcode='PT429'; end if;
  w:=new_demo(access_id,choice);
  c:=new_demo(control_id,'normal');
  return (select jsonb_build_object('anchor',virtual_day,'expires',expires_at) from worlds where id=w);
 end if;
 w:=resolve_demo(access_id);
 c:=resolve_demo(control_id);
 select anchor into strict start_day from demo_sessions where world=w;
 if op='reset' then
  perform discard_demo(w); perform discard_demo(c); return jsonb_build_object('reset',true);
 elsif op in ('step','control') then
  if offset_day is null or offset_day not between 1 and 30 then raise exception 'invalid' using errcode='PT400'; end if;
  t:=case when op='step' then w else c end;
  select virtual_day into strict last_day from worlds where id=t;
  if start_day+offset_day>last_day+1 then raise exception 'gap' using errcode='PT409'; end if;
  if start_day+offset_day>last_day then
   perform consume(client_id,'days',120);
   perform simulate(t,start_day+offset_day,1);
  end if;
  return jsonb_build_object('completed',offset_day);
 end if;
 perform consume(client_id,'data',45);
 result:=web_data(w,start_day);
 return result||jsonb_build_object('anchor',start_day,'expires',(select expires_at from worlds where id=w),
 'control',(select coalesce(jsonb_agg(jsonb_build_object('day',day,'orders',orders,'profit',operating_profit,
 'revenue',revenue,'ads',advertising) order by day),'[]') from daily_financials where world=c and day>start_day));
exception when no_data_found then raise exception 'expired' using errcode='PT410';
end $$;
revoke all on function public.mira_web(text,text,uuid,uuid,text,int) from public,anon,authenticated;
grant execute on function public.mira_web(text,text,uuid,uuid,text,int) to service_role;
create extension if not exists pg_cron;
select cron.schedule('mira-cleanup','*/5 * * * *',$job$
 select mira.expire_demos();
 delete from mira.api_limits where bucket<now()-interval '2 hours';
$job$);
