-- Comunicação/CREI session proof. Only the verified server bridge can register it.
create table private.portal_security_settings (
 singleton boolean primary key default true check(singleton),mfa_required boolean not null default false
);
insert into private.portal_security_settings(singleton,mfa_required) values(true,false);
create table private.portal_mfa_sessions (
 session_id uuid primary key references auth.sessions(id) on delete cascade,
 user_id uuid not null references auth.users(id) on delete cascade,
 central_user_id uuid not null,valid_until timestamptz not null,verified_at timestamptz not null default now()
);
alter table private.portal_security_settings enable row level security;
alter table private.portal_mfa_sessions enable row level security;
revoke all on private.portal_security_settings,private.portal_mfa_sessions from public,anon,authenticated;
grant usage on schema private to service_role,authenticator;
grant select,insert,update on private.portal_mfa_sessions to service_role;
grant select on auth.sessions to service_role;
grant usage on schema auth to service_role;

create function public.register_portal_mfa_session(p_session uuid,p_user uuid,p_central_user uuid,p_valid_until timestamptz)
returns void language plpgsql security invoker set search_path='' as $$
begin
 if p_valid_until<=now() or not exists(select 1 from auth.sessions where id=p_session and user_id=p_user) then
  raise exception 'Invalid bridge session' using errcode='42501';
 end if;
 insert into private.portal_mfa_sessions(session_id,user_id,central_user_id,valid_until)
 values(p_session,p_user,p_central_user,least(p_valid_until,now()+interval '5 minutes'))
 on conflict(session_id) do update set central_user_id=excluded.central_user_id,valid_until=excluded.valid_until,verified_at=now()
 where private.portal_mfa_sessions.user_id=excluded.user_id;
end $$;
revoke all on function public.register_portal_mfa_session(uuid,uuid,uuid,timestamptz) from public,anon,authenticated;
grant execute on function public.register_portal_mfa_session(uuid,uuid,uuid,timestamptz) to service_role;

create function private.portal_mfa_allowed() returns boolean
language sql stable security definer set search_path='' as $$
 select not coalesce((select mfa_required from private.portal_security_settings where singleton),true)
 or exists(select 1 from private.portal_mfa_sessions p join auth.sessions s on s.id=p.session_id and s.user_id=p.user_id
  where p.session_id::text=auth.jwt()->>'session_id' and p.user_id=auth.uid() and p.valid_until>now()
  and (s.not_after is null or s.not_after>now()))
$$;
create function private.portal_require_mfa() returns void
language plpgsql stable security definer set search_path='' as $$
begin
 if auth.jwt()->>'role'='authenticated' and not private.portal_mfa_allowed() then
  raise exception 'MFA_REQUIRED: valide sua sessão pelo portal.' using errcode='42501';
 end if;
end $$;
create function public.portal_mfa_session_valid() returns boolean
language sql stable security invoker set search_path='' as $$select private.portal_mfa_allowed()$$;
revoke all on function private.portal_mfa_allowed(),private.portal_require_mfa(),public.portal_mfa_session_valid() from public,anon,authenticated;
grant execute on function private.portal_mfa_allowed(),private.portal_require_mfa(),public.portal_mfa_session_valid() to authenticated;
grant execute on function private.portal_require_mfa() to authenticator,anon,service_role;
do $policies$
declare t record;
begin
 for t in select schemaname,tablename from pg_tables where schemaname='public' and rowsecurity
  union all select schemaname,tablename from pg_tables where schemaname='storage' and tablename='objects'
 loop
  execute format('create policy portal_mfa_gate on %I.%I as restrictive for all to authenticated using ((select private.portal_mfa_allowed())) with check ((select private.portal_mfa_allowed()))',t.schemaname,t.tablename);
 end loop;
 if exists(select 1 from pg_roles r cross join lateral unnest(r.rolconfig) c where r.rolname='authenticator' and c like 'pgrst.db_pre_request=%' and c<>'pgrst.db_pre_request=') then raise exception 'Existing pre-request hook must be preserved'; end if;
end $policies$;
alter role authenticator set pgrst.db_pre_request='private.portal_require_mfa';
notify pgrst,'reload config';
