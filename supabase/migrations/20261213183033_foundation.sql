create schema mira;
revoke all on schema mira from public, anon, authenticated;
set local search_path=mira,pg_catalog;
create table categories(id int primary key, title text unique not null, benchmark numeric(10,2) not null check(benchmark>0), holiday_share numeric not null check(holiday_share between 0 and 1));
create table products(
 sku text primary key check(sku ~ '^MC-[A-Z]{2}-[0-9]{3}$'), category_id int not null references categories,
 title text unique not null, description text not null, price numeric(12,2) not null check(price>0),
 cost numeric(12,2) not null check(cost>0), grams int not null check(grams>0),
 length_cm int not null check(length_cm>0), width_cm int not null check(width_cm>0), height_cm int not null check(height_cm>0),
 demand numeric(9,3) not null check(demand>0), bid numeric(8,2) not null check(bid>0),
 lead_days int not null check(lead_days>0), reorder_units int not null check(reorder_units>0),
 active boolean not null default true, created_at timestamptz not null default now());
create index product_category on products(category_id);
create table warehouses(id int primary key,title text not null unique,capacity int not null check(capacity>0));
create table advertising_campaigns(id int primary key,title text unique not null,kind text not null,budget numeric(12,2) not null check(budget>=0),active boolean not null default true);
create table campaign_products(campaign int references advertising_campaigns,sku text references products,primary key(campaign,sku));
create index cp_sku on campaign_products(sku);
create table worlds(id uuid primary key default gen_random_uuid(), mode text not null check(mode in ('main','demo')),seed bigint not null, virtual_day date not null, expires_at timestamptz,check(mode='main' or expires_at is not null));
create unique index one_main on worlds(mode) where mode='main';
create table simulation_runs(world uuid references worlds,day date,operation uuid not null,created_at timestamptz default now(),primary key(world,day),unique(world,operation));
create table business_events(world uuid,day date,scenario text not null,impact jsonb not null,primary key(world,day,scenario),foreign key(world,day) references simulation_runs);
create table inventory(world uuid references worlds,sku text references products,warehouse int references warehouses,on_hand int not null check(on_hand>=0),reserved int not null check(reserved between 0 and on_hand),primary key(world,sku,warehouse));
create table inventory_movements(world uuid,day date,sku text,warehouse int,event_id uuid,kind text not null check(kind in ('receipt','reserve','ship','return','loss','transfer','release')),units int not null check(units>0),primary key(world,event_id),foreign key(world,day) references simulation_runs,foreign key(world,sku,warehouse) references inventory);
create table supplies(world uuid,sku text,warehouse int,id uuid,units int not null check(units>0),amount numeric(14,2) not null check(amount>=0),ordered date not null,eta date not null check(eta>=ordered),received date check(received>=ordered),status text not null,primary key(world,id),foreign key(world,sku,warehouse) references inventory);
create table daily_sales(world uuid,day date,sku text references products,
 impressions int not null check(impressions>=0),views int not null check(views between 0 and impressions),
 orders int not null check(orders>=0),cancelled int not null check(cancelled between 0 and orders),
 shipped int not null check(shipped>=0),bought int not null check(bought>=0),returned int not null check(returned>=0),
 order_value numeric(14,2) not null check(order_value>=0), gross numeric(14,2) not null check(gross>=0),
 refunds numeric(14,2) not null check(refunds>=0),net_cogs numeric(14,2) not null,
 primary key(world,day,sku),foreign key(world,day) references simulation_runs);
create index sales_series on daily_sales(world,sku,day);
create table daily_advertising(world uuid,day date,sku text,campaign int,
 impressions int not null check(impressions>=0), clicks int not null check(clicks between 0 and impressions),
 spend numeric(14,2) not null check(spend>=0),orders int not null check(orders>=0), attributed numeric(14,2) not null,
 primary key(world,day,sku,campaign),foreign key(world,day,sku) references daily_sales,foreign key(campaign,sku) references campaign_products);
create table expenses(world uuid,day date,sku text references products,kind text not null check(kind in ('commission','delivery','reverse','storage','packing','other','overhead','tax')),amount numeric(14,2) not null,unique nulls not distinct(world,day,sku,kind),foreign key(world,day) references simulation_runs);
create table tariffs(world uuid references worlds,since date, commission numeric not null check(commission between 0 and 1), delivery numeric(10,2) not null check(delivery>=0), reverse numeric(10,2) not null check(reverse>=0),tax numeric check(tax between 0 and 1),primary key(world,since));
create table ai_reports(world uuid references worlds,id uuid default gen_random_uuid(),day date not null,body jsonb not null,created_at timestamptz default now(),primary key(world,id));
create table ai_recommendations(world uuid,report uuid,id uuid default gen_random_uuid(),problem text not null,priority int not null check(priority between 1 and 3),evidence jsonb not null,action text not null,effect text,status text not null default 'new' check(status in ('new','review','approved','rejected','doing','done')),created_at timestamptz default now(),primary key(world,id),foreign key(world,report) references ai_reports);
create table recommendation_products(world uuid,recommendation uuid,sku text references products,primary key(world,recommendation,sku),foreign key(world,recommendation) references ai_recommendations);
create table agent_logs(world uuid references worlds,id uuid default gen_random_uuid(),question text not null,tool text not null,args jsonb not null,result jsonb,status text not null,elapsed_ms int check(elapsed_ms>=0),error text,created_at timestamptz default now(),primary key(world,id));
create index log_time on agent_logs(world,created_at);
revoke all on all tables in schema mira from public,anon,authenticated;
do $$ declare t text; begin
for t in select tablename from pg_tables where schemaname='mira' loop
execute format('alter table mira.%I enable row level security',t);
end loop; end $$;
grant usage on schema mira to anon,authenticated;
grant select on categories,products to anon,authenticated;
create policy catalog on products for select to anon,authenticated using(active);
create policy categories_read on categories for select to anon,authenticated using(true);
create view public.mira_catalog with(security_invoker=true) as
select p.sku,p.title,c.title as category,p.price,p.cost,true as is_demo from mira.products p join mira.categories c on p.category_id=c.id where p.active;
revoke all on public.mira_catalog from public,anon,authenticated;
grant select on public.mira_catalog to anon,authenticated;
