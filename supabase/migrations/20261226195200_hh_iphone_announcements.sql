-- iPhone releases are independent of web releases. Only the owner-authorized
-- Apple function can save drafts or record the result of a manual confirmation.
create table private.hh_iphone_releases (
 apple_id uuid not null,
 version text not null check (version ~ '^[0-9]{1,6}(\.[0-9]{1,6}){1,2}$'),
 build text not null check (build ~ '^[1-9][0-9]{0,7}$'),
 primary key(apple_id,build),
 revision uuid not null default gen_random_uuid(),
 notice_id uuid unique not null default gen_random_uuid(),
 fields jsonb not null default '{"title":"","body":"","image_path":null,"image_alt":null}',
 stage text not null default 'draft' check(stage in ('draft','sending','sent','retry','available')),
 quiet boolean,
 operator_id uuid references auth.users(id) on delete set null,
 updated_at timestamptz not null default now(),
 requested_at timestamptz,
 available_at timestamptz,
 check ((stage='draft') = (quiet is null)),
 check ((stage='available') = (available_at is not null))
);
alter table private.hh_iphone_releases enable row level security;
revoke all on private.hh_iphone_releases from public,anon,authenticated,service_role;

-- A fresh, single-use poll ticket can read Apple status only. It never authorizes a release.
create table private.hh_iphone_poll (
 singleton boolean primary key default true check(singleton),
 ticket uuid not null, expires_at timestamptz not null
);
alter table private.hh_iphone_poll enable row level security;
revoke all on private.hh_iphone_poll from public,anon,authenticated,service_role;

alter table private.hh_app_notices add column iphone_build integer check(iphone_build >= 10);
alter table private.hh_app_notices drop constraint hh_app_notices_release_version_check,
 add constraint hh_app_notices_release_version_check check (
  release_version is null or (kind='update' and (release_version ~ '^V(0|[1-9][0-9]{0,5})\.[0-9]$'
   or (iphone_build is not null and release_version ~ '^V[0-9]{1,6}(\.[0-9]{1,6}){1,2}$')))
 );

-- Display preference, never authorization. Authenticated household membership
-- remains mandatory. Old iPhone clients and web clients do not send this tag.
create function private.hh_installed_iphone() returns integer language sql stable set search_path='' as $$
 select substring(nullif(current_setting('request.headers',true),'')::jsonb->>'x-client-info'
  from '^hh-iphone/([1-9][0-9]{0,7})$')::integer
$$;
revoke all on function private.hh_installed_iphone() from public,anon,authenticated;

