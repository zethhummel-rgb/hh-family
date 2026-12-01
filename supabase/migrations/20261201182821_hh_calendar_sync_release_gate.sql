-- The live release worker marks the build published only after verifying both app addresses.
create function public.hh_calendar_sync_release_published()
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from private.hh_app_releases
    where version = 'V3.5' and status = 'published'
  );
$$;

revoke all on function public.hh_calendar_sync_release_published() from public, anon, authenticated;
grant execute on function public.hh_calendar_sync_release_published() to service_role;
