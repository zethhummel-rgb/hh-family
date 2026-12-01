-- Keep request delivery deduplication intact when a request is dismissed.
alter table private.hh_pilot_join_requests add column dismissed_at timestamptz;

do $migration$
declare
 definition text:=pg_get_functiondef('private.hh_admin_dashboard(text,jsonb)'::regprocedure);
 request_list constant text:='from private.hh_pilot_join_requests r';
 create_guard constant text:=$guard$if action is distinct from 'create_invite'$guard$;
 removal_actions constant text:=$actions$
 if action in ('dismiss_request','delete_invite') then
  if coalesce(payload->>'id','') !~ '^[0-9a-fA-F]{8}(-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}$' then
   raise exception 'Choose a valid pilot entry';
  end if;
  if action='dismiss_request' then
   update private.hh_pilot_join_requests
   set dismissed_at=now()
   where id=(payload->>'id')::uuid and dismissed_at is null;
  else
   delete from private.pilot_invites
   where id=(payload->>'id')::uuid and host_user_id=issuer_id and used_at is null;
   if not found and exists (
    select 1 from private.pilot_invites
    where id=(payload->>'id')::uuid and host_user_id=issuer_id and used_at is not null
   ) then
    raise exception 'This invitation has already been accepted';
   end if;
  end if;
  return private.hh_admin_dashboard('snapshot','{}'::jsonb);
 end if;
 $actions$;
begin
 if position(request_list in definition)=0 or position(create_guard in definition)=0
  or position('private.hh_admin_needs_second_factor()' in definition)=0 then
  raise exception 'Unexpected Admin dashboard function';
 end if;
 -- Preserve each environment's current dashboard logic and authorization.
 definition:=replace(definition,request_list,request_list||' where r.dismissed_at is null');
 execute replace(definition,create_guard,removal_actions||create_guard);
end;
$migration$;
