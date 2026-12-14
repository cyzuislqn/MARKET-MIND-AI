begin;
set local search_path=mira,pg_catalog;
do $$declare t uuid; k text; target text; v int; d date;begin
for k,target,v in select * from (values('price','MC-DC-001',10),('budget','MIRA · группа 29',-20),('pause','MIRA · группа 29',0),('supply','MC-DC-001',35)) q loop
t:=mira.new_demo(gen_random_uuid(),'normal');
select virtual_day+1 into d from worlds where id=t;
perform attach_trial(t,jsonb_build_object('kind',k,'target',target,'value',v));
perform simulate(t,d,1);
if k='pause' and (select sum(spend) from daily_advertising where world=t and day=d and campaign=29)<>0 then raise exception 'pause failed';end if;
if k='supply' and not exists(select from supplies where world=t and sku=target and units=v and ordered=d) then raise exception 'missing supply';end if;
perform discard_demo(t);
end loop;
end $$;
select 'passed' status;
rollback;
