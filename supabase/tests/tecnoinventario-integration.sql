-- Run inside BEGIN + proposed migration + this script + ROLLBACK.
-- Synthetic accounts and inventory never survive the transaction.
create temporary table tecno_test_ids as select id,row_number() over(order by id) n from public.avalia_educational_units where active limit 2;
grant select on tecno_test_ids to authenticated;
insert into auth.users(id,email,aud,role) values
 ('fe000000-0000-4000-8000-000000000001','tecno-admin-test@example.invalid','authenticated','authenticated'),
 ('fe000000-0000-4000-8000-000000000002','tecno-unit-test@example.invalid','authenticated','authenticated'),
 ('fe000000-0000-4000-8000-000000000003','tecno-denied-test@example.invalid','authenticated','authenticated');
insert into public.semed_people(user_id,email,full_name,active,account_status,must_change_password)
select id,email,'Teste transacional Tecno',true,'ACTIVE',false from auth.users where id in ('fe000000-0000-4000-8000-000000000001','fe000000-0000-4000-8000-000000000002','fe000000-0000-4000-8000-000000000003')
on conflict(user_id) do update set active=true,account_status='ACTIVE',must_change_password=false;
insert into public.semed_user_profiles(user_id,profile_id)
select 'fe000000-0000-4000-8000-000000000001'::uuid,id from public.semed_profiles where code='TECNO_ADMIN';
insert into public.semed_user_profiles(user_id,profile_id)
select 'fe000000-0000-4000-8000-000000000001'::uuid,id from public.semed_profiles where code='ADMIN_GERAL';
insert into public.semed_user_profiles(user_id,profile_id)
select 'fe000000-0000-4000-8000-000000000002'::uuid,id from public.semed_profiles where code='TECNO_UNIDADE';
insert into public.semed_user_module_roles(user_id,module_id,role_code,scope)
select 'fe000000-0000-4000-8000-000000000002',id,'OPERADOR DE UNIDADE',jsonb_build_object('mode','UNIT','value',(select id::text from tecno_test_ids where n=1)) from public.semed_modules where code='tecnoinventario';

create function pg_temp.tecno_assert(ok boolean,message text) returns void language plpgsql as $$ begin if ok is distinct from true then raise exception 'TEST FAILED: %',message; end if; end $$;
create function pg_temp.tecno_denied(statement text,expected text default '42501') returns void language plpgsql as $$
begin
 begin execute statement; exception when others then if sqlstate=expected then return; else raise; end if; end;
 raise exception 'TEST FAILED: operation unexpectedly succeeded: %',statement;
