-- Pop-up audience only. Existing posts default to history for later signups.
-- History, read receipts, device alerts and the iPhone build gates stay independent.
alter table private.hh_app_notices
 add column show_to_new_members boolean not null default false,
 add constraint hh_new_member_announcements_only check (not show_to_new_members or kind='notice');

create or replace function private.hh_publish_notice(notice_id uuid,payload jsonb) returns void
language plpgsql set search_path='' as $$
declare
 notice_kind text:=payload->>'kind';
 notice_release_version text:=nullif(upper(btrim(payload->>'release_version',E' \t\r\n')),'');
 include_new boolean:=coalesce(payload->'show_to_new_members'='true'::jsonb,false);
 fields jsonb;
 saved private.hh_app_notices%rowtype;
begin
 if notice_kind is null or notice_kind not in ('notice','update') then raise exception 'Choose notice or update';end if;
 if payload ? 'show_to_new_members' and
    (jsonb_typeof(payload->'show_to_new_members')<>'boolean' or notice_kind<>'notice') then
  raise exception 'Choose a valid announcement audience';
 end if;
 if jsonb_typeof(payload->'release_version') not in ('string','null')
  or (notice_release_version is not null and notice_release_version !~ '^V(0|[1-9][0-9]{0,5})\.[0-9]$') then
  raise exception 'Enter a release version like V2.1';
 end if;
 if notice_kind='notice' and notice_release_version is not null then raise exception 'Release versions are for app updates';end if;
 fields:=private.hh_notice_fields(notice_id,payload,true);

 perform pg_advisory_xact_lock(hashtextextended('hh-notice-images:'||notice_id::text,0));
 select * into saved from private.hh_app_notices where id=notice_id;
 if found then
  if (saved.kind,saved.title,saved.body,saved.image_path,saved.image_alt,saved.release_version,saved.show_to_new_members)
   is distinct from (notice_kind,fields->>'title',fields->>'body',fields->>'image_path',fields->>'image_alt',notice_release_version,include_new) then
   raise exception 'This notice was already published with different content';
  end if;
  return;
 end if;
 if notice_kind='update' and notice_release_version is null then raise exception 'Enter a release version like V2.1';end if;
 if fields->>'image_path' is not null and not exists(
  select 1 from storage.objects o where o.bucket_id='hh-notice-images' and o.name=fields->>'image_path'
 ) then raise exception 'Upload the image before publishing this notice';end if;
 insert into private.hh_app_notices(id,kind,title,body,published_by,image_path,image_alt,release_version,show_to_new_members)
 values(notice_id,notice_kind,fields->>'title',fields->>'body',auth.uid(),fields->>'image_path',fields->>'image_alt',notice_release_version,include_new);
end;
$$;

-- Add one field to both snapshots without changing the seasonal or release rules.
do $migration$
declare
 definition text:=pg_get_functiondef('private.hh_content_snapshot(boolean)'::regprocedure);
 projection constant text:=$old$'release_version',n.release_version$old$;
begin
 if position(projection in definition)=0 then raise exception 'Expected notice version in content snapshot';end if;
 execute replace(definition,projection,projection||$new$,'show_to_new_members',n.show_to_new_members$new$);
end;
$migration$;

create or replace function private.hh_admin_content(action text,payload jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare notice_id uuid;
begin
 if private.hh_site_admin_issuer(auth.uid()) is null then raise exception 'Admin access required' using errcode='42501';end if;
 if private.hh_admin_needs_second_factor() then raise exception 'Verify your second factor to continue' using errcode='42501';end if;
 if action='snapshot' then return private.hh_content_snapshot(true);end if;
 if jsonb_typeof(payload) is distinct from 'object' then raise exception 'Invalid content request';end if;
 if action in ('publish_notice','archive_notice','set_notice_audience') then
  if jsonb_typeof(payload->'id') is distinct from 'string' or payload->>'id' !~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then
   raise exception 'Choose a valid notice';
  end if;
  notice_id:=(payload->>'id')::uuid;
 end if;
 if action='publish_notice' then
  perform pg_advisory_xact_lock(hashtextextended('hh-notice-images:'||notice_id::text,0));
  if exists(select 1 from private.hh_app_releases where id=notice_id) then
   raise exception 'Publish this update through Releases';
  end if;
  perform private.hh_publish_notice(notice_id,payload);
 elsif action='set_notice_audience' then
  if jsonb_typeof(payload->'show_to_new_members') is distinct from 'boolean' then
   raise exception 'Choose a valid announcement audience';
  end if;
  update private.hh_app_notices set show_to_new_members=(payload->>'show_to_new_members')::boolean
   where id=notice_id and kind='notice' and archived_at is null;
  if not found then raise exception 'Choose an active announcement';end if;
 elsif action='archive_notice' then
  update private.hh_app_notices set archived_at=now() where id=notice_id and archived_at is null;
  if not found and not exists(select 1 from private.hh_app_notices where id=notice_id) then raise exception 'Notice no longer exists';end if;
 elsif action='set_palette' then
  perform private.hh_set_seasonal_palette(payload);
 else
  raise exception 'Unsupported content request';
 end if;
 return private.hh_content_snapshot(true);
end;
$$;
