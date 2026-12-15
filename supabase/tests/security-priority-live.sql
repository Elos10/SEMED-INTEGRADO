-- Run only after the tested migrations. All synthetic fixtures are rolled back.
begin;
do $test$
declare
 actor uuid:='fe200000-0000-4000-8000-000000000001';
 other_actor uuid:='fe200000-0000-4000-8000-000000000002';
 unit_a uuid; unit_b uuid; org uuid; class_a uuid:=gen_random_uuid(); class_b uuid:=gen_random_uuid();
 student_a uuid:=gen_random_uuid(); student_b uuid:=gen_random_uuid();
 object_a text:='security-a-'||gen_random_uuid()::text; object_b text:='security-b-'||gen_random_uuid()::text;
 denied boolean; n integer;
begin
 if exists(select 1 from auth.users where id in (actor,other_actor)) then raise exception 'Fixture collision: abort'; end if;
 select id,organization_id into unit_a,org from public.avalia_educational_units where active limit 1;
 select id into unit_b from public.avalia_educational_units where active and organization_id=org and id<>unit_a limit 1;
 if unit_b is null then raise exception 'Two authorized fixture units required'; end if;
 insert into auth.users(id,email,aud,role,encrypted_password) values
 (actor,'security-a-'||actor::text||'@example.invalid','authenticated','authenticated','synthetic-old'),
 (other_actor,'security-b-'||other_actor::text||'@example.invalid','authenticated','authenticated','synthetic-old');
 insert into public.semed_people(user_id,email,full_name,active,account_status,must_change_password)
 values(actor,'security-a-'||actor::text||'@example.invalid','Security fixture A',true,'ACTIVE',false),
 (other_actor,'security-b-'||other_actor::text||'@example.invalid','Security fixture B',true,'ACTIVE',false)
 on conflict(user_id) do update set active=true,account_status='ACTIVE',must_change_password=false;
 insert into public.monitor_profiles(user_id,full_name,email,area,role,active)
 values(actor,'Security fixture A','security-a@example.invalid','Diretoria de Ensino','servidor',true),
 (other_actor,'Security fixture B','security-b@example.invalid','Diretoria de Ensino','servidor',true)
 on conflict(user_id) do update set active=true,role='servidor';
 insert into public.semed_user_profiles(user_id,profile_id)
 select actor,id from public.semed_profiles where code in ('MONITOR_RESPONSAVEL','AVALIACOES_PROFESSOR') on conflict do nothing;
 insert into public.semed_user_profiles(user_id,profile_id)
 select other_actor,id from public.semed_profiles where code='MONITOR_CONSULTA' on conflict do nothing;
 insert into public.semed_user_module_overrides(user_id,module_id,can_view,can_create,can_edit,can_delete,can_admin,scope,active)
 select actor,id,true,true,true,false,false,jsonb_build_object('mode','AREA','value','security-area-a'),true from public.semed_modules where code='monitor';
 insert into public.semed_user_module_overrides(user_id,module_id,can_view,can_create,can_edit,can_delete,can_admin,scope,active)
 select other_actor,id,true,false,false,false,false,jsonb_build_object('mode','AREA','value','security-area-a'),true from public.semed_modules where code='monitor';
 insert into public.semed_user_module_overrides(user_id,module_id,can_view,can_create,can_edit,can_delete,can_admin,scope,active)
 select actor,id,true,true,true,false,false,jsonb_build_object('mode','UNIT','value',unit_a::text),true from public.semed_modules where code='avaliacoes';
 insert into public.avalia_profiles(id,organization_id,name,role,active)
 values(actor,org,'Security fixture A','TEACHER',true)
 on conflict(id) do update set organization_id=excluded.organization_id,active=true;
 insert into public.monitor_records(collection,id,data,created_by,updated_by)
 values('objects',object_a,'{"area":"security-area-a"}',actor,actor),('objects',object_b,'{"area":"security-area-b"}',other_actor,other_actor);
 insert into public.avalia_school_classes(id,unit_id,name,grade,school_year,time_mode)
 values(class_a,unit_a,'SECURITY-'||class_a::text,1,2199,'PARTIAL'),(class_b,unit_b,'SECURITY-'||class_b::text,1,2199,'PARTIAL');
 insert into public.avalia_students(id,class_id,name,registration,active)
 values(student_a,class_a,'Synthetic A','SECURITY-'||student_a::text,true),(student_b,class_b,'Synthetic B','SECURITY-'||student_b::text,true);
 perform set_config('request.jwt.claims',jsonb_build_object('sub',actor,'role','authenticated')::text,true);
 perform set_config('request.jwt.claim.sub',actor::text,true);
 execute 'set local role authenticated';
 denied:=false;
 begin update public.semed_people set account_status='SUSPENDED' where user_id=actor;
 exception when insufficient_privilege then denied:=true; end;
 if not denied then raise exception 'Self account update was not denied'; end if;
 if (select count(*) from public.monitor_records where id in (object_a,object_b))<>1 then raise exception 'Monitor area isolation failed'; end if;
 if private.monitor_financial_scope('objects',object_b,'view') then raise exception 'Financial scope isolation failed'; end if;
 update public.monitor_records set data=data||'{"note":"allowed"}',updated_by=actor where id=object_a;
 get diagnostics n=row_count;
 if n<>1 then raise exception 'Authorized Monitor edit failed'; end if;
 update public.monitor_records set data=data||'{"note":"forbidden"}',updated_by=actor where id=object_b;
 get diagnostics n=row_count;
 if n<>0 then raise exception 'Cross-area Monitor edit succeeded'; end if;
 if (select count(*) from public.avalia_students where id in (student_a,student_b))<>1 then raise exception 'Data API student isolation failed'; end if;
 denied:=false;
 begin update public.avalia_students set class_id=class_b where id=student_a;
 exception when insufficient_privilege then denied:=true; end;
 if not denied then raise exception 'Student transfer outside scope was not denied'; end if;
 execute 'reset role';
 perform set_config('request.jwt.claims',jsonb_build_object('sub',other_actor,'role','authenticated')::text,true);
 perform set_config('request.jwt.claim.sub',other_actor::text,true);
 execute 'set local role authenticated';
 denied:=false;
 begin insert into public.monitor_records(collection,id,data,created_by,updated_by)
 values('objects','security-readonly-'||other_actor::text,'{"area":"security-area-a"}',other_actor,other_actor);
 exception when insufficient_privilege then denied:=true; end;
 if not denied then raise exception 'Monitor read-only creation was not denied'; end if;
 execute 'reset role';
 update public.semed_user_module_overrides set scope='{"mode":"OWN"}' where user_id=actor and module_id=(select id from public.semed_modules where code='monitor');
 perform set_config('request.jwt.claims',jsonb_build_object('sub',actor,'role','authenticated')::text,true);
 perform set_config('request.jwt.claim.sub',actor::text,true);
 execute 'set local role authenticated';
 denied:=false;
 begin insert into public.monitor_records(collection,id,data,created_by,updated_by)
 values('events','security-owned-injection-'||actor::text,jsonb_build_object('objectId',object_b),actor,actor);
 exception when insufficient_privilege then denied:=true; end;
 if not denied then raise exception 'OWN scope parent injection was not denied'; end if;
 execute 'reset role';
 update public.semed_user_module_overrides set scope='{"mode":"ASSIGNED"}' where user_id=actor and module_id=(select id from public.semed_modules where code='monitor');
 execute 'set local role authenticated';
 denied:=false;
 begin insert into public.monitor_records(collection,id,data,created_by,updated_by)
 values('events','security-assigned-injection-'||actor::text,jsonb_build_object('objectId',object_b,'assignedTo',actor::text),actor,actor);
 exception when insufficient_privilege then denied:=true; end;
 if not denied then raise exception 'ASSIGNED scope parent injection was not denied'; end if;
 execute 'reset role';
 update public.semed_people set must_change_password=true,password_changed_at=null where user_id=actor;
 perform set_config('request.jwt.claims',jsonb_build_object('sub',actor,'role','authenticated')::text,true);
 perform set_config('request.jwt.claim.sub',actor::text,true);
 execute 'set local role authenticated';
 denied:=false;
 begin perform public.confirm_my_password_change(); exception when insufficient_privilege then denied:=true; end;
 if not denied then raise exception 'Forged password confirmation was not denied'; end if;
 execute 'reset role';
 update auth.users set encrypted_password='synthetic-new' where id=actor;
 execute 'set local role authenticated';
 perform public.confirm_my_password_change();
 execute 'reset role';
 update public.semed_people set account_status='SUSPENDED' where user_id=actor;
 execute 'set local role authenticated';
 if exists(select 1 from public.monitor_records where id in (object_a,object_b)) then raise exception 'Suspended monitor access retained'; end if;
 if exists(select 1 from public.avalia_students where id in (student_a,student_b)) then raise exception 'Suspended assessment access retained'; end if;
 execute 'reset role';
end $test$;
select 'PASS: corporate self-update denied; password confirmation tied to Auth; Monitor write/read/financial scopes; direct student isolation and transfer prevention; suspended account denied' as result;
rollback;
