-- Coarse public website counters. No visitor rows, identifiers, URLs or form values.
create schema hh_site_stats;
revoke all on schema hh_site_stats from public, anon, authenticated, service_role;
grant usage on schema hh_site_stats to anon;

create table hh_site_stats.daily (
  day date not null,
  step text not null check (step in (
    'visit','demo_open','demo_use','demo_invite','request_open','request_start','request_sent'
  )),
  total bigint not null check (total > 0),
  primary key (day, step)
);
alter table hh_site_stats.daily enable row level security;
revoke all on hh_site_stats.daily from public, anon, authenticated, service_role;

-- The only public operation is a single increment. Origin is a browser guard,
-- not proof of identity. These numbers are estimates and never grant access.
create function hh_site_stats.increment(step_name text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if current_setting('role',true) is distinct from 'anon'
     or current_setting('request.method',true) is distinct from 'POST'
     or coalesce(nullif(current_setting('request.headers',true),'')::jsonb->>'origin','')
        not in ('https://hhfamily.ca','https://www.hhfamily.ca') then
    raise exception 'Website only' using errcode = '42501';
  end if;
  if step_name is null or step_name not in (
    'visit','demo_open','demo_use','demo_invite','request_open','request_start','request_sent'
  ) then
    raise exception 'Unknown website step' using errcode = '22023';
  end if;
  insert into hh_site_stats.daily as d(day,step,total)
    values ((now() at time zone 'America/Toronto')::date,step_name,1)
    on conflict (day,step) do update set total=d.total+1;
end;
$$;
revoke all on function hh_site_stats.increment(text) from public, anon, authenticated, service_role;
grant execute on function hh_site_stats.increment(text) to anon;

create function public.hh_record_website_step(step_name text)
returns void language sql security invoker set search_path = '' as $$
  select hh_site_stats.increment(step_name);
$$;
revoke all on function public.hh_record_website_step(text) from public, anon, authenticated, service_role;
grant execute on function public.hh_record_website_step(text) to anon;

create function private.hh_admin_website_stats()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  today date := (now() at time zone 'America/Toronto')::date;
begin
  if private.hh_site_admin_issuer(auth.uid()) is null then
    raise exception 'Admin access required' using errcode = '42501';
  end if;
  if private.hh_admin_needs_second_factor() then
    raise exception 'Verify your second factor' using errcode = '42501';
  end if;
  return (
    select jsonb_agg(jsonb_build_object('day',today-i,'counts',coalesce(t.counts,'{}'::jsonb)) order by i)
    from generate_series(0,29) as days(i)
    left join (
      select day,jsonb_object_agg(step,total) as counts
      from hh_site_stats.daily where day between today-29 and today group by day
    ) t on t.day=today-i
  );
end;
$$;
revoke all on function private.hh_admin_website_stats() from public, anon, authenticated, service_role;
grant execute on function private.hh_admin_website_stats() to authenticated;

create function public.hh_admin_website_stats()
returns jsonb language sql stable security invoker set search_path = '' as $$
  select private.hh_admin_website_stats();
$$;
revoke all on function public.hh_admin_website_stats() from public, anon, authenticated, service_role;
grant execute on function public.hh_admin_website_stats() to authenticated;
notify pgrst, 'reload schema';
