-- Synthetic records only. The entire transaction is rolled back.
begin;
create temporary table label_test_context as
select id as unit_id,code,(select revision from private.tecno_revision) as revision
from public.avalia_educational_units u where active and code ~ '^[0-9]{3}$' and code<>'000'
and not exists(select 1 from public.tecno_labels l where l.unit_id=u.id and l.year in (2197,2198))
limit 1;
grant select,update on label_test_context to authenticated;
insert into auth.users(id,email,aud,role) values
('fe100000-0000-4000-8000-000000000001','label-admin-test@example.invalid','authenticated','authenticated'),
('fe100000-0000-4000-8000-000000000002','label-unit-test@example.invalid','authenticated','authenticated');
insert into public.semed_people(user_id,email,full_name,active,account_status,must_change_password)
select id,email,'Teste transacional etiquetas',true,'ACTIVE',false from auth.users
where id in ('fe100000-0000-4000-8000-000000000001','fe100000-0000-4000-8000-000000000002')
on conflict(user_id) do update set active=true,account_status='ACTIVE',must_change_password=false;
insert into public.semed_user_profiles(user_id,profile_id)
select 'fe100000-0000-4000-8000-000000000001',id from public.semed_profiles where code='TECNO_ADMIN';
insert into public.semed_user_profiles(user_id,profile_id)
select 'fe100000-0000-4000-8000-000000000002',id from public.semed_profiles where code='TECNO_UNIDADE';
insert into public.semed_user_module_roles(user_id,module_id,role_code,scope)
select 'fe100000-0000-4000-8000-000000000002',id,'OPERADOR DE UNIDADE',
jsonb_build_object('mode','UNIT','value',(select unit_id::text from label_test_context))
from public.semed_modules where code='tecnoinventario';
create function pg_temp.label_assert(ok boolean,message text) returns void language plpgsql as $$
begin if ok is distinct from true then raise exception 'TEST FAILED: %',message; end if; end $$;
create function pg_temp.label_denied(statement text,expected text default '42501') returns void language plpgsql as $$
begin begin execute statement; exception when others then if sqlstate=expected then return; else raise; end if; end;
raise exception 'TEST FAILED: operation unexpectedly succeeded'; end $$;
create function pg_temp.label_ops(ops jsonb) returns void language plpgsql as $$
begin
perform public.tecno_mutate((select revision from label_test_context),ops);
update label_test_context set revision=revision+1 where unit_id is not null;
end $$;

