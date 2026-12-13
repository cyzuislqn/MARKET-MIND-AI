-- Keep reporting plans independent from the small writes used by the simulator.
-- Avoid repeated scans of financial views when a new world has no planner statistics.
alter function mira.web_data(uuid,date) set enable_nestloop = off;
alter function mira.web_data(uuid,date) set jit = off;
create function mira.web_control(c uuid,start_day date) returns jsonb
language sql stable security invoker set search_path=pg_catalog,mira
set enable_nestloop=off set jit=off as $$
select coalesce(jsonb_agg(jsonb_build_object('day',day,'orders',orders,'profit',operating_profit,
 'revenue',revenue,'ads',advertising) order by day),'[]') from daily_financials where world=c and day>start_day
$$;
revoke all on function mira.web_control(uuid,date) from public,anon,authenticated;

create or replace function public.mira_web(op text,client_id text,access_id uuid default null,control_id uuid default null,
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
 'control',web_control(c,start_day));
exception when no_data_found then raise exception 'expired' using errcode='PT410';
end $$;
revoke all on function public.mira_web(text,text,uuid,uuid,text,int) from public,anon,authenticated;
grant execute on function public.mira_web(text,text,uuid,uuid,text,int) to service_role;
