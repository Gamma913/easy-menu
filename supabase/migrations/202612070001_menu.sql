create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

create table private.menu_admins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table private.menu_admins enable row level security;

create function public.is_menu_admin() returns boolean
language sql stable security definer set search_path = ''
as $$ select exists (select 1 from private.menu_admins where user_id = (select auth.uid())); $$;
revoke all on function public.is_menu_admin() from public;
grant execute on function public.is_menu_admin() to anon, authenticated;

create table public.categories (
  id text primary key check (length(id) between 1 and 100),
  name text not null check (length(trim(name)) between 1 and 100),
  sort_order integer not null default 0 check (sort_order >= 0),
  is_visible boolean not null default true
);

create table public.dishes (
  id uuid primary key default gen_random_uuid(),
  category_id text not null references public.categories(id) on delete restrict,
  name text not null check (length(trim(name)) between 1 and 160),
  description text not null default '' check (length(description) <= 2000),
  price_kopecks integer check (price_kopecks between 0 and 99999999),
  image_path text check (image_path is null or image_path ~ '^img/[0-9]+\.(jpg|jpeg|png|webp)$' or image_path ~ '^dishes/[a-f0-9-]+/[a-f0-9-]+\.(jpg|jpeg|png|webp)$'),
  is_visible boolean not null default true,
  sort_order integer not null default 0 check (sort_order between 0 and 100000),
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index dishes_category_sort_idx on public.dishes(category_id, sort_order, id);

create function private.touch_dish() returns trigger language plpgsql set search_path = ''
as $$ begin new.updated_at = clock_timestamp(); return new; end; $$;
create trigger dishes_updated_at before update on public.dishes for each row execute function private.touch_dish();

alter table public.categories enable row level security;
alter table public.dishes enable row level security;
grant select on public.categories, public.dishes to anon, authenticated;
grant insert, update, delete on public.categories, public.dishes to authenticated;
create policy categories_read on public.categories for select to anon, authenticated
  using (is_visible or (select public.is_menu_admin()));
create policy categories_admin on public.categories for all to authenticated
  using ((select public.is_menu_admin())) with check ((select public.is_menu_admin()));
create policy dishes_read on public.dishes for select to anon, authenticated
  using ((select public.is_menu_admin()) or (is_visible and archived_at is null and exists (
    select 1 from public.categories c where c.id = category_id and c.is_visible
  )));
create policy dishes_admin on public.dishes for all to authenticated
  using ((select public.is_menu_admin())) with check ((select public.is_menu_admin()));

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('menu-photos', 'menu-photos', true, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set public = true, file_size_limit = 5242880, allowed_mime_types = excluded.allowed_mime_types;
create policy menu_photos_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'menu-photos' and (select public.is_menu_admin()) and name ~ '^dishes/[a-f0-9-]+/[a-f0-9-]+\.(jpg|jpeg|png|webp)$');
create policy menu_photos_update on storage.objects for update to authenticated
  using (bucket_id = 'menu-photos' and (select public.is_menu_admin()))
  with check (bucket_id = 'menu-photos' and (select public.is_menu_admin()) and name ~ '^dishes/[a-f0-9-]+/[a-f0-9-]+\.(jpg|jpeg|png|webp)$');
create policy menu_photos_delete on storage.objects for delete to authenticated
  using (bucket_id = 'menu-photos' and (select public.is_menu_admin()));
create policy menu_photos_read_admin on storage.objects for select to authenticated
  using (bucket_id = 'menu-photos' and (select public.is_menu_admin()));
