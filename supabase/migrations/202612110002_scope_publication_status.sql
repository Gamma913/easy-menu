-- PostgREST rejects UPDATE statements without WHERE, including inside triggers.
create or replace function private.dispatch_menu_publication() returns void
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
  update private.menu_publication set request_id = request, requested_at = clock_timestamp(), queue_failed = false
  where singleton;
exception when others then
  -- A publishing outage must not prevent an administrator from saving a dish.
  update private.menu_publication set queue_failed = true where singleton;
end $$;