create function private.hh_iphone_worker(op text, payload jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
 r private.hh_iphone_releases%rowtype;
 candidate jsonb;
 artwork uuid;
 checked_fields jsonb;
 silent boolean;
begin
 if op='poll' then
  delete from private.hh_iphone_poll where ticket=(payload->>'ticket')::uuid and expires_at>now();
  if not found then return 'false'::jsonb; end if;
  return to_jsonb(exists(select from private.hh_iphone_releases where stage in ('sent','sending')));
 end if;

 if op='snapshot' or op='sync' then
  if op='sync' then
   for r in select * from private.hh_iphone_releases where stage in ('sending','sent') for update loop
    select item into candidate from jsonb_array_elements(payload->'versions') item
     where item->>'id'=r.apple_id::text and item->>'version'=r.version and item->>'build'=r.build
     limit 1;
    if not found then continue; end if;
    if candidate->>'state' in ('READY_FOR_DISTRIBUTION','READY_FOR_SALE') then
     if not r.quiet then
      if r.fields->>'image_path' is not null and not exists(
       select from storage.objects where bucket_id='hh-notice-images' and name=r.fields->>'image_path'
      ) then raise exception 'Saved artwork unavailable';end if;
      insert into private.hh_app_notices(id,kind,title,body,published_by,image_path,image_alt,release_version,iphone_build)
       values(r.notice_id,'update',r.fields->>'title',r.fields->>'body',r.operator_id,
              r.fields->>'image_path',r.fields->>'image_alt','V'||r.version,r.build::integer);
     end if;
     update private.hh_iphone_releases set stage='available',available_at=now(),updated_at=now(),revision=gen_random_uuid()
      where apple_id=r.apple_id and build=r.build;
    elsif r.stage='sending' and candidate->>'state'='PENDING_DEVELOPER_RELEASE'
      and r.requested_at < now()-interval '10 minutes' then
     -- An ambiguous network response must never cause another automatic POST.
     update private.hh_iphone_releases set stage='retry',updated_at=now(),revision=gen_random_uuid()
      where apple_id=r.apple_id and build=r.build;
    end if;
   end loop;
  end if;
  return coalesce((select jsonb_agg(to_jsonb(h)-'operator_id' order by h.updated_at desc)
    from private.hh_iphone_releases h),'[]'::jsonb);
 end if;
 if op is null or op not in ('save','claim','accept','decline') then raise exception 'Unknown action'; end if;
 perform pg_advisory_xact_lock(hashtextextended('hh-iphone:'||(payload->>'id'),0));
 select * into r from private.hh_iphone_releases
  where apple_id=(payload->>'id')::uuid and build=payload->>'build' for update;
 if not found then
  if op not in ('save','claim') or payload->>'revision' is not null then raise exception 'Missing draft';end if;
  insert into private.hh_iphone_releases(apple_id,version,build)
   values((payload->>'id')::uuid,payload->>'version',payload->>'build') returning * into r;
 elsif r.version is distinct from payload->>'version' or r.revision::text is distinct from payload->>'revision' then
  raise exception 'Stale iPhone release. Refresh first.';
 end if;
 if op in ('save','claim') then
  if r.stage not in ('draft','retry') then raise exception 'Release already requested';end if;
  if op='save' then
   artwork:=coalesce(split_part(payload->'fields'->>'image_path','/',1)::uuid,gen_random_uuid());
   perform pg_advisory_xact_lock(hashtextextended('hh-notice-images:'||artwork::text,0));
   checked_fields:=private.hh_notice_fields(artwork,payload->'fields',false);
   if checked_fields->>'image_path' is not null and (
    not exists(select from storage.objects where bucket_id='hh-notice-images' and name=checked_fields->>'image_path')
    or exists(select from private.hh_app_notices where id=artwork)
    or exists(select from private.hh_app_releases where id=artwork)
   ) then raise exception 'Invalid iPhone artwork';end if;
   update private.hh_iphone_releases set fields=checked_fields,notice_id=artwork,
    stage='draft',quiet=null,updated_at=now(),revision=gen_random_uuid()
    where apple_id=r.apple_id and build=r.build returning * into r;
  else
   silent:=(payload->>'quiet')::boolean;
   if silent is null or payload->>'operator' is null then raise exception 'Explicit release choice required'; end if;
   if not silent then
    if r.build::int<10 then raise exception 'This build cannot identify installed versions';end if;
    perform private.hh_notice_fields(r.notice_id,r.fields,true);
    if r.fields->>'image_path' is not null and not exists(
      select from storage.objects where bucket_id='hh-notice-images' and name=r.fields->>'image_path'
    ) then raise exception 'Missing artwork';end if;
   end if;
   update private.hh_iphone_releases set stage='sending',quiet=silent,operator_id=(payload->>'operator')::uuid,
    requested_at=now(),updated_at=now(),revision=gen_random_uuid()
    where apple_id=r.apple_id and build=r.build returning * into r;
  end if;
 else
  if r.stage<>'sending' then raise exception 'No release in progress';end if;
  update private.hh_iphone_releases set stage=case when op='accept' then 'sent' else 'retry' end,
    updated_at=now(),revision=gen_random_uuid() where apple_id=r.apple_id and build=r.build returning * into r;
 end if;
 return to_jsonb(r)-'operator_id';
end;
$$;
create function public.hh_iphone_worker(op text,payload jsonb) returns jsonb
 language sql security invoker set search_path='' as $$select private.hh_iphone_worker(op,payload)$$;
revoke all on function private.hh_iphone_worker(text,jsonb),public.hh_iphone_worker(text,jsonb) from public,anon,authenticated;
grant execute on function private.hh_iphone_worker(text,jsonb),public.hh_iphone_worker(text,jsonb) to service_role;

-- Never show a new feature on a phone that lacks it. Past releases remain in history.
CREATE OR REPLACE FUNCTION private.hh_content_snapshot(include_archived boolean)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
 with windows as (
  select catalog.palette,catalog.position,coalesce(p.enabled,false) as enabled,p.starts_on,p.stops_on,
   p.starts_on::timestamp at time zone 'America/Toronto' as starts_at,
   p.stops_on::timestamp at time zone 'America/Toronto' as stops_at
  from unnest(array['spring','summer','autumn','winter','easter','halloween','christmas','thanksgiving'])
   with ordinality as catalog(palette,position)
  left join private.hh_seasonal_palettes p on p.palette=catalog.palette
 ), schedule as (
  select w.*,enabled and (starts_at is null or starts_at<=now()) and (stops_at is null or stops_at>now()) as active
  from windows w
 )
 select jsonb_build_object(
  'notices',coalesce((
   select jsonb_agg(
    jsonb_build_object('id',n.id,'kind',n.kind,'title',n.title,'body',n.body,'published_at',n.published_at,'image_path',n.image_path,'image_alt',n.image_alt,'release_version',n.release_version)
    || case when include_archived then jsonb_build_object('archived_at',n.archived_at) else '{}'::jsonb end
    order by n.published_at desc,n.id
   )
   from private.hh_app_notices n where include_archived or (n.archived_at is null
    and (n.iphone_build is null or n.iphone_build=private.hh_installed_iphone()))
  ),'[]'::jsonb),
  'seasonal_palettes',coalesce((
   select jsonb_agg(p.palette order by p.position) from schedule p where case when include_archived then p.enabled else p.active end
  ),'[]'::jsonb)
 ) || case when include_archived then jsonb_build_object('palette_schedule',(
  select jsonb_agg(jsonb_build_object('palette',p.palette,'enabled',p.enabled,'starts_on',p.starts_on,'stops_on',p.stops_on) order by p.position)
  from schedule p
 )) else jsonb_build_object(
  'palette_expiries',coalesce((
   select jsonb_object_agg(p.palette,to_char(p.stops_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS"Z"'))
   from schedule p where p.active and p.stops_at is not null
  ),'{}'::jsonb),
  'next_palette_change_at',(
   select to_char(min(b.at) at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS"Z"')
   from schedule p cross join lateral (values (p.starts_at),(p.stops_at)) b(at)
   where p.enabled and b.at>now()
  )
 ) end;
$function$
;

CREATE OR REPLACE FUNCTION private.hh_member_notice_history(before_published_at timestamp with time zone, before_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare page_size constant int:=20;
begin
 if not exists(
  select 1 from public.household_members m join auth.users u on u.id=m.user_id
  where m.user_id=auth.uid() and u.email_confirmed_at is not null
 ) then raise exception 'Confirmed household membership required' using errcode='42501';end if;
 if (before_published_at is null)<>(before_id is null)
  or (before_published_at is not null and not isfinite(before_published_at)) then raise exception 'Invalid notice history cursor';end if;

 return (
  with page as (
   select n.id,n.kind,n.title,n.body,n.published_at,n.image_path,n.image_alt,n.release_version
   from private.hh_app_notices n
   where n.archived_at is null and (n.iphone_build is null or n.iphone_build<=private.hh_installed_iphone())
    and (before_published_at is null or n.published_at<before_published_at
    or (n.published_at=before_published_at and n.id>before_id))
   order by n.published_at desc,n.id limit (page_size+1)
  )
  select jsonb_build_object('notices',coalesce((
   select jsonb_agg(to_jsonb(rows) order by rows.published_at desc,rows.id)
   from (select * from page order by published_at desc,id limit page_size) rows
  ),'[]'::jsonb),'has_more',(select count(*)>page_size from page))
 );
end;
$function$
;

CREATE OR REPLACE FUNCTION private.hh_notice_image_draft(object_name text)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare image_notice uuid;
begin
 if not private.hh_notice_image_admin()
  or not storage.allow_any_operation(array['object.upload','object.upload_update','object.delete','object.delete_many'])
  or object_name is null
  or object_name !~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/artwork\.(jpg|png|webp)$' then return false;end if;
 image_notice:=split_part(object_name,'/',1)::uuid;
 perform pg_advisory_xact_lock(hashtextextended('hh-notice-images:'||image_notice::text,0));
 return not exists(select 1 from private.hh_app_notices where id=image_notice)
  and not exists(select 1 from private.hh_iphone_releases where notice_id=image_notice)
  and not exists(select 1 from private.hh_app_releases where id=image_notice and status not in ('ready','failed'));
end;
$function$
;

-- Legacy APNs clients do not report their installed build to the generic
-- announcement worker. Deliver iPhone-only updates in-app, never via that broadcast.
do $migration$
declare f regprocedure:=to_regprocedure('private.iphone_alerts(text,jsonb)');
 source text;
 clause constant text:=$q$where c.choices->'announcements'='true'::jsonb and n.archived_at is null$q$;
begin
 if f is not null then
  source:=pg_get_functiondef(f);
  if position(clause in source)=0 then raise exception 'Check the native announcement query';end if;
  execute replace(source,clause,clause||' and n.iphone_build is null');
 end if;
end;
$migration$;
