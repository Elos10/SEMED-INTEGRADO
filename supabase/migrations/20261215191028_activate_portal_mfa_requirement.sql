do $activation$
begin
 if to_regprocedure('private.portal_require_mfa()') is null then raise exception 'MFA gate not installed'; end if;
 if not exists(select 1 from pg_policies where schemaname='public' and policyname='portal_mfa_gate') then raise exception 'MFA policies not installed'; end if;
 if not exists(select 1 from pg_roles r cross join lateral unnest(r.rolconfig) c where r.rolname='authenticator' and c='pgrst.db_pre_request=private.portal_require_mfa') then raise exception 'MFA request gate not configured'; end if;
 update private.portal_security_settings set mfa_required=true where singleton;
 if not found then raise exception 'MFA settings missing'; end if;
end $activation$;
