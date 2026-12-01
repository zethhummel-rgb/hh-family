-- Keep the transfer backup after the optional one-way connection is removed.
alter table private.calendar_transfer_backups
 drop constraint calendar_transfer_backups_household_id_fkey,
 add constraint calendar_transfer_backups_household_id_fkey
 foreign key(household_id) references public.households(id) on delete cascade;

create function private.hh_legacy_google_connection(action text,payload jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 hid uuid:=(payload->>'householdId')::uuid;
 uid uuid:=(payload->>'userId')::uuid;
 connection private.google_calendar_connections%rowtype;
 copy_state private.calendar_copy_state%rowtype;
begin
 if not exists(
   select 1 from public.households h
   join public.household_members m on m.household_id=h.id and m.user_id=h.owner_id and m.role='owner'
   where h.id=hid and h.owner_id=uid
 ) then raise exception 'Only the household owner can manage the old Google copy'; end if;
 select * into connection from private.google_calendar_connections where household_id=hid for update;
 if not found then
  if action='disconnect' then return '{}'::jsonb; end if;
  raise exception 'The old Google copy is disconnected';
 end if;
 if action='reconnect' then
  if connection.calendar_id is distinct from payload->>'calendarId' then
   raise exception 'The old Google copy changed. Start again in Settings';
  end if;
  perform private.calendar_service('connection_set',payload);
  perform private.calendar_service('migration_done',payload);
  return '{}'::jsonb;
 end if;
 if action is distinct from 'disconnect' then raise exception 'Unsupported old Google copy operation'; end if;
 select * into copy_state from private.calendar_copy_state where household_id=hid for update;
 if not coalesce(copy_state.native_ready,false) or exists(
   select 1 from private.household_transitions where household_id=hid and active
 ) then raise exception 'Wait until the calendar transfer finishes before disconnecting'; end if;
 if copy_state.lease_until>now() then raise exception 'The old Google copy is updating. Try again in a moment'; end if;

 delete from private.google_calendar_states where household_id=hid;
 delete from private.google_calendar_connections where household_id=hid;
 delete from vault.secrets where id=connection.secret_id;
 return '{}'::jsonb;
end; $$;

create function public.hh_legacy_google_connection(action text,payload jsonb)
returns jsonb language sql security invoker set search_path='' as $$
 select private.hh_legacy_google_connection(action,payload);
$$;
revoke all on function private.hh_legacy_google_connection(text,jsonb),public.hh_legacy_google_connection(text,jsonb)
 from public,anon,authenticated;
grant execute on function private.hh_legacy_google_connection(text,jsonb),public.hh_legacy_google_connection(text,jsonb)
 to service_role;
notify pgrst,'reload schema';
