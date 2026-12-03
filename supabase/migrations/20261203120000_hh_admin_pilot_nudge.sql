alter table private.pilot_invites
 add column last_nudged_at timestamptz,
 add column nudge_attempt_at timestamptz,
 add column nudge_claim uuid,
 add column nudge_token_hash text;

do $migration$
declare
 definition text := pg_get_functiondef('private.hh_admin_dashboard(text,jsonb)'::regprocedure);
 field constant text := $field$'used_at',i.used_at,'delivery_status',m.status$field$;
begin
 if position(field in definition)=0 then raise exception 'Unexpected Admin invitation snapshot'; end if;
 execute replace(definition,field,field || $extra$,'last_nudged_at',i.last_nudged_at$extra$);
end;
$migration$;

-- Edge Function only. The actor ID and assurance level come from a verified session.
create function public.hh_pilot_nudge_service(
 action text, actor uuid, assurance text, invite_id uuid, claim uuid default null
) returns jsonb language plpgsql security definer set search_path='' as $$
declare
 issuer uuid := private.hh_site_admin_issuer(actor);
 invitation private.pilot_invites%rowtype;
 new_claim uuid;
 token text;
begin
 if issuer is null or not exists(select 1 from auth.users where id=actor and email_confirmed_at is not null)
  or (coalesce((select require_mfa from private.hh_admin_auth_policy where id),true) and assurance is distinct from 'aal2') then
  return jsonb_build_object('status','forbidden');
 end if;

 select * into invitation from private.pilot_invites
 where id=invite_id and host_user_id=issuer for update;
 if not found then return jsonb_build_object('status','unavailable'); end if;

 if action='claim' then
  if invitation.used_at is not null or invitation.expires_at<=now() then return jsonb_build_object('status','unavailable'); end if;
  if invitation.nudge_attempt_at>now()-interval '1 minute'
   or (invitation.nudge_token_hash is not null and invitation.nudge_attempt_at>now()-interval '2 minutes') then
   return jsonb_build_object('status','cooldown');
  end if;
  new_claim:=gen_random_uuid();
  token:=replace(gen_random_uuid()::text||gen_random_uuid()::text,'-','');
  update private.pilot_invites set nudge_attempt_at=now(),nudge_claim=new_claim,
   nudge_token_hash=encode(sha256(convert_to(token,'UTF8')),'hex') where id=invite_id;
  return jsonb_build_object('status','claimed','claim',new_claim,'token',token,'email',invitation.email,'expiresAt',invitation.expires_at);
 end if;

 if claim is null or invitation.nudge_claim is distinct from claim then return jsonb_build_object('status','unavailable'); end if;
 if invitation.nudge_token_hash is null then
  return jsonb_build_object('status',case when action='sent' then 'nudged' else 'unavailable' end);
 end if;
 if action='failed' then
  update private.pilot_invites set nudge_claim=null,nudge_token_hash=null where id=invite_id;
  return jsonb_build_object('status','cleared');
 end if;
 if action='sent' then
  if invitation.used_at is not null or invitation.expires_at<=now() then return jsonb_build_object('status','unavailable'); end if;
  update private.pilot_invites set token_hash=nudge_token_hash,last_nudged_at=now(),nudge_token_hash=null
   where id=invite_id;
  return jsonb_build_object('status','nudged');
 end if;
 return jsonb_build_object('status','unavailable');
end;
$$;
revoke all on function public.hh_pilot_nudge_service(text,uuid,text,uuid,uuid) from public,anon,authenticated;
grant execute on function public.hh_pilot_nudge_service(text,uuid,text,uuid,uuid) to service_role;
