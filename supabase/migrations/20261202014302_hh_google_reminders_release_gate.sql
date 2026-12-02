-- The release record becomes published only after both live hosts are verified.
create function private.hh_google_reminders_release_published() returns boolean
language sql stable security definer set search_path='' as $$
 select exists(
  select 1 from private.hh_app_releases
  where status='published'
    and string_to_array(substr(version,2),'.')::integer[] >= array[3,8]
 );
$$;

create function public.hh_google_reminders_release_published() returns boolean
language sql stable security invoker set search_path='' as $$
 select private.hh_google_reminders_release_published();
$$;

revoke all on function private.hh_google_reminders_release_published(),
 public.hh_google_reminders_release_published() from public,anon,authenticated;
grant execute on function private.hh_google_reminders_release_published(),
 public.hh_google_reminders_release_published() to service_role;
