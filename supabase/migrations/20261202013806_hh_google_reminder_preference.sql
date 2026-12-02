alter table private.personal_calendar_connections
 add column copy_reminders boolean not null default false;

do $migration$
declare
 definition text:=pg_get_functiondef('private.personal_calendar_service(text,jsonb)'::regprocedure);
 status_fields constant text:=$s$'connected',connection.id is not null,'pending',pending$s$;
 credentials_fields constant text:=$c$'calendarId',connection.calendar_id,'refreshToken',decrypted_secret$c$;
 next_action constant text:=$a$elsif action='filter_import_calendars' then$a$;
 preference_action constant text:=$p$
 elsif action='reminder_preference_set' then
  if jsonb_typeof(payload->'enabled') is distinct from 'boolean' then
   raise exception 'Choose whether to copy HH reminders to Google.';
  end if;
  select * into connection from private.personal_calendar_connections
   where household_id=hid and user_id=uid and two_way_enabled and not source_existing for no key update;
  if not found or not private.personal_calendar_ready(hid) then
   raise exception 'Connect a new HH calendar in Google first.';
  end if;
  if connection.copy_reminders is distinct from (payload->>'enabled')::boolean then
   if connection.lease_until>now() then
    raise exception 'Google Calendar is syncing. Try again in a moment.';
   end if;
   update private.personal_calendar_connections set copy_reminders=(payload->>'enabled')::boolean,
    next_attempt_at=now() where id=connection.id;
   insert into private.personal_calendar_queue(connection_id,event_id)
    select connection.id,e.id from public.household_events e
    where e.household_id=hid and (e.ends_at>=now() or cardinality(e.recurrence)>0)
      and (not e.all_day or e.exceptions<>'{}'::jsonb)
    on conflict(connection_id,event_id) do update
     set revision=personal_calendar_queue.revision+1,changed_at=now(),next_attempt_at=now(),attempts=0,last_error=null;
  end if;
  return private.personal_calendar_service('status',payload);
 $p$;
begin
 if position(status_fields in definition)=0 or position(credentials_fields in definition)=0
  or position(next_action in definition)=0 then
  raise exception 'Unexpected personal calendar service function';
 end if;
 definition:=replace(definition,status_fields,status_fields||
  $s$,'copyReminders',case when connection.two_way_enabled and not connection.source_existing then connection.copy_reminders end$s$);
 definition:=replace(definition,credentials_fields,credentials_fields||
  $c$,'copyReminders',case when connection.two_way_enabled and not connection.source_existing then connection.copy_reminders end$c$);
 execute replace(definition,next_action,preference_action||next_action);
end;
$migration$;
