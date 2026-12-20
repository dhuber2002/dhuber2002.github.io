-- =====================================================================
-- Aufgaben & Notiz-Zentrale – Einrichtung der Datenbank
-- Einmal komplett im Supabase SQL Editor ausführen (Run).
-- Das Skript kann gefahrlos mehrfach ausgeführt werden.
-- =====================================================================

-- 1) Tabelle für alle Inhalte (Seiten, Struktur, Einstellungen, Aufgaben, Listen, Checks)
create table if not exists public.docs (
  owner       uuid        not null default auth.uid() references auth.users(id) on delete cascade,
  path        text        not null,
  collection  text        not null,
  data        jsonb       not null default '{}'::jsonb,
  updated_at  timestamptz not null default now(),
  primary key (owner, path)
);
create index if not exists docs_owner_collection on public.docs (owner, collection);

-- 2) Sicherheitsregeln: Jede Person sieht und ändert nur ihre eigenen Zeilen
alter table public.docs enable row level security;

drop policy if exists "docs lesen"     on public.docs;
drop policy if exists "docs anlegen"   on public.docs;
drop policy if exists "docs aendern"   on public.docs;
drop policy if exists "docs loeschen"  on public.docs;
create policy "docs lesen"    on public.docs for select to authenticated using (owner = (select auth.uid()));
create policy "docs anlegen"  on public.docs for insert to authenticated with check (owner = (select auth.uid()));
create policy "docs aendern"  on public.docs for update to authenticated using (owner = (select auth.uid())) with check (owner = (select auth.uid()));
create policy "docs loeschen" on public.docs for delete to authenticated using (owner = (select auth.uid()));

revoke all on public.docs from anon;
grant select, insert, update, delete on public.docs to authenticated;

-- 3) Live-Abgleich zwischen Geräten (Realtime)
alter table public.docs replica identity full;
do $$ begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'docs') then
    alter publication supabase_realtime add table public.docs;
  end if;
end $$;

-- 4) Speicher für Bilder und Screenshots (privat, nur für dich)
insert into storage.buckets (id, name, public, file_size_limit)
values ('assets', 'assets', false, 20971520)   -- 20 MB je Datei
on conflict (id) do nothing;

drop policy if exists "assets lesen"    on storage.objects;
drop policy if exists "assets anlegen"  on storage.objects;
drop policy if exists "assets aendern"  on storage.objects;
drop policy if exists "assets loeschen" on storage.objects;
create policy "assets lesen"    on storage.objects for select to authenticated using (bucket_id = 'assets' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "assets anlegen"  on storage.objects for insert to authenticated with check (bucket_id = 'assets' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "assets aendern"  on storage.objects for update to authenticated using (bucket_id = 'assets' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "assets loeschen" on storage.objects for delete to authenticated using (bucket_id = 'assets' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- Kontrolle: sollte "docs" und "assets" anzeigen
select 'Tabelle' as art, tablename as name from pg_tables where schemaname='public' and tablename='docs'
union all select 'Bucket', id from storage.buckets where id='assets';
