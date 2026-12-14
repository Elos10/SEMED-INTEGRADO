import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {validSharedUnitCode,sharedUnitCodePolicy,sharedCodeLabel} from '../portal-catalog-admin.js';
test('shared unit code preserves leading zeroes and rejects missing, 000, punctuation and wrong lengths',()=>{
 for(const c of ['001','025','138','999'])assert.equal(validSharedUnitCode(c),true,c);
 for(const c of ['',null,undefined,'000','1','01','1000','1.0','ABC',' 001','001 '])assert.equal(validSharedUnitCode(c),false,String(c));
});
test('administrator explicitly assigns pending code while preserving the old reference',()=>{
 const state=sharedUnitCodePolicy({code:'CEMEI_ANTIGO'},'EDUCATIONAL_UNIT',true);
 assert.equal(state.value,'');assert.equal(state.legacy,'CEMEI_ANTIGO');assert.equal(state.required,true);assert.equal(state.readOnly,false);
 assert.equal(sharedCodeLabel({code:'CEMEI_ANTIGO',catalog:'EDUCATIONAL_UNIT'}),'Código de 3 dígitos pendente');
 assert.equal(sharedCodeLabel({code:'001',catalog:'EDUCATIONAL_UNIT'}),'001');
});
test('assigned or non-administrator unit code is readonly; other catalogs keep their own code format',()=>{
 assert.equal(sharedUnitCodePolicy({code:'001'},'EDUCATIONAL_UNIT',true).readOnly,true);
 assert.equal(sharedUnitCodePolicy({code:'ANTIGO'},'EDUCATIONAL_UNIT',false).readOnly,true);
 assert.deepEqual(sharedUnitCodePolicy({code:'DIRETORIA_ENSINO'},'DIRECTORATE',false),{unit:false,assigned:false,value:'DIRETORIA_ENSINO',readOnly:false,required:false,legacy:''});
});
test('unit save uses one atomic RPC and never generates a code from the school name',async()=>{
 const source=await readFile('portal-catalog-admin.js','utf8');
 assert.match(source,/rpc\("save_semed_shared_unit"/);assert.doesNotMatch(source,/from\("avalia_educational_units"\)\.(update|insert)/);
 assert.match(source,/field\.setAttribute\("inputmode","numeric"\)/);
 assert.match(source,/TecnoInventário/);
 const bridge=await readFile('modules/tecnoinventario/portal-bridge.js','utf8');
 assert.match(bridge,/#unitModal'\)\.forEach\(el=>el.hidden=true\)/);
});
test('API counter updates explicitly target the singleton primary key and never disable safeupdate',async()=>{
 const migration=await readFile('supabase/migrations/20261214151833_scope_unit_code_and_inventory_revision_updates.sql','utf8');
 const writes=migration.match(/update private\.tecno_revision\s+set[^;]+;/gi)||[];
 assert.equal(writes.length,2);
 for(const sql of writes)assert.match(sql,/where\s+id\s*=\s*true\s*;/i);
 assert.doesNotMatch(migration,/safeupdate\.enabled\s*=|session_preload_libraries\s*=/i);
 assert.match(migration,/Somente|O código da unidade é compartilhado/);
});
