import {PGlite} from '@electric-sql/pglite';
import {readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
const pg=new PGlite();
await pg.exec(`
create role anon;create role authenticated;create role gestao_avaliacoes_api;
create schema auth;create schema private;grant usage on schema auth,private,public to authenticated;
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
create table public.semed_people(user_id uuid,active boolean default true,account_status text default 'ACTIVE',must_change_password boolean default false);
create table private.test_grants(user_id uuid,module jsonb);
create function public.get_my_access_context() returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('user',jsonb_build_object('id',p.user_id,'active',p.active,'must_change_password',p.must_change_password),'modules',jsonb_build_array(g.module))
 from public.semed_people p join private.test_grants g on p.user_id=g.user_id where p.user_id=auth.uid() and p.active and p.account_status='ACTIVE'
$$;
create table public.avalia_educational_units(id uuid primary key,organization_id uuid,name text,code text);
create table public.avalia_profiles(id uuid primary key,organization_id uuid,active boolean);
create table public.avalia_unit_memberships(profile_id uuid,unit_id uuid);
create table public.avalia_school_classes(id uuid primary key,unit_id uuid);
create table public.avalia_students(id uuid primary key,class_id uuid);
create table public.avalia_assessments(id uuid primary key,unit_id uuid,class_id uuid);
create table public.avalia_official_answers(id uuid primary key,assessment_id uuid);
create table public.avalia_answer_sheets(id uuid primary key,assessment_id uuid,student_id uuid);
create table public.avalia_reading_processings(id uuid primary key,sheet_id uuid,uploaded_by uuid);
create table public.avalia_student_answers(id uuid primary key,processing_id uuid);
create table public.avalia_results(id uuid primary key,sheet_id uuid);
insert into public.semed_people(user_id) values ('10000000-0000-4000-8000-000000000001'),('10000000-0000-4000-8000-000000000002');
insert into public.avalia_profiles select user_id,'20000000-0000-4000-8000-000000000001',true from public.semed_people;
insert into private.test_grants select user_id,jsonb_build_object('code','avaliacoes','permissions',jsonb_build_object('view',true,'create',true,'edit',true,'delete',true),'scope',jsonb_build_object('mode','UNIT','value','30000000-0000-4000-8000-000000000001')) from public.semed_people;
insert into public.avalia_educational_units values
 ('30000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001','Escola A','035'),
 ('30000000-0000-4000-8000-000000000002','20000000-0000-4000-8000-000000000001','Escola B','060'),
 ('30000000-0000-4000-8000-000000000003','20000000-0000-4000-8000-000000000001','Rede','REDE');
insert into public.avalia_school_classes select ('40000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid,('30000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid from generate_series(1,2)n;
insert into public.avalia_students select ('50000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid,('40000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid from generate_series(1,2)n;
insert into public.avalia_assessments select ('60000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid,('30000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid,case when n<3 then ('40000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid end from generate_series(1,3)n;
insert into public.avalia_answer_sheets select ('70000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid,('60000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid,('50000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid from generate_series(1,2)n;
insert into public.avalia_answer_sheets select ('70000000-0000-4000-8000-'||lpad((n+2)::text,12,'0'))::uuid,'60000000-0000-4000-8000-000000000003',('50000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid from generate_series(1,2)n;
insert into public.avalia_results select ('80000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid,('70000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid from generate_series(1,4)n;
grant select,insert,update,delete on all tables in schema public to authenticated,gestao_avaliacoes_api;
`);
const tables=['avalia_profiles','avalia_unit_memberships','avalia_school_classes','avalia_students','avalia_assessments','avalia_official_answers','avalia_answer_sheets','avalia_reading_processings','avalia_student_answers','avalia_results'];
for(const t of tables)await pg.exec(`alter table public.${t} enable row level security;create policy fixture_organization_access on public.${t} for all to authenticated,gestao_avaliacoes_api using(true) with check(true);`);
await pg.exec(await readFile('../../supabase/migrations/20261215161339_restrict_assessment_data_api_to_authorized_units.sql','utf8'));
await pg.exec("select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000001',false);set role authenticated;");
let checks=0;
async function count(t,n){assert.equal((await pg.query('select count(*)::int n from public.'+t)).rows[0].n,n);checks++;}
async function denied(sql){await assert.rejects(pg.exec(sql),e=>e.code==='42501');checks++;}
await count('avalia_students',1);await count('avalia_school_classes',1);await count('avalia_assessments',2);await count('avalia_answer_sheets',2);await count('avalia_results',2);
assert.equal((await pg.query("select * from public.avalia_students where id='50000000-0000-4000-8000-000000000002'")).rows.length,0);checks++;
assert.equal((await pg.query("update public.avalia_students set class_id='40000000-0000-4000-8000-000000000001' where id='50000000-0000-4000-8000-000000000002' returning id")).rows.length,0);checks++;
await denied("update public.avalia_students set class_id='40000000-0000-4000-8000-000000000002' where id='50000000-0000-4000-8000-000000000001'");
await denied("insert into public.avalia_students values('50000000-0000-4000-8000-000000000099','40000000-0000-4000-8000-000000000002')");
await denied("insert into public.avalia_official_answers values('90000000-0000-4000-8000-000000000001','60000000-0000-4000-8000-000000000003')");
await pg.exec("reset role;update private.test_grants set module=jsonb_set(module,'{scope,mode}','\"READ_ONLY\"') where user_id=auth.uid();set role authenticated;");
await count('avalia_students',1);
await denied("insert into public.avalia_students values('50000000-0000-4000-8000-000000000099','40000000-0000-4000-8000-000000000001')");
await pg.exec("reset role;update public.semed_people set active=false where user_id=auth.uid();set role authenticated;");await count('avalia_students',0);
await pg.exec("reset role;set role gestao_avaliacoes_api;");await count('avalia_students',2);
await pg.close();console.log('PASS: '+checks+' local PostgreSQL unit-isolation checks; no production connection.');