end $$;
set local role anon;
select pg_temp.tecno_denied('select public.tecno_inventory()');
reset role;
select set_config('request.jwt.claims','{"sub":"fe000000-0000-4000-8000-000000000003","role":"authenticated"}',true);
set local role authenticated;
select pg_temp.tecno_denied('select public.tecno_inventory()');
reset role;
select set_config('request.jwt.claims','{"sub":"fe000000-0000-4000-8000-000000000001","role":"authenticated"}',true);
set local role authenticated;
select public.save_semed_shared_unit(u.id,u.organization_id,u.name,case t.n when 1 then '991' else '992' end,true,null) from public.avalia_educational_units u join tecno_test_ids t on t.id=u.id;
reset role;
update private.tecno_revision set revision=1 where id=true;
set local role authenticated;
select public.tecno_mutate(1,(select jsonb_agg(jsonb_build_object('kind','equipment','id',case n when 1 then 'ee000000-0000-4000-8000-000000000001' else 'ee000000-0000-4000-8000-000000000002' end,'data',jsonb_build_object('unitId',id,'type','Desktop','status','Em uso','tag',''))) from tecno_test_ids));
select public.tecno_mutate(2,jsonb_build_array(jsonb_build_object('kind','label','id','ed000000-0000-4000-8000-000000000001','unitId',(select id from tecno_test_ids where n=1),'year',2026,'number','CLIENT-FORGED','sequence',9999,'equipmentId','ee000000-0000-4000-8000-000000000001')));
select pg_temp.tecno_assert((select number='SEMED - 991 - 2026 - 000001' from public.tecno_labels where id='ed000000-0000-4000-8000-000000000001'),'server allocates label');
select pg_temp.tecno_assert((select data->>'tag'='SEMED - 991 - 2026 - 000001' from public.tecno_equipment where id='ee000000-0000-4000-8000-000000000001'),'automatic equipment tag uses allocated number');
select pg_temp.tecno_assert(jsonb_array_length(public.tecno_inventory()->'equipment')=2,'snapshot sees committed transaction commands');
select pg_temp.tecno_denied('select public.tecno_mutate(0,''[{"kind":"archive","id":"ee000000-0000-4000-8000-000000000001"}]'')','40001');
reset role;
select set_config('request.jwt.claims','{"sub":"fe000000-0000-4000-8000-000000000002","role":"authenticated"}',true);
set local role authenticated;
select pg_temp.tecno_assert(jsonb_array_length(public.tecno_inventory()->'units')=1,'scoped shared units');
select pg_temp.tecno_assert(jsonb_array_length(public.tecno_inventory()->'equipment')=1,'snapshot isolates schools');
select pg_temp.tecno_assert((select count(*)=1 from public.tecno_equipment),'direct Data API table reads also isolate schools');
select pg_temp.tecno_denied('update public.tecno_equipment set data=''{}'' where id=''ee000000-0000-4000-8000-000000000001''');
select pg_temp.tecno_denied('select public.tecno_mutate(3,''[{"kind":"archive","id":"ee000000-0000-4000-8000-000000000001"}]'')');
select pg_temp.tecno_denied('select public.tecno_mutate(3,''[{"kind":"equipment","id":"ee000000-0000-4000-8000-000000000002","data":{"unitId":"00000000-0000-0000-0000-000000000000","type":"Tablet","status":"Em uso"}}]'')');
select pg_temp.tecno_denied('select public.tecno_mutate(3,''[{"kind":"catalog","data":{"maker":"X","family":"Y","model":"Z","active":true}}]'')');
select public.tecno_mutate(3,jsonb_build_array(jsonb_build_object('kind','check','equipmentId','ee000000-0000-4000-8000-000000000001','unitId',(select id from tecno_test_ids where n=1),'status','Em manutenção','note','Divergência fictícia','extra',false,'at','1900-01-01')));
select pg_temp.tecno_assert((select count(*)=1 from public.tecno_checks where created_by=auth.uid() and created_at>now()-interval '1 minute'),'actor and time generated by server');
select pg_temp.tecno_assert((select data->>'status'='Em uso' from public.tecno_equipment),'conference does not silently relocate or change equipment');
select pg_temp.tecno_denied('select public.tecno_mutate(4,''[{"kind":"check","equipmentId":"ee000000-0000-4000-8000-000000000001","unitId":"00000000-0000-0000-0000-000000000000","status":"Em uso","note":"","extra":false}]'')');
reset role;
-- An expired override cannot preserve access. Revocation is checked on every RPC.
update public.semed_user_module_roles set scope=jsonb_build_object('mode','READ_ONLY','value',(select id::text from tecno_test_ids where n=1)) where user_id='fe000000-0000-4000-8000-000000000002';
set local role authenticated;
select pg_temp.tecno_assert(jsonb_array_length(public.tecno_inventory()->'equipment')=1,'read-only scope retains authorized reads');
select pg_temp.tecno_denied(format('select public.tecno_mutate(4,%L::jsonb)',jsonb_build_array(jsonb_build_object('kind','check','equipmentId','ee000000-0000-4000-8000-000000000001','unitId',(select id from tecno_test_ids where n=1),'status','Em uso','note','','extra',false))));
reset role;
update public.semed_user_profiles set active=false where user_id='fe000000-0000-4000-8000-000000000002';
set local role authenticated;
select pg_temp.tecno_denied('select public.tecno_inventory()');
reset role;
select 'PASS: anonymous, denied profile, shared units, server labels, snapshot, optimistic concurrency, RLS school isolation, write bypass, delete privilege, cross-unit mutation, catalog privilege, conference integrity, read-only scope, revocation' as result;
