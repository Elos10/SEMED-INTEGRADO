begin;
do $test$
declare actor uuid:='fe500000-0000-4000-8000-000000000001'; sid uuid:=gen_random_uuid(); denied boolean;
begin
 if exists(select 1 from auth.users where id=actor) then raise exception 'Fixture collision'; end if;
 insert into auth.users(id,email,aud,role,raw_user_meta_data) values(actor,'mfa-source-security-fixture@example.invalid','authenticated','authenticated','{"full_name":"MFA fixture"}');
 insert into auth.sessions(id,user_id,created_at,updated_at,aal) values(sid,actor,now(),now(),'aal1');
 update private.portal_security_settings set mfa_required=true where singleton;
 perform set_config('request.jwt.claims',jsonb_build_object('sub',actor,'role','authenticated','aal','aal2','session_id',sid)::text,true);
 perform set_config('request.jwt.claim.sub',actor::text,true);
 execute 'set local role authenticated';
 denied:=false;begin perform private.portal_require_mfa();exception when insufficient_privilege then denied:=true;end;
 if not denied then raise exception 'Source session without bridge proof accepted'; end if;
 denied:=false;begin perform public.register_portal_mfa_session(sid,actor,actor,now()+interval '5 minutes');exception when insufficient_privilege then denied:=true;end;
 if not denied then raise exception 'Client forged bridge proof'; end if;
 execute 'reset role';
 execute 'set local role service_role';
 perform public.register_portal_mfa_session(sid,actor,'fe400000-0000-4000-8000-000000000001',now()+interval '1 hour');
 execute 'reset role';
 execute 'set local role authenticated';
 perform private.portal_require_mfa();
 if not private.portal_mfa_allowed() then raise exception 'Bound source session denied'; end if;
 execute 'reset role';
 update private.portal_mfa_sessions set valid_until=now()-interval '1 second' where session_id=sid;
 if private.portal_mfa_allowed() then raise exception 'Expired proof accepted'; end if;
end $test$;
select 'PASS: source RPC without proof denied; client cannot forge proof; service-only session binding accepted; expired proof denied. Rolled back.' result;
rollback;
