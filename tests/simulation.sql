begin;
do $$
declare a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); d date:='2026-09-15'; i int;
begin
 perform mira.init_shop(a,20260915,d);
 perform mira.init_shop(b,20260915,d);
 if mira.simulate(a,d,7)<>7 then raise exception 'Week'; end if;
 if mira.simulate(a,d,7)<>0 then raise exception 'Replay'; end if;
 for i in 0..6 loop perform mira.simulate(b,d+i,1); end loop;
 if (select count(*) from mira.daily_sales where world=a)<>1050 or
 (select count(*) from mira.stock_days where world=b)<>1050 or
 exists(select day,sku,orders,bought,returned,gross,refunds,net_cogs from mira.daily_sales where world=a
 except select day,sku,orders,bought,returned,gross,refunds,net_cogs from mira.daily_sales where world=b)
 or exists(select day,revenue,operating_profit from mira.daily_financials where world=a
 except select day,revenue,operating_profit from mira.daily_financials where world=b)
 or exists(select day,sku,closing from mira.stock_days where world=a
 except select day,sku,closing from mira.stock_days where world=b)
 then raise exception 'Seed or batching mismatch'; end if;
 begin
  perform mira.simulate(a,d+8,1);
  raise exception 'Gap accepted';
 exception when raise_exception then
  if sqlerrm not like 'Non-contiguous day%' then raise; end if;
 end;
 if has_function_privilege('anon','mira.simulate(uuid,date,int)','execute')
 or has_function_privilege('authenticated','mira.simulate(uuid,date,int)','execute')
 or has_function_privilege('anon','mira.init_shop(uuid,bigint,date,boolean)','execute')
 then raise exception 'Unexpected execution privilege'; end if;
end $$;
select 'simulation checks passed' as status;
rollback;