insert into auth.users(id,email,aud,role) values ('fe100000-0000-4000-8000-000000000003','inventarista-test@example.invalid','authenticated','authenticated');
insert into public.semed_people(user_id,email,full_name,active,account_status,must_change_password)
values ('fe100000-0000-4000-8000-000000000003','inventarista-test@example.invalid','Teste inventarista',true,'ACTIVE',false)
on conflict(user_id) do update set active=true,account_status='ACTIVE',must_change_password=false;
insert into public.semed_user_profiles(user_id,profile_id)
select 'fe100000-0000-4000-8000-000000000003',id from public.semed_profiles where code='TECNO_CONSULTA';
insert into public.semed_user_module_roles(user_id,module_id,role_code,scope)
select 'fe100000-0000-4000-8000-000000000003',id,'INVENTARISTA',jsonb_build_object('mode','UNIT','value',(select unit_id::text from label_test_context))
from public.semed_modules where code='tecnoinventario';
select set_config('request.jwt.claims','{"sub":"fe100000-0000-4000-8000-000000000002","role":"authenticated"}',true);
set local role authenticated;
select pg_temp.label_assert((public.tecno_inventory()->'permissions'->>'create')::boolean and not (public.tecno_inventory()->'permissions'->>'edit')::boolean,'operator creates but cannot edit');
select pg_temp.label_ops(jsonb_build_array(jsonb_build_object('kind','equipment','id','ee100000-0000-4000-8000-000000000001','data',jsonb_build_object('unitId',(select unit_id from label_test_context),'type','Impressora','status','Em uso','tag',''))));
select pg_temp.label_ops(jsonb_build_array(jsonb_build_object('kind','label','id','ed100000-0000-4000-8000-000000000001','unitId',(select unit_id from label_test_context),'year',2197)));
select pg_temp.label_ops('[{"kind":"bind_label","id":"ed100000-0000-4000-8000-000000000001","equipmentId":"ee100000-0000-4000-8000-000000000001"}]');
select pg_temp.label_assert(exists(select 1 from public.tecno_labels where id='ed100000-0000-4000-8000-000000000001' and equipment_id='ee100000-0000-4000-8000-000000000001'),'operator binds existing stock label');
select pg_temp.label_ops(jsonb_build_array(jsonb_build_object('kind','check','equipmentId','ee100000-0000-4000-8000-000000000001','unitId',(select unit_id from label_test_context),'status','Em uso','note','','extra',false)));
select pg_temp.label_denied('select pg_temp.label_ops(''[{"kind":"archive","id":"ee100000-0000-4000-8000-000000000001"}]'')');
select pg_temp.label_denied('select pg_temp.label_ops(''[{"kind":"delete_label","id":"ed100000-0000-4000-8000-000000000001"}]'')');
select pg_temp.label_denied(format('select pg_temp.label_ops(%L::jsonb)',jsonb_build_array(jsonb_build_object('kind','equipment','id','ee100000-0000-4000-8000-000000000001','data',jsonb_build_object('unitId',(select unit_id from label_test_context),'type','Tablet','status','Em uso')))));
select pg_temp.label_denied('select pg_temp.label_ops(''[{"kind":"catalog","data":{"maker":"X","family":"Y","model":"Z","active":true}}]'')');
select pg_temp.label_denied(format('select pg_temp.label_ops(%L::jsonb)',jsonb_build_array(jsonb_build_object('kind','equipment','id','ee100000-0000-4000-8000-000000000002','data',jsonb_build_object('unitId',(select id from public.avalia_educational_units where id<>(select unit_id from label_test_context) and active limit 1),'type','Tablet','status','Em uso')))));
reset role;
-- Forged individual flags must not elevate an Inventarista beyond its active profile.
insert into public.semed_user_module_overrides(user_id,module_id,can_view,can_create,can_edit,can_admin,scope,active)
select 'fe100000-0000-4000-8000-000000000003',id,true,true,true,true,jsonb_build_object('mode','UNIT','value',(select unit_id::text from label_test_context)),true from public.semed_modules where code='tecnoinventario';
select set_config('request.jwt.claims','{"sub":"fe100000-0000-4000-8000-000000000003","role":"authenticated"}',true);
set local role authenticated;
select pg_temp.label_assert((public.tecno_inventory()->'permissions'->>'view')::boolean and not (public.tecno_inventory()->'permissions'->>'create')::boolean and not (public.tecno_inventory()->'permissions'->>'admin')::boolean,'inventarista cannot gain write/admin through overrides');
select pg_temp.label_assert(jsonb_array_length(public.tecno_inventory()->'equipment')=1,'inventarista reads authorized report data');
select pg_temp.label_denied('select pg_temp.label_ops(''[{"kind":"check","equipmentId":"ee100000-0000-4000-8000-000000000001","unitId":"00000000-0000-0000-0000-000000000000","status":"Em uso","note":"","extra":false}]'')');
select pg_temp.label_denied(format('select pg_temp.label_ops(%L::jsonb)',jsonb_build_array(jsonb_build_object('kind','label','id','ed100000-0000-4000-8000-000000000002','unitId',(select unit_id from label_test_context),'year',2197))));
reset role;
select set_config('request.jwt.claims','{"sub":"fe100000-0000-4000-8000-000000000001","role":"authenticated"}',true);
set local role authenticated;
select pg_temp.label_assert((public.tecno_inventory()->'permissions'->>'admin')::boolean and (public.tecno_inventory()->'permissions'->>'edit')::boolean,'administrator retains full inventory management');
reset role;
select 'PASS: operator creates equipment, records presence, creates/binds labels, cannot edit/delete/admin or cross units; inventarista reads but cannot write even with elevated overrides; administrator retained' as result;
rollback;

