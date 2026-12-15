begin;
do $test$
declare actor uuid:='fe400000-0000-4000-8000-000000000001'; sid uuid:=gen_random_uuid(); factor uuid:=gen_random_uuid(); denied boolean;
begin
 if not exists(select 1 from auth.users where id=actor and email='mfa-security-fixture@example.invalid') then raise exception 'Disposable fixture required'; end if;
 update private.portal_security_settings set mfa_required=true where singleton;
 update public.semed_people set active=true,account_status='ACTIVE',must_change_password=false,access_starts_at=null,access_ends_at=null where user_id=actor;
 insert into auth.sessions(id,user_id,created_at,updated_at,aal) values(sid,actor,now(),now(),'aal2');
 insert into auth.mfa_factors(id,user_id,factor_type,status,created_at,updated_at) values(factor,actor,'totp','verified',now(),now());
 perform set_config('request.jwt.claims',jsonb_build_object('sub',actor,'role','authenticated','aal','aal1','session_id',sid,'user_metadata',jsonb_build_object('aal','aal2'))::text,true);
 perform set_config('request.jwt.claim.sub',actor::text,true);
 execute 'set local role authenticated';
 if private.portal_mfa_allowed() then raise exception 'AAL1 accepted'; end if;
 if exists(select 1 from public.semed_people where user_id=actor) then raise exception 'AAL1 RLS bypass'; end if;
 denied:=false;begin perform private.portal_require_mfa();exception when insufficient_privilege then denied:=true;end;
 if not denied then raise exception 'AAL1 RPC gate bypass'; end if;
 execute 'reset role';
 perform set_config('request.jwt.claims',jsonb_build_object('sub',actor,'role','authenticated','aal','aal2','session_id',sid)::text,true);
 execute 'set local role authenticated';
 if not private.portal_mfa_allowed() then raise exception 'Valid AAL2 denied'; end if;
 perform private.portal_require_mfa();
 if public.get_my_access_context()->'security'->>'mfa_verified' is distinct from 'true' then raise exception 'AAL2 corporate context unavailable'; end if;
 execute 'reset role';
 delete from auth.mfa_factors where id=factor and user_id=actor;
 if private.portal_mfa_allowed() then raise exception 'Removed factor retained access'; end if;
end $test$;
select 'PASS: central AAL1 denied in RLS/RPC; user_metadata ignored; valid AAL2 accepted; removed factor denied. Rolled back.' result;
rollback;
