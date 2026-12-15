import {PGlite} from '@electric-sql/pglite';
import {readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
const pg=new PGlite();
await pg.exec(`
create role anon;create role authenticated;
create schema auth;create schema private;
grant usage on schema auth,private,public to authenticated;
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
create table auth.users(id uuid primary key,encrypted_password text);
create table public.semed_people(user_id uuid primary key,email text,active boolean,account_status text,access_starts_at date,access_ends_at date,must_change_password boolean,password_changed_at timestamptz,updated_at timestamptz);
alter table public.semed_people enable row level security;
create policy semed_people_read_self on public.semed_people for select to authenticated using(user_id=auth.uid());
create policy semed_people_update_password_flag_self on public.semed_people for update to authenticated using(user_id=auth.uid()) with check(user_id=auth.uid());
grant all on public.semed_people to authenticated;
grant update(must_change_password,password_changed_at) on public.semed_people to authenticated;
create table public.monitor_profiles(user_id uuid primary key,role text,active boolean);
create table public.monitor_records(collection text,id text,data jsonb,active boolean default true,created_by uuid,updated_by uuid,created_at timestamptz default now(),updated_at timestamptz,primary key(collection,id));
alter table public.monitor_records enable row level security;
grant select,insert,update,delete on public.monitor_records to authenticated;
create table private.test_grants(user_id uuid primary key,module jsonb);
create function public.get_my_access_context() returns jsonb language sql stable security definer set search_path='' as $$
select jsonb_build_object('user',jsonb_build_object('id',p.user_id,'active',p.active,'must_change_password',p.must_change_password),'modules',jsonb_build_array(g.module))
from public.semed_people p join private.test_grants g on p.user_id=g.user_id where p.user_id=auth.uid() and p.active and p.account_status='ACTIVE'
and (p.access_ends_at is null or p.access_ends_at>=current_date)
$$;
insert into auth.users values ('10000000-0000-4000-8000-000000000001','old'),('10000000-0000-4000-8000-000000000002','old');
insert into public.semed_people(user_id,email,active,account_status,must_change_password) select id,'test@example.invalid',true,'ACTIVE',false from auth.users;
insert into public.monitor_profiles select id,'servidor',true from auth.users;
insert into private.test_grants values
('10000000-0000-4000-8000-000000000001','{"code":"monitor","permissions":{"view":true,"create":true,"edit":true},"scope":{"mode":"AREA","value":"A"}}'),
('10000000-0000-4000-8000-000000000002','{"code":"monitor","permissions":{"view":true},"scope":{"mode":"AREA","value":"A"}}');
insert into public.monitor_records(collection,id,data,created_by) values
('objects','a','{"area":"A"}','10000000-0000-4000-8000-000000000001'),
('objects','b','{"area":"B"}','10000000-0000-4000-8000-000000000001');
`);
for(const table of ['monitor_financial_sources','monitor_financial_annual_budgets','monitor_financial_processes','monitor_financial_entries']){
 await pg.exec(`create table public.${table}(object_collection text,object_record_id text,active boolean);alter table public.${table} enable row level security;grant select,insert,update on public.${table} to authenticated;create policy fixture_financial_read on public.${table} for select to authenticated using(true);insert into public.${table} values('objects','a',true),('objects','b',true);`);
}
await pg.exec("create table public.monitor_financial_audit(object_record_id text,old_data jsonb,new_data jsonb);alter table public.monitor_financial_audit enable row level security;grant select on public.monitor_financial_audit to authenticated;create policy fixture_financial_read on public.monitor_financial_audit for select to authenticated using(true);");
await pg.exec(await readFile('../../supabase/migrations/20261215161326_secure_corporate_accounts_and_monitor_permissions.sql','utf8'));
await pg.exec(await readFile('../../supabase/migrations/20261215161756_enforce_monitor_parent_ownership_for_scoped_creation.sql','utf8'));
let checks=0;
async function actor(n){await pg.exec("reset role;select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-"+String(n).padStart(12,'0')+"',false);set role authenticated;");}
async function denied(sql){await assert.rejects(pg.exec(sql),e=>e.code==='42501');checks++;}
await actor(1);
for(const col of ["active=false","account_status='SUSPENDED'","access_ends_at=null","email='forged@example.invalid'","must_change_password=false"])
 await denied("update public.semed_people set "+col+" where user_id=auth.uid()");
await pg.exec("reset role;update public.semed_people set must_change_password=true,password_changed_at=null where user_id='10000000-0000-4000-8000-000000000001';");
await actor(1);await denied("select public.confirm_my_password_change()");
await pg.exec("reset role;update auth.users set encrypted_password='new' where id='10000000-0000-4000-8000-000000000001';");
await actor(1);await pg.exec("select public.confirm_my_password_change()");checks++;
assert.equal((await pg.query("select count(*)::int n from public.monitor_records")).rows[0].n,1);checks++;
assert.equal((await pg.query("select count(*)::int n from public.monitor_financial_entries")).rows[0].n,1);checks++;
await pg.exec("insert into public.monitor_records(collection,id,data,created_by,updated_by) values('objects','own','{\"area\":\"A\"}',auth.uid(),auth.uid())");checks++;
await denied("insert into public.monitor_records(collection,id,data,created_by,updated_by) values('objects','outside','{\"area\":\"B\"}',auth.uid(),auth.uid())");
await pg.exec("update public.monitor_records set data='{\"area\":\"A\",\"title\":\"valid\"}',updated_by=auth.uid() where id='own'");checks++;
await denied("update public.monitor_records set data='{\"area\":\"B\"}',updated_by=auth.uid() where id='own'");
await denied("update public.monitor_records set active=false,updated_by=auth.uid() where id='own'");
await denied("update public.monitor_records set id='forged',updated_by=auth.uid() where id='own'");
await actor(2);
await denied("insert into public.monitor_records(collection,id,data,created_by,updated_by) values('objects','readwrite','{\"area\":\"A\"}',auth.uid(),auth.uid())");
assert.equal((await pg.query("update public.monitor_records set data='{}',updated_by=auth.uid() where id='own' returning id")).rows.length,0);checks++;
await pg.exec("reset role;insert into public.monitor_records(collection,id,data,created_by) values('objects','foreign-parent','{}','10000000-0000-4000-8000-000000000002');update private.test_grants set module=jsonb_set(module,'{scope}','{\"mode\":\"OWN\"}') where user_id='10000000-0000-4000-8000-000000000001';");
await actor(1);
await denied("insert into public.monitor_records(collection,id,data,created_by,updated_by) values('events','injected','{\"objectId\":\"foreign-parent\"}',auth.uid(),auth.uid())");
await pg.exec("reset role;update private.test_grants set module=jsonb_set(module,'{scope}','{\"mode\":\"ASSIGNED\"}') where user_id='10000000-0000-4000-8000-000000000001';");await actor(1);
await denied("insert into public.monitor_records(collection,id,data,created_by,updated_by) values('events','injected','{\"objectId\":\"foreign-parent\",\"assignedTo\":\"10000000-0000-4000-8000-000000000001\"}',auth.uid(),auth.uid())");
await pg.exec("reset role;update public.semed_people set access_ends_at=current_date-1 where user_id='10000000-0000-4000-8000-000000000001';");
await actor(1);assert.equal((await pg.query("select count(*)::int n from public.monitor_records")).rows[0].n,0);checks++;
await denied("update public.semed_people set access_ends_at=null where user_id=auth.uid()");
await pg.close();
console.log('PASS: '+checks+' local PostgreSQL security checks; no production connection.');
