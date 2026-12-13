begin;
do $$
declare
 a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); wa uuid; wb uuid;
 src uuid; anchor_day date; total numeric; before_stock bigint; label text;
begin
 select id,virtual_day into strict src,anchor_day from mira.worlds where mode='main';
 select sum(on_hand) into before_stock from mira.inventory where world=src;
 select sum(operating_profit) into total from mira.daily_financials where world=src;
 wa:=mira.new_demo(a,'normal');
 wb:=mira.new_demo(b,'random');
 select scenario into strict label from mira.demo_sessions where world=wb;
 if label='normal' or label='random' or wa=wb then raise exception 'Wrong fork'; end if;
 if exists(select sku,warehouse,on_hand from mira.inventory where world=src
  except select sku,warehouse,on_hand from mira.inventory where world=wb)
 then raise exception 'Stock snapshot'; end if;
 if exists(select day,revenue,operating_profit from mira.daily_financials where world=src and day>anchor_day-14
  except select day,revenue,profit from mira.demo_metrics(a)) then raise exception 'Snapshot financials'; end if;
 if mira.run_demo(a,anchor_day+1,1)<>1 then raise exception 'Not started'; end if;
 if mira.run_demo(a,anchor_day+1,1)<>0 then raise exception 'Duplicate run'; end if;
 if (select max(day) from mira.demo_metrics(b))<>anchor_day then raise exception 'Leaked day'; end if;
 perform mira.run_demo(b,anchor_day+1,1);
 if not exists(select from mira.business_events where world=wb and scenario=label)
 or exists(select from mira.business_events where world=wa) then raise exception 'Event scope'; end if;
 begin
  perform mira.resolve_demo(wb);
  raise exception 'World ID used as secret';
 exception when no_data_found then null; end;
 begin
  perform mira.discard_demo(src);
  raise exception 'Main deletion permitted';
 exception when raise_exception then if sqlerrm<>'Unknown demo' then raise; end if; end;
 if has_table_privilege('anon','mira.demo_sessions','SELECT')
 or has_table_privilege('authenticated','mira.business_events','SELECT')
 or exists(select from pg_proc f where pronamespace='mira'::regnamespace
 and (has_function_privilege('anon',f.oid,'EXECUTE') or has_function_privilege('authenticated',f.oid,'EXECUTE')))
 then raise exception 'Public grant'; end if;
 perform mira.reset_demo(a);
 if exists(select from mira.worlds where id=wa) or mira.resolve_demo(b)<>wb then raise exception 'Bad reset'; end if;
 update mira.worlds set expires_at=now()-interval '1 minute' where id=wb;
 begin perform mira.resolve_demo(b); raise exception 'Expired session'; exception when no_data_found then null; end;
 perform mira.expire_demos();
 if exists(select from mira.worlds where id=wb)
 or (select sum(on_hand) from mira.inventory where world=src) is distinct from before_stock
 or (select sum(operating_profit) from mira.daily_financials where world=src) is distinct from total
 or (select virtual_day from mira.worlds where id=src) is distinct from anchor_day then raise exception 'Isolation'; end if;
end $$;
select 'demo isolation passed' as status;
rollback;
