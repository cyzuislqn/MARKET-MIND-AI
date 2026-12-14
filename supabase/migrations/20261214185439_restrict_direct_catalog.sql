revoke select on mira.products, mira.categories from anon, authenticated, public;
revoke usage on schema mira from anon, authenticated, public;
drop policy if exists catalog on mira.products;
drop policy if exists categories_read on mira.categories;
