-- Per-connection Google presentation. Title-only work never changes a household event
-- or blocks a pending edit coming from Google.
alter table private.personal_calendar_connections
 add column show_family_names boolean not null default false;
alter table private.personal_calendar_links
 add column title_days text[] not null default '{}',
 add column title_retry_at timestamptz not null default now();
create index personal_calendar_titles_due on private.personal_calendar_links(connection_id,title_retry_at,event_id)
 where cardinality(title_days)>0;

create function private.queue_google_event_titles(target uuid) returns void
language sql set search_path='' as $$
 update private.personal_calendar_links l
 set title_days=array_prepend('',array(select jsonb_object_keys(e.exceptions))), title_retry_at=now()
 from public.household_events e
 where l.connection_id=target and l.event_id=e.id;
$$;
revoke all on function private.queue_google_event_titles(uuid) from public,anon,authenticated;

-- Refresh labels after a household display name changes, even on an untouched event.
create function private.refresh_google_profile_titles() returns trigger
language plpgsql security definer set search_path='' as $$
declare target uuid;
begin
 for target in select id from private.personal_calendar_connections
  where household_id=old.household_id and two_way_enabled and show_family_names
 loop
  perform private.queue_google_event_titles(target);
 end loop;
 return null;
end;$$;
revoke all on function private.refresh_google_profile_titles() from public,anon,authenticated;
create trigger google_titles_member_rename after update of display_name on public.household_members
 for each row when (old.display_name is distinct from new.display_name) execute function private.refresh_google_profile_titles();
create trigger google_titles_profile_rename after update of display_name,linked_user_id on public.household_people
 for each row when (old.display_name is distinct from new.display_name or old.linked_user_id is distinct from new.linked_user_id)
 execute function private.refresh_google_profile_titles();
create trigger google_titles_profile_removed after delete on public.household_people
 for each row execute function private.refresh_google_profile_titles();
create trigger google_titles_member_removed after delete on public.household_members
 for each row execute function private.refresh_google_profile_titles();


-- The Admin release worker publishes only after it verifies both live sites.
create function private.google_event_titles_released() returns boolean
language sql stable set search_path='' as $released$
 select exists(select 1 from private.hh_app_releases where status='published'
  and string_to_array(substr(version,2),'.')::integer[] >= array[4,4]);
$released$;
revoke all on function private.google_event_titles_released() from public,anon,authenticated;

do $migration$
declare
 def text:=pg_get_functiondef('private.personal_calendar_service(text,jsonb)'::regprocedure);
 inbound text:=pg_get_functiondef('private.personal_calendar_two_way(text,jsonb)'::regprocedure);
 status_key constant text:=$k$'connected',connection.id is not null,'pending',pending$k$;
 credentials_key constant text:=$k$'calendarId',connection.calendar_id,'refreshToken',decrypted_secret$k$;
 claim_key constant text:=$k$'work',work$k$;
 before_pref constant text:=$k$elsif action='filter_import_calendars' then$k$;
 before_jobs constant text:=$k$elsif action='check_lease' then$k$;
 after_inbound constant text:=$k$return jsonb_build_object('changed',changed);$k$;
 pref text:=$code$
 elsif action='title_preference_set' then
  if not private.google_event_titles_released() then raise exception 'Family names are waiting for the HH update.'; end if;
  if jsonb_typeof(payload->'enabled') is distinct from 'boolean' then
   raise exception 'Choose whether to show family names in Google.';
  end if;
  select * into connection from private.personal_calendar_connections
   where household_id=hid and user_id=uid and two_way_enabled for no key update;
  if not found or not private.personal_calendar_ready(hid) then raise exception 'Connect Google Calendar first.'; end if;
  if connection.show_family_names is distinct from (payload->>'enabled')::boolean then
   if connection.lease_until>now() then raise exception 'Google Calendar is syncing. Try again in a moment.'; end if;
   update private.personal_calendar_connections
    set show_family_names=(payload->>'enabled')::boolean,next_attempt_at=now() where id=connection.id;
   perform private.queue_google_event_titles(connection.id);
  end if;
  return private.personal_calendar_service('status',payload);
 $code$;
 jobs constant text:=$code$
 elsif action='title_work' then
  return (select coalesce(jsonb_agg(to_jsonb(j)),'[]'::jsonb) from (
   select l.event_id as "eventId",l.google_id as "googleId",l.title_days[1] as day,
     to_jsonb(e) as event,l.title_retry_at as stamp
   from private.personal_calendar_links l join public.household_events e on e.id=l.event_id and e.household_id=hid
   where l.connection_id=connection.id and connection.two_way_enabled and cardinality(l.title_days)>0
    and l.title_retry_at<=now()
    and not exists(select 1 from private.personal_calendar_queue q where q.connection_id=l.connection_id and q.event_id=l.event_id)
   order by l.title_retry_at,l.event_id limit 5) j);
 elsif action in ('title_done','title_retry') then
  update private.personal_calendar_links l set
   title_days=case when action='title_done' then array_remove(l.title_days,payload->>'day') else l.title_days end,
   title_retry_at=case when action='title_retry' then now()+interval '1 minute' else now() end
   where l.connection_id=connection.id and l.event_id=(payload->>'eventId')::uuid
    and l.google_id=payload->>'googleId' and l.title_retry_at=(payload->>'stamp')::timestamptz;
  return '{}'::jsonb;
 $code$;
 enqueue constant text:=$code$
 if conn.show_family_names then
  for change in select value from jsonb_array_elements(payload->'changes') where value->'refreshTitle'='true'::jsonb loop
   occurrence_day:=coalesce(change->>'date','');
   update private.personal_calendar_links set title_days=array_append(title_days,occurrence_day),title_retry_at=now()
    where connection_id=conn.id and google_id=change->>'googleId' and not (occurrence_day=any(title_days));
  end loop;
 end if;
 $code$;
begin
 if position(status_key in def)=0 or position(credentials_key in def)=0 or position(claim_key in def)=0
 or position(before_pref in def)=0 or position(before_jobs in def)=0 or position(after_inbound in inbound)=0 then
  raise exception 'Unexpected Google calendar service definition';
 end if;
 def:=replace(def,status_key,status_key||$s$,'showFamilyNames',case when connection.two_way_enabled and private.google_event_titles_released() then connection.show_family_names end$s$);
 def:=replace(def,credentials_key,credentials_key||$s$,'showFamilyNames',case when connection.two_way_enabled then connection.show_family_names end$s$);
 def:=replace(def,claim_key,claim_key||$s$,'titlePending',exists(select 1 from private.personal_calendar_links where connection_id=connection.id and cardinality(title_days)>0 and title_retry_at<=now())$s$);
 def:=replace(def,before_pref,pref||before_pref);
 execute replace(def,before_jobs,jobs||before_jobs);
 execute replace(inbound,after_inbound,enqueue||after_inbound);
end;
$migration$;
