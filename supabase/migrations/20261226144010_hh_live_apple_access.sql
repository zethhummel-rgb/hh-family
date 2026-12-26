-- Optional HH iPhone release credentials. Keep all key material out of migrations.
-- Accept no identifiers from clients. The edge service authenticates the owner, enforces
-- MFA and checks live release permissions before reading the encrypted credential.
create function private.hh_live_apple_access() returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'credential', v.decrypted_secret::jsonb,
    'can_publish', v.name = 'hh_asc_release_v1'
  )
  from vault.decrypted_secrets v
  where v.name in ('hh_asc_status_v1','hh_asc_release_v1')
    and auth.role() = 'service_role'
  order by (v.name = 'hh_asc_release_v1') desc
  limit 1
$$;
revoke all on function private.hh_live_apple_access() from public,anon,authenticated;
grant execute on function private.hh_live_apple_access() to service_role;

create function public.hh_live_apple_access() returns jsonb
language sql stable security invoker set search_path = ''
as $$ select private.hh_live_apple_access() $$;
revoke all on function public.hh_live_apple_access() from public,anon,authenticated;
grant execute on function public.hh_live_apple_access() to service_role;
