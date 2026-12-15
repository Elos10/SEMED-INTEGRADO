import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const priority=readFileSync('supabase/migrations/20261215161326_secure_corporate_accounts_and_monitor_permissions.sql','utf8');
const scope=readFileSync('supabase/migrations/20261215161339_restrict_assessment_data_api_to_authorized_units.sql','utf8');
test('corporate browser writes are revoked and password confirmation cannot clear flags',()=>{
 assert.match(priority,/revoke insert,update,delete,truncate,references,trigger on public.semed_people/);
 const confirm=priority.split('create or replace function public.confirm_my_password_change()')[1].split('revoke all')[0];
 assert.doesNotMatch(confirm,/update public.semed_people/);assert.match(confirm,/security invoker/);
 assert.match(priority,/after update of encrypted_password on auth.users/);
});
test('monitoring requires a current per-operation grant and parent-scoped finance',()=>{
 assert.match(priority,/public.get_my_access_context\(\)/);
 assert.match(priority,/private.monitor_record_allowed\(data,created_by,'create'\)/);
 assert.match(priority,/case when active then 'edit' else 'delete' end/);
 assert.match(priority,/p_data:=parent/);
 assert.equal((priority.match(/as restrictive/g)||[]).length,13);
 const adapter=readFileSync('modules/monitor/supabase-adapter.js','utf8');
 assert.ok(adapter.includes('for(const task of tasks)await task()'));
});
test('unit restrictions apply to the Data API without replacing backend tenant policies',()=>{
 assert.ok((scope.match(/as restrictive/g)||[]).length>=30);
 assert.doesNotMatch(scope,/drop policy|disable row level security|to gestao_avaliacoes_api/);
 assert.match(scope,/p_action='view' and a.class_id is null and u.code='REDE'/);
 assert.match(scope,/private.avalia_sheet_row_scope\(assessment_id,student_id,'view'\)/);
});
