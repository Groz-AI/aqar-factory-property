-- Run after add-slug-redirect-triggers.sql. It renames one row of each table,
-- checks what was recorded and rolls everything back: nothing is changed.
-- Success ends with the notice "all slug redirect checks passed".

begin;

do $$
declare
  t text;
  rid uuid;
  was text;
  n int;
begin
  foreach t in array array['projects', 'units', 'blog_posts', 'market_updates', 'cities', 'developers'] loop
    execute format('select id, slug from public.%I where coalesce(slug, '''') <> '''' limit 1', t) into rid, was;
    if rid is null then raise notice '% has no rows, skipped', t; continue; end if;

    execute format('update public.%I set slug = $1 where id = $2', t) using 'zz-redirect-test', rid;
    select count(*) into n from public.slug_redirects where table_name = t and old_slug = was and row_id = rid;
    if n <> 1 then raise exception '%: the old address % was not recorded', t, was; end if;

    -- back to the first address: it must stop being a redirect, the test one becomes one
    execute format('update public.%I set slug = $1 where id = $2', t) using was, rid;
    select count(*) into n from public.slug_redirects where table_name = t and old_slug = was;
    if n <> 0 then raise exception '%: % still redirects after the row took it back (loop)', t, was; end if;
    select count(*) into n from public.slug_redirects where table_name = t and old_slug = 'zz-redirect-test' and row_id = rid;
    if n <> 1 then raise exception '%: the second change was not recorded', t; end if;
  end loop;
  raise notice 'all slug redirect checks passed';
end $$;

rollback;
