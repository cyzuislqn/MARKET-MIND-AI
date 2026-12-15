begin;
set local search_path=mira,pg_catalog;
do $$declare t uuid; k text; target text; v int; d date; ctrl uuid; baseline numeric; actual numeric;begin
ctrl:=mira.new_demo(gen_random_uuid(),'normal');
select virtual_day+1 into d from worlds where id=ctrl;
perform simulate(ctrl,d,1);
for k,target,v in select * from (values('price','MC-DC-001',10),('budget','MIRA · группа 12',-50),('pause','MIRA · группа 12',0),('supply','MC-DC-001',35)) q loop
t:=mira.new_demo(gen_random_uuid(),'normal');

perform attach_trial(t,jsonb_build_object('kind',k,'target',target,'value',v));
perform simulate(t,d,1);
-- The control spends more than half of campaign 12's budget on this seeded day.
if k='price' then
 select max(price) into baseline from order_cohorts where world=ctrl and ordered=d and sku=target;
 select max(price) into actual from order_cohorts where world=t and ordered=d and sku=target;
 if baseline is null or actual is null or abs(actual-baseline*1.10)>.02 then
  raise exception 'price failed % %', baseline,actual;
 end if;
elsif k in ('budget','pause') then
 select sum(spend) into baseline from daily_advertising where world=ctrl and day=d and campaign=12;
 select sum(spend) into actual from daily_advertising where world=t and day=d and campaign=12;
 if coalesce(baseline,0)<=0 or actual is null or
    (k='budget' and not (actual>0 and actual<baseline and actual<=(select budget*.5 from advertising_campaigns where title=target))) or (k='pause' and actual<>0) then
  raise exception 'campaign failed % % %',k,baseline,actual;
 end if;
end if;
if k='supply' and not exists(select from supplies where world=t and sku=target and units=v and ordered=d) then raise exception 'missing supply';end if;
perform discard_demo(t);
end loop;
perform discard_demo(ctrl);
end $$;
select 'passed' status;
rollback;
