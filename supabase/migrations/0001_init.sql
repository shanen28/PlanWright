-- Planwright initial schema: projects, version history, sharing, and row-level security.
create extension if not exists "pgcrypto";

create table public.projects (
  id             uuid primary key default gen_random_uuid(),
  owner_id       uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name           text not null check (char_length(name) between 1 and 200),
  scene          jsonb not null,
  underlays      jsonb not null default '[]'::jsonb,
  schema_version int  not null,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);
create index projects_owner_idx on public.projects (owner_id, updated_at desc);

create table public.project_versions (
  id         uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  label      text not null default '',
  scene      jsonb not null,
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);
create index project_versions_project_idx on public.project_versions (project_id, created_at desc);

create table public.project_shares (
  project_id uuid not null references public.projects (id) on delete cascade,
  email      text not null,
  role       text not null check (role in ('viewer', 'editor')),
  primary key (project_id, email)
);

create or replace function public.touch_updated_at() returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end $$;
create trigger projects_touch before update on public.projects
  for each row execute function public.touch_updated_at();

alter table public.projects         enable row level security;
alter table public.project_versions enable row level security;
alter table public.project_shares   enable row level security;

-- Is the caller the owner, or shared with (optionally: as an editor)?
create or replace function public.can_access_project(pid uuid, need_edit boolean default false)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.projects p
    where p.id = pid and (
      p.owner_id = auth.uid()
      or exists (
        select 1 from public.project_shares s
        where s.project_id = p.id
          and lower(s.email) = lower(coalesce(auth.jwt() ->> 'email', ''))
          and (not need_edit or s.role = 'editor')
      )
    )
  );
$$;

create policy projects_select on public.projects for select using (public.can_access_project(id));
create policy projects_insert on public.projects for insert with check (owner_id = auth.uid());
create policy projects_update on public.projects for update
  using (public.can_access_project(id, true)) with check (public.can_access_project(id, true));
create policy projects_delete on public.projects for delete using (owner_id = auth.uid());

create policy versions_select on public.project_versions for select using (public.can_access_project(project_id));
create policy versions_insert on public.project_versions for insert with check (public.can_access_project(project_id, true));

-- Only the owner manages sharing; a recipient can see their own share row.
create policy shares_owner_all on public.project_shares for all
  using (exists (select 1 from public.projects p where p.id = project_id and p.owner_id = auth.uid()))
  with check (exists (select 1 from public.projects p where p.id = project_id and p.owner_id = auth.uid()));
create policy shares_self_select on public.project_shares for select
  using (lower(email) = lower(coalesce(auth.jwt() ->> 'email', '')));

-- Underlay images: private bucket, each user writes only under their own folder.
insert into storage.buckets (id, name, public) values ('underlays', 'underlays', false)
  on conflict (id) do nothing;
create policy underlays_rw on storage.objects for all
  using (bucket_id = 'underlays' and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'underlays' and (storage.foldername(name))[1] = auth.uid()::text);
