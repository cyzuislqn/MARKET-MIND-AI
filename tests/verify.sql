select count(*) as products,count(distinct sku) as skus,count(distinct title) as titles,
(select array_agg(n order by category_id) from (select category_id,count(*) n from mira.products group by category_id)s) counts,
count(*) filter(where cost>=price or demand<=0 or reorder_units<demand*lead_days) invalid,
(select count(*) from mira.warehouses) warehouses,
(select count(*) from mira.advertising_campaigns) campaigns,
(select count(distinct sku) from mira.campaign_products) covered,
(select count(*) from pg_tables where schemaname='mira') tables,
(select count(*) from pg_tables where schemaname='mira' and not rowsecurity) no_rls,
(select count(*) from pg_tables t cross join (values('anon'),('authenticated')) r(role_name) where schemaname='mira' and (has_table_privilege(role_name,'mira.'||tablename,'INSERT,UPDATE,DELETE,TRUNCATE') or (tablename not in ('products','categories') and has_table_privilege(role_name,'mira.'||tablename,'SELECT')))) unsafe_grants
from mira.products;
begin;
do $$ begin
 begin
  update mira.products set price=-1 where sku='MC-PN-001';
  raise exception 'negative price accepted';
 exception when check_violation then null; end;
 begin
  update mira.products set category_id=-1 where sku='MC-PN-001';
  raise exception 'missing category accepted';
 exception when foreign_key_violation then null; end;
 begin
  insert into mira.products select * from mira.products limit 1;
  raise exception 'duplicate accepted';
 exception when unique_violation then null; end;
end $$;
set local role anon;
do $$ begin
 begin
 update mira.products set price=1 where false;
 raise exception 'write allowed';
 exception when insufficient_privilege then null; end;
 begin
 perform 1 from mira.agent_logs;
 raise exception 'logs visible';
 exception when insufficient_privilege then null; end;
end $$;
select count(*) visible,bool_and(is_demo) marked from public.mira_catalog;
rollback;
