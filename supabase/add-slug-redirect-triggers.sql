-- ============================================================
-- Old page addresses are recorded by the database itself
-- ------------------------------------------------------------
-- Run ONCE on the live database, before the site code that relies on it
-- is deployed. Safe to re-run. Take a pg_dump first.
--
-- Whenever slug or slug_ar of a project, unit, article, market update,
-- city or developer changes (admin, SQL editor or import), the old value
-- goes to slug_redirects and the site answers it with a 301. An address a
-- row takes (back) stops being a redirect, so two addresses can never
-- point at each other.
-- ============================================================

begin;

create or replace function public.record_slug_change() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  o jsonb := to_jsonb(old);   -- read as jsonb: not every table has slug_ar
  n jsonb := to_jsonb(new);
  col text;
  was text;
begin
  if (o->>'slug') is not distinct from (n->>'slug')
     and (o->>'slug_ar') is not distinct from (n->>'slug_ar') then
    return null;
  end if;

  delete from public.slug_redirects
   where table_name = tg_table_name
     and old_slug in (btrim(n->>'slug', '/ '), btrim(n->>'slug_ar', '/ '));

  foreach col in array array['slug', 'slug_ar'] loop
    was := btrim(o->>col, '/ ');
    continue when coalesce(was, '') = '' or (o->>col) is not distinct from (n->>col);
    -- still one of the row's addresses (the two spellings were swapped or merged)
    continue when was is not distinct from btrim(n->>'slug', '/ ')
               or was is not distinct from btrim(n->>'slug_ar', '/ ');
    insert into public.slug_redirects (table_name, old_slug, row_id)
      values (tg_table_name, was, new.id)
      on conflict (table_name, old_slug) do update set row_id = excluded.row_id, created_at = now();
  end loop;
  return null;
end $$;

do $$
declare t text;
begin
  foreach t in array array['projects', 'units', 'blog_posts', 'market_updates', 'cities', 'developers'] loop
    execute format('drop trigger if exists %I on public.%I', t || '_record_slug', t);
    execute format('create trigger %I after update on public.%I for each row execute function public.record_slug_change()',
                   t || '_record_slug', t);
  end loop;
end $$;

commit;

-- ---------- read-only checks ----------
-- the six triggers are there:
--   select tgrelid::regclass, tgname from pg_trigger where tgname like '%_record_slug' order by 1;
-- slugs saved with a slash (they make addresses like /project//x):
--   select 'projects' t, id, slug, slug_ar from public.projects where slug like '%/%' or slug_ar like '%/%'
--   union all select 'units', id, slug, slug_ar from public.units where slug like '%/%' or slug_ar like '%/%';
-- a link with a doubled slash written inside a text:
--   select 'blog_posts' t, slug from public.blog_posts x where to_jsonb(x)::text ~ '(project|unit)//'
--   union all select 'market_updates', slug from public.market_updates x where to_jsonb(x)::text ~ '(project|unit)//'
--   union all select 'projects', slug from public.projects x where to_jsonb(x)::text ~ '(project|unit)//'
--   union all select 'units', slug from public.units x where to_jsonb(x)::text ~ '(project|unit)//'
--   union all select 'content_blocks', to_jsonb(x)->>'key' from public.content_blocks x where to_jsonb(x)::text ~ '(project|unit)//';
