-- Staged rollout. Activation is separate, after all clients and bridges pass tests.
create table private.portal_security_settings (
 singleton boolean primary key default true check(singleton),
 mfa_required boolean not null default false
);
insert into private.portal_security_settings(singleton,mfa_required) values(true,false);
revoke all on private.portal_security_settings from public,anon,authenticated;
alter table private.portal_security_settings enable row level security;

create function private.portal_mfa_verified() returns boolean
language sql stable security definer set search_path='' as $$
 select coalesce(auth.jwt()->>'aal'='aal2',false)
 and auth.uid() is not null
 and exists(select 1 from auth.mfa_factors f where f.user_id=auth.uid() and f.status='verified' and f.factor_type='totp')
 and exists(select 1 from auth.sessions s where s.id::text=auth.jwt()->>'session_id' and s.user_id=auth.uid()
   and (s.not_after is null or s.not_after>now()))
$$;
create function private.portal_mfa_required() returns boolean
language sql stable security definer set search_path='' as $$
 select coalesce((select mfa_required from private.portal_security_settings where singleton),true)
$$;
create function private.portal_mfa_allowed() returns boolean
language sql stable security definer set search_path='' as $$
 select not private.portal_mfa_required() or private.portal_mfa_verified()
$$;
create function private.portal_require_mfa() returns void
language plpgsql stable security definer set search_path='' as $$
begin
 if auth.jwt()->>'role'='authenticated' and not private.portal_mfa_allowed() then
  raise exception 'MFA_REQUIRED: conclua a verificação em duas etapas no portal.' using errcode='42501';
 end if;
end $$;
revoke all on function private.portal_mfa_verified(),private.portal_mfa_required(),private.portal_mfa_allowed(),private.portal_require_mfa() from public,anon,authenticated;
grant execute on function private.portal_mfa_verified(),private.portal_mfa_required(),private.portal_mfa_allowed(),private.portal_require_mfa() to authenticated;
grant usage on schema private to authenticator;
grant execute on function private.portal_require_mfa() to authenticator,anon,service_role;

-- Explicit checks also protect context called under a SECURITY DEFINER helper.
do $patch$
declare body text; definition text;
begin
 select prosrc,pg_get_functiondef(oid) into body,definition from pg_proc where oid='public.get_my_access_context()'::regprocedure;
 if position('where user_id=(select auth.uid()) and active and account_status=' in body)=0 then raise exception 'Unexpected context definition'; end if;
 definition:=replace(definition,'where user_id=(select auth.uid()) and active and account_status=',
 'where private.portal_mfa_allowed() and user_id=(select auth.uid()) and active and account_status=');
 definition:=replace(definition,'''portal_admin'',lower(person.email)',
 '''security'',jsonb_build_object(''mfa_required'',private.portal_mfa_required(),''mfa_verified'',private.portal_mfa_verified()), ''portal_admin'',lower(person.email)');
 execute definition;
 select pg_get_functiondef(oid) into definition from pg_proc where oid='private.semed_can_module(text,text)'::regprocedure;
 if position('where person.user_id=' in definition)=0 then raise exception 'Unexpected permissions definition'; end if;
 execute replace(definition,'where person.user_id=','where private.portal_mfa_allowed() and person.user_id=');
 select pg_get_functiondef(oid) into definition from pg_proc where oid='private.is_detic_portal_admin()'::regprocedure;
 if position('where user_id=' in definition)=0 then raise exception 'Unexpected admin definition'; end if;
 execute replace(definition,'where user_id=','where private.portal_mfa_allowed() and user_id=');
end $patch$;

-- Add, never replace existing operation/unit policies. Applies to Storage and
-- Realtime too; the pre-request hook alone would protect only PostgREST.
do $policies$
declare t record;
begin
 for t in select schemaname,tablename from pg_tables where schemaname='public' and rowsecurity
  union all select schemaname,tablename from pg_tables where schemaname='storage' and tablename='objects'
 loop
  execute format('create policy portal_mfa_gate on %I.%I as restrictive for all to authenticated using ((select private.portal_mfa_allowed())) with check ((select private.portal_mfa_allowed()))',t.schemaname,t.tablename);
 end loop;
 if exists(select 1 from pg_roles r cross join lateral unnest(r.rolconfig) c where r.rolname='authenticator' and c like 'pgrst.db_pre_request=%' and c<>'pgrst.db_pre_request=') then
  raise exception 'Existing pre-request hook must be preserved';
 end if;
end $policies$;
alter role authenticator set pgrst.db_pre_request='private.portal_require_mfa';
notify pgrst,'reload config';
