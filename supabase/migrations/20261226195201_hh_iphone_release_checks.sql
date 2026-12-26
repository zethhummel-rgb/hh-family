-- The timer only checks releases already requested by an authenticated owner.
-- The request has no Apple or Supabase credentials. The ticket expires in 2 minutes.
create function private.hh_check_iphone_releases() returns void
language plpgsql security definer set search_path='' as $$
declare challenge uuid:=gen_random_uuid();
begin
 if not exists(select from private.hh_iphone_releases where stage in ('sending','sent')
  and requested_at>now()-interval '7 days') then return; end if;
 insert into private.hh_iphone_poll(ticket,expires_at) values(challenge,now()+interval '2 minutes')
 on conflict(singleton) do update set ticket=excluded.ticket,expires_at=excluded.expires_at;
 perform net.http_post(url:='https://njpdqiwrwgoothkstoql.supabase.co/functions/v1/hh-apple-release',
  headers:='{"Content-Type":"application/json"}'::jsonb,body:=jsonb_build_object('ticket',challenge),
  timeout_milliseconds:=30000);
end;
$$;
revoke all on function private.hh_check_iphone_releases() from public,anon,authenticated,service_role;
select cron.schedule('hh-iphone-release-status','*/5 * * * *','select private.hh_check_iphone_releases()');
