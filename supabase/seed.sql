do $$ begin
 if not exists(select from mira.worlds where mode='main') then
  perform mira.init_shop('a86c5b40-9ea1-4841-9084-a462ed762eba',20260915,'2026-09-15',false);
 elsif not exists(select from mira.worlds where mode='main' and id='a86c5b40-9ea1-4841-9084-a462ed762eba' and seed=20260915) then
  raise exception 'Another main shop already exists';
 end if;
end $$;
select mira.simulate('a86c5b40-9ea1-4841-9084-a462ed762eba','2026-09-15',30) as new_days;
select mira.simulate('a86c5b40-9ea1-4841-9084-a462ed762eba','2026-10-15',30) as new_days;
select mira.simulate('a86c5b40-9ea1-4841-9084-a462ed762eba','2026-11-14',30) as new_days;
