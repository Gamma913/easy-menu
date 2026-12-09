-- The token is configured separately in Vault, never in a migration or browser.
create extension if not exists pg_net with schema extensions;

create table private.menu_publication (
  singleton boolean primary key default true check (singleton),
  request_id bigint,
  requested_at timestamptz,
  queue_failed boolean not null default false
);
alter table private.menu_publication enable row level security;
revoke all on private.menu_publication from public, anon, authenticated;
insert into private.menu_publication(singleton) values (true);

create function private.dispatch_menu_publication() returns void
language plpgsql security definer set search_path = '' as $$
declare token text; request bigint;
begin
  select decrypted_secret into token from vault.decrypted_secrets
  where name = 'easy_menu_github_actions_token';
  if token is null or length(trim(token)) = 0 then return; end if;
  select net.http_post(
    url := 'https://api.github.com/repos/Gamma913/easy-menu/actions/workflows/pages.yml/dispatches',
    headers := jsonb_build_object(
      'Authorization', 'Bearer ' || token,
      'Accept', 'application/vnd.github+json',
      'Content-Type', 'application/json',
      'User-Agent', 'easy-menu-publisher',
      'X-GitHub-Api-Version', '2022-11-28'
    ),
    body := '{"ref":"main"}'::jsonb,
    timeout_milliseconds := 10000
  ) into request;
  update private.menu_publication set request_id = request, requested_at = clock_timestamp(), queue_failed = false;
exception when others then
  -- A publishing outage must not prevent an administrator from saving a dish.
  update private.menu_publication set queue_failed = true;
end $$;
revoke all on function private.dispatch_menu_publication() from public, anon, authenticated;

create function private.on_menu_changed() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if public.is_menu_admin() then
    perform private.dispatch_menu_publication();
  end if;
  return null;
end $$;
revoke all on function private.on_menu_changed() from public, anon, authenticated;

create trigger dishes_publish after insert or update or delete on public.dishes
for each statement execute function private.on_menu_changed();
create trigger categories_publish after insert or update or delete on public.categories
for each statement execute function private.on_menu_changed();

create function public.menu_publication_status() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare enabled boolean; publication private.menu_publication; response net._http_response; state text;
begin
  if not public.is_menu_admin() then
    raise exception 'Administrator access required' using errcode = '42501';
  end if;
  select exists(select 1 from vault.decrypted_secrets where name = 'easy_menu_github_actions_token' and length(trim(decrypted_secret)) > 0) into enabled;
  select * into publication from private.menu_publication where singleton;
  select * into response from net._http_response where id = publication.request_id;
  state := case
    when not enabled then 'fallback'
    when publication.queue_failed then 'failed'
    when publication.request_id is null then 'ready'
    when response.timed_out or response.error_msg is not null or response.status_code >= 400 then 'failed'
    when response.status_code between 200 and 299 then 'accepted'
    else 'queued'
  end;
  return jsonb_build_object('enabled', enabled, 'state', state, 'requested_at', publication.requested_at);
end $$;
revoke all on function public.menu_publication_status() from public, anon;
grant execute on function public.menu_publication_status() to authenticated;
