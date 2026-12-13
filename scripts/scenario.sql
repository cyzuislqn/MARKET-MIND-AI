-- Replace 'normal' with a scenario code from SCENARIOS.md.
-- Executed in a single transaction with automatic rollback.
begin;
create temporary table trial(token uuid, starts date) on commit drop;
insert into trial select gen_random_uuid(),virtual_day+1 from mira.worlds where mode='main';
select mira.new_demo(token,'normal') from trial;
select mira.run_demo(token,starts,7) from trial;
select sum(m.orders) as orders,sum(m.revenue) as revenue,sum(m.profit) as profit,sum(m.spend) as spend,
 sum(m.refunds) as refunds,sum(m.missed) as missed,max(m.capital) filter(where m.day=t.starts+6) as capital
 from trial t cross join lateral mira.demo_metrics(t.token) m where m.day>=t.starts;
rollback;
