begin;
do $$
declare x jsonb; rev numeric; op_profit numeric;
begin
 if has_function_privilege('anon','mira.web_control(uuid,date)','EXECUTE') or
 has_function_privilege('authenticated','mira.web_control(uuid,date)','EXECUTE') or
 has_function_privilege('anon','public.mira_web(text,text,uuid,uuid,text,int)','EXECUTE') or
 has_function_privilege('authenticated','public.mira_web(text,text,uuid,uuid,text,int)','EXECUTE')
 then raise exception 'Unexpected web grant'; end if;
 x:=public.mira_web('main',repeat('1',64));
 if jsonb_array_length(x->'days')<>90 or jsonb_array_length(x->'catalog')<>150 or
 exists(select from jsonb_array_elements(x->'days') d where jsonb_array_length(d->'rows')<>150)
 then raise exception 'Malformed history'; end if;
 select sum((d->>'revenue')::numeric),sum((d->>'profit')::numeric) into rev,op_profit
 from jsonb_array_elements(x->'days') d where (d->>'day')::date>(x->>'anchor')::date-30;
 if x->>'anchor'='2026-12-13' and (rev<>21979186.08 or op_profit<>3263360.19)
 then raise exception 'Baseline mismatch'; end if;
 perform mira.consume('test','start',1);
 begin perform mira.consume('test','start',1); raise exception 'Limit not applied';
 exception when sqlstate 'PT429' then null; end;
end $$;
select 'web checks passed' status;
rollback;
