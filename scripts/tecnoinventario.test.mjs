import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
import {inventoryOperations,makePortalStore} from '../modules/tecnoinventario/portal-store.js';
import {previewCatalogCsv,updateCatalog} from '../modules/tecnoinventario/catalogo.mjs';

const unit={id:'11111111-1111-4111-8111-111111111111',name:'Unidade oficial',code:'123'};
const base=()=>({revision:1,units:[{...unit}],equipment:[],labels:[],checks:[],catalog:[],permissions:{view:true}});
test('inventory translator preserves shared school IDs and refuses local school creation, rename or removal',()=>{
 const b=base();
 for(const units of [[],[{...unit,name:'Outra grafia'}],[{...unit,id:'new'}]]) assert.throws(()=>inventoryOperations(b,{...b,units}),/Tabelas Compartilhadas/);
 assert.deepEqual(inventoryOperations(b,{...b,units:[{...unit,code:'456'}]}),[{kind:'unit_code',unitId:unit.id,code:'456'}]);
});
test('label proposals omit client sequence, number and actor; automatic tags are server assigned',()=>{
 const b=base(); const equipment={id:'eq1',unitId:unit.id,tag:'FORGED'};
 const ops=inventoryOperations(b,{...b,equipment:[equipment],labels:[{id:'label1',unitCode:'123',year:'2026',sequence:999,number:'FORGED',equipmentId:'eq1',created_by:'forged'}]});
 assert.equal(ops[0].data.tag,'');
 assert.deepEqual(ops[1],{kind:'label',id:'label1',unitId:unit.id,year:2026,equipmentId:'eq1',batchId:undefined});
});
test('existing labels cannot be reassigned and unconfigured units cannot emit',()=>{
 const b=base();b.labels=[{id:'label1',equipmentId:'old'}];
 assert.throws(()=>inventoryOperations(b,{...b,labels:[{id:'label1',equipmentId:'new'}]}),/reassociada/);
 const empty=base();empty.units[0].code='';
 assert.throws(()=>inventoryOperations(empty,{...empty,labels:[{id:'x',unitId:unit.id,year:'2026'}]}),/código DETIC/);
});
test('equipment deletion archives one row instead of replacing the server database',()=>{
 const b=base();b.equipment=[{id:'eq1',unitId:unit.id}];
 assert.deepEqual(inventoryOperations(b,{...b,equipment:[]}),[{kind:'archive',id:'eq1'}]);
});
test('store uses central authenticated RPC and refuses whole-server restore and stale revisions',async()=>{
 globalThis.location={origin:'https://portal.example'};
 const calls=[]; const client={rpc:async(name,args)=>{calls.push({name,args});return {data:base()};}};
 const request=makePortalStore(client);
 const data=await request('/api/inventory');assert.equal(data.publicUrl,'https://portal.example/modules/tecnoinventario/');
 await assert.rejects(request('/api/inventory','PUT',{...base(),restore:true}),/Restauração/);
 await assert.rejects(request('/api/inventory','PUT',{...base(),revision:0}),/Recarregue/);
 await request('/api/checks','POST',{revision:1,equipmentId:'eq1'});
 assert.equal(calls[1].name,'tecno_mutate');assert.equal(calls[1].args.p_operations[0].kind,'check');
 delete globalThis.location;
});
test('technical CSV parsing works in browser without Buffer and duplicate models are not added',()=>{
 const b=base(); const csv='Fabricante;Família;Modelo\nIntel;Core;Teste\nIntel;Core;Teste';
 const preview=previewCatalogCsv(b,csv);assert.equal(preview.counts.new,1);assert.equal(preview.counts.duplicateFile,1);
 assert.equal(updateCatalog(b,{action:'importCsv',previewRevision:1,csv}).catalog.length,1);
});
test('production module has no local/demo backend and QR routes to authenticated module',async()=>{
 const html=await readFile('modules/tecnoinventario/index.html','utf8');
 assert.match(html,/<div class="app" inert>/);assert.doesNotMatch(html,/preview-notice|preview-data|fetch\(path|\/preview-identity/);
 assert.match(html,/<base href="\/modules\/tecnoinventario\/">/,'relative assets must survive Vercel trailingSlash:false');
 assert.match(html,/new URL\('\/modules\/tecnoinventario\//);
 const script=html.match(/<script type="module">([\s\S]*?)<\/script>/)[1].replace(/^import .*?;\s*/m,'');
 new vm.Script(script);
 const bridge=await readFile('modules/tecnoinventario/portal-bridge.js','utf8');
 assert.match(bridge,/getAccessContext\(session,\{force:true\}\)/);assert.match(bridge,/canAccess\(context,'tecnoinventario'\)/);
 assert.match(bridge,/portal-runtime/);assert.doesNotMatch(bridge,/service_role|TECNO_PASSWORD/);
});
test('portal card is inside systems grid and production build includes module',async()=>{
 const html=await readFile('index.html','utf8');const grid=html.match(/<section class="systems-grid"[\s\S]*?<\/section>/)[0];
 assert.equal((grid.match(/class="system-card"/g)||[]).length,6);assert.match(grid,/data-system-code="tecnoinventario"/);
 const build=await readFile('scripts/build-portal.mjs','utf8');assert.match(build,/"modules", "tecnoinventario"/);
});
test('portal user manager and server accept identical inventory roles before account writes',async()=>{
 const ui=await readFile('portal-admin.js','utf8');
 const edge=await readFile('supabase/functions/manage-semed-user/index.ts','utf8');
 const extract=source=>source.match(/tecnoinventario: (\[[^\n]+\])/)[1];
 assert.equal(extract(ui),extract(edge));
 assert.match(edge,/auth\.getUser\(token\)/);assert.match(edge,/String\(user.email \|\| ""\)\.toLowerCase\(\) !== DETIC_EMAIL/);
 assert.ok(edge.indexOf('TecnoInventário: informe a unidade autorizada.')<edge.indexOf('admin.auth.admin.updateUserById'));
});
