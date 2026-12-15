import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {inventoryViewAllowed} from '../modules/tecnoinventario/access-policy.mjs';
test('three tiers expose only the requested screens and deny unknown routes',()=>{
 const views=['dashboard','equipment','units','report','labels','check','catalog'];
 const allowed=p=>views.filter(v=>inventoryViewAllowed(p,v));
 assert.deepEqual(allowed({view:true,admin:true}),views);
 assert.deepEqual(allowed({view:true,create:true}),['dashboard','equipment','report','labels','check']);
 assert.deepEqual(allowed({view:true,export:true}),['dashboard','report']);
 assert.deepEqual(allowed({}),[]);assert.equal(inventoryViewAllowed({view:true,admin:true},'unknown'),false);
});
test('user manager offers three kits and server rejects tier/profile mismatch before Auth writes',()=>{
 const ui=readFileSync('portal-admin.js','utf8'),edge=readFileSync('supabase/functions/manage-semed-user/index.ts','utf8');
 for(const code of ['TECNO_ADMIN','TECNO_UNIDADE','TECNO_CONSULTA'])assert.match(ui,new RegExp('code: "'+code+'"'));
 const fn=edge.match(/function validateTecnoTier\([\s\S]*?\n\}/)[0].replace('profiles: string[], roles: Record<string, any>, overrides: Record<string, any>','profiles, roles, overrides');
 const ctx={};vm.runInNewContext(fn,ctx);
 vm.runInNewContext('validateTecnoTier(["TECNO_UNIDADE"],{tecnoinventario:{roleCode:"OPERADOR"}},{tecnoinventario:{can_view:true,can_create:true,can_export:true}})',ctx);
 assert.throws(()=>vm.runInNewContext('validateTecnoTier(["TECNO_CONSULTA"],{tecnoinventario:{roleCode:"ADMINISTRADOR"}},{})',ctx),/corresponder/);
 assert.throws(()=>vm.runInNewContext('validateTecnoTier(["TECNO_CONSULTA"],{},{tecnoinventario:{can_create:true}})',ctx),/incompatível/);
 assert.throws(()=>vm.runInNewContext('validateTecnoTier(["TECNO_UNIDADE"],{},{tecnoinventario:{can_edit:true}})',ctx),/incompatível/);
 assert.ok(edge.indexOf('validateTecnoTier(requestedProfiles')<edge.indexOf('admin.auth.admin.updateUserById'));
});
test('screen navigation has a guard and operator/inventarista cannot raise advanced checkbox grants',()=>{
 const html=readFileSync('modules/tecnoinventario/index.html','utf8'),bridge=readFileSync('modules/tecnoinventario/portal-bridge.js','utf8'),ui=readFileSync('portal-admin.js','utf8');
 assert.ok(html.includes('if(!inventoryViewAllowed(state.permissions,name))return;'));
 assert.ok(bridge.includes('inventoryViewAllowed(permissions,el.dataset.view)'));
 assert.ok(ui.includes('input.disabled=!maximum.includes(key)'));
 assert.ok(ui.includes('if (event.target.name === "role:tecnoinventario") syncTecnoTier(true)'));
});
