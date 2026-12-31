-- An invitation still requires an authorized issuer. Keep sign-in checks,
-- duplicate protection, delivery throttles and the 14-day expiry unchanged.
-- Replace only the two existing quota checks, preserving each environment's
-- function attributes, permissions, and any other invitation handling.
do $migration$
declare
 host_fn text := pg_get_functiondef('private.pilot_invitations(text,text,uuid)'::regprocedure);
 admin_fn text := pg_get_functiondef('private.hh_admin_dashboard(text,jsonb)'::regprocedure);
 host_quota text := $host$if (select count(*) from private.pilot_invites where host_user_id=uid and (used_at is not null or expires_at>now()))>=14 then raise exception 'This pilot has room for fourteen invited households. Revoke an unused invitation to free a place.'; end if;$host$;
 admin_quota text := $admin$if (select count(*) from private.pilot_invites where host_user_id=issuer_id and (used_at is not null or expires_at>now()))>=14 then
  raise exception 'This pilot has room for fourteen invited households. Revoke an unused invitation to free a place.';
 end if;$admin$;
begin
 -- The stored bodies can have Windows or Unix newlines.
 admin_quota := replace(admin_quota, E'\r\n', E'\n');
 if position(E'\r\n' in admin_fn)>0 then
  admin_quota := replace(admin_quota, E'\n', E'\r\n');
 end if;
 if position(host_quota in host_fn)=0 or position(admin_quota in admin_fn)=0
    or position($old$),'total',14)$old$ in admin_fn)=0 then
  raise exception 'Expected the original household limits in both invitation functions';
 end if;
 host_fn := replace(host_fn, host_quota, '');
 host_fn := replace(host_fn, 'Serialize slot allocation across devices.', 'Serialize invitation checks across devices.');
 admin_fn := replace(admin_fn, admin_quota, '');
 -- Cached Admin builds still read capacity and compare used >= total.
 -- A null total would act like zero and disable their send button.
 admin_fn := replace(admin_fn, $old$),'total',14)$old$, $new$),'total','unlimited')$new$);
 execute host_fn;
 execute admin_fn;
end;
$migration$;
