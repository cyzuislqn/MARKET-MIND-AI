revoke all on public.mira_catalog from public, anon, authenticated;
revoke execute on function public.mira_web(text,text,uuid,uuid,text,int) from service_role;
create table mira.owner_access(
 singleton boolean primary key default true check(singleton),
 email_hash bytea unique not null, uid uuid unique references auth.users(id) on delete set null
);
alter table mira.owner_access enable row level security;
revoke all on mira.owner_access from public,anon,authenticated;
create function mira.only_invited() returns trigger language plpgsql security definer set search_path=pg_catalog as $$
begin
 if new.email is null or (new.email_confirmed_at is null and new.invited_at is null)
 or not exists(select from mira.owner_access where uid is null and email_hash=sha256(convert_to(lower(trim(new.email)),'UTF8'))) then
 raise exception 'registration disabled'; end if;
 update mira.owner_access set uid=new.id where uid is null;
 if not found then raise exception 'registration disabled'; end if;
 return new;
end $$;
revoke all on function mira.only_invited() from public,anon,authenticated;
create trigger mira_invited_only after insert on auth.users for each row execute function mira.only_invited();
create function public.mira_owner(u uuid,s uuid) returns boolean language sql stable security definer set search_path=pg_catalog as $$
 select exists(select from mira.owner_access a join auth.users t on a.uid=t.id join auth.sessions h on h.user_id=t.id
 where t.id=u and h.id=s and t.email_confirmed_at is not null and t.deleted_at is null and coalesce(t.banned_until,now())<=now()
 and coalesce(h.not_after,now()+interval '1 minute')>now() and a.email_hash=sha256(convert_to(lower(trim(t.email)),'UTF8')))
$$;
revoke all on function public.mira_owner(uuid,uuid) from public,anon,authenticated;
grant execute on function public.mira_owner(uuid,uuid) to service_role;
