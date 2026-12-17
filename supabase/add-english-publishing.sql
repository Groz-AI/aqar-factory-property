-- ============================================================
-- English is published separately for projects and units
-- ------------------------------------------------------------
-- Run ONCE on the live database, BEFORE the site code that reads
-- published_en is deployed. Safe to re-run.
--
-- published     the page is on the site (Arabic)
-- published_en  it is on the English site too (only together with published)
--
-- Everything that exists now keeps its English page (true). What is added
-- from now on is Arabic only until someone ticks "Published in English".
-- ============================================================

begin;

alter table public.projects add column if not exists published_en boolean not null default true;
alter table public.units    add column if not exists published_en boolean not null default true;

alter table public.projects alter column published_en set default false;
alter table public.units    alter column published_en set default false;

commit;

-- make PostgREST see the new column at once
notify pgrst, 'reload schema';
