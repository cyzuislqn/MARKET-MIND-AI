begin;
do $$
declare w uuid:=gen_random_uuid(); d date:='2026-01-30'; s text:='MC-PN-001'; f record;
begin
 insert into mira.worlds values(w,'demo',1,d,now()+interval '1 hour');
 insert into mira.simulation_runs(world,day,operation) select w,d+i,gen_random_uuid() from generate_series(0,3) i;
 insert into mira.tariffs values(w,d,.10,40,30,.06),(w,d+2,.12,50,35,null);
 insert into mira.order_cohorts values
 (w,s,d,1,1,900,350,false,d,d,null,false),
 (w,s,d,2,1,100,40,false,d,d,d,true),
 (w,s,d+1,1,1,500,200,false,d+1,d+1,d+2,true),
 (w,s,d+1,2,1,700,300,true,null,null,null,false);
 perform mira.refresh_finance(w,d);
 insert into mira.daily_advertising values(w,d,s,1,1000,20,90,2,900);
 insert into mira.expenses values(w,d,null,'overhead',60);
 perform mira.refresh_finance(w,d);
 select * into strict f from mira.daily_financials where world=w and day=d;
 if row(f.orders,f.order_value,f.revenue,f.net_cogs,f.variable_expenses,f.advertising,f.contribution,f.operating_profit,f.estimated_tax,f.avg_ticket)
 is distinct from row(2::numeric,1000::numeric,900::numeric,350::numeric,200::numeric,90::numeric,260::numeric,200::numeric,54::numeric,500::numeric)
 then raise exception 'P&L mismatch %',f; end if;
 if not exists(select from mira.sku_financials where world=w and day=d and sku=s and ctr=.02 and cpc=4.5 and cpa=45 and roas=10 and ad_share=.1)
 then raise exception 'Ad metrics'; end if;
 perform mira.refresh_finance(w,d+1);
 perform mira.refresh_finance(w,d+2);
 perform mira.refresh_finance(w,d+3);
 if not exists(select from mira.cohort_metrics where world=w and ordered=d+1 and sku=s and buyout_rate=.5 and return_rate=1)
 then raise exception 'Cohort mismatch'; end if;
 if not exists(select from mira.daily_financials where world=w and day=d+1 and revenue=500 and operating_profit=210)
 then raise exception 'Prior period'; end if;
 if not exists(select from mira.daily_financials where world=w and day=d+2 and orders=0 and revenue=-500 and net_cogs=-200 and operating_profit=-275 and estimated_tax is null)
 then raise exception 'Late return'; end if;
 if not exists(select from mira.daily_financials where world=w and day=d+3 and margin is null and avg_ticket is null and ad_share is null and operating_profit=0)
 then raise exception 'Empty day'; end if;
 if (select count(*) from mira.daily_sales where world=w)<>600 then raise exception 'Replay'; end if;
 if has_function_privilege('anon','mira.refresh_finance(uuid,date)','execute') or has_function_privilege('authenticated','mira.refresh_finance(uuid,date)','execute')
 then raise exception 'Unsafe execution'; end if;
end $$;
select 'finance checks passed' as status;
rollback;
