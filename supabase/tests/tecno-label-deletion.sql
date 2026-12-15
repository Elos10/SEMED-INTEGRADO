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
set local role anon;
select pg_temp.label_denied('select public.tecno_mutate(0,''[{"kind":"delete_label","id":"ed100000-0000-4000-8000-000000000001"}]'')');
reset role;
select set_config('request.jwt.claims','{"sub":"fe100000-0000-4000-8000-000000000001","role":"authenticated"}',true);
set local role authenticated;
select pg_temp.label_ops((select jsonb_agg(jsonb_build_object('kind','label','id',
('ed100000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid,'unitId',unit_id,'year',2197))
from label_test_context cross join generate_series(1,3) n));
select pg_temp.label_ops('[{"kind":"delete_label","id":"ed100000-0000-4000-8000-000000000002"}]');
select pg_temp.label_assert(not exists(select 1 from public.tecno_labels where id='ed100000-0000-4000-8000-000000000002'),'stock removed');
reset role;
select pg_temp.label_assert(exists(select 1 from public.semed_audit where user_id='fe100000-0000-4000-8000-000000000001' and action='delete_label' and metadata->'deleted_label'->>'sequence'='2'),'full deleted label retained in audit');
select set_config('request.jwt.claims','{"sub":"fe100000-0000-4000-8000-000000000002","role":"authenticated"}',true);
set local role authenticated;
select pg_temp.label_denied('select pg_temp.label_ops(''[{"kind":"delete_label","id":"ed100000-0000-4000-8000-000000000001"}]'')');
select pg_temp.label_denied('delete from public.tecno_labels where id=''ed100000-0000-4000-8000-000000000001''');
select pg_temp.label_denied('select * from private.tecno_released_label_numbers');
reset role;
select set_config('request.jwt.claims','{"sub":"fe100000-0000-4000-8000-000000000001","role":"authenticated"}',true);
set local role authenticated;
select pg_temp.label_ops(jsonb_build_array(jsonb_build_object('kind','label','id','ed100000-0000-4000-8000-000000000004','unitId',(select unit_id from label_test_context),'year',2197)));
select pg_temp.label_assert((select sequence=2 from public.tecno_labels where id='ed100000-0000-4000-8000-000000000004'),'lowest released number reused');
select pg_temp.label_assert((select sequence=3 from public.tecno_labels where id='ed100000-0000-4000-8000-000000000003'),'remaining labels not renumbered');
select pg_temp.label_ops('[{"kind":"delete_label","id":"ed100000-0000-4000-8000-000000000003"}]');
select pg_temp.label_ops(jsonb_build_array(jsonb_build_object('kind','label','id','ed100000-0000-4000-8000-000000000005','unitId',(select unit_id from label_test_context),'year',2197)));
select pg_temp.label_assert((select sequence=3 from public.tecno_labels where id='ed100000-0000-4000-8000-000000000005'),'deleted tail reused');
select pg_temp.label_ops(jsonb_build_array(jsonb_build_object('kind','equipment','id','ee100000-0000-4000-8000-000000000001','data',jsonb_build_object('unitId',(select unit_id from label_test_context),'type','Impressora','status','Em uso','tag',''))));
select pg_temp.label_ops('[{"kind":"bind_label","id":"ed100000-0000-4000-8000-000000000001","equipmentId":"ee100000-0000-4000-8000-000000000001"}]');
select pg_temp.label_denied('select pg_temp.label_ops(''[{"kind":"delete_label","id":"ed100000-0000-4000-8000-000000000001"}]'')','22023');
select pg_temp.label_denied('select public.tecno_mutate(-1,''[{"kind":"delete_label","id":"ed100000-0000-4000-8000-000000000004"}]'')','40001');
select pg_temp.label_ops(jsonb_build_array(jsonb_build_object('kind','label','id','ed100000-0000-4000-8000-000000000006','unitId',(select unit_id from label_test_context),'year',2198)));
select pg_temp.label_assert((select sequence=1 from public.tecno_labels where id='ed100000-0000-4000-8000-000000000006'),'year isolated');
reset role;
select 'PASS: admin deletion, audit, released hole and tail reuse, no renumbering, anonymous/operator/direct-write denial, linked label protection, stale revision, year isolation' as result;
rollback;
