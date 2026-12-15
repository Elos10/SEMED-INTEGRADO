import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {inventoryOperations} from '../modules/tecnoinventario/portal-store.js';
const html=readFileSync('modules/tecnoinventario/index.html','utf8');
test('only admin can translate removal of an unbound label and only its ID reaches the server',()=>{
 const base={units:[],equipment:[],labels:[{id:'stock',equipmentId:null}],permissions:{admin:true}};
 assert.deepEqual(inventoryOperations(base,{...base,labels:[]}),[{kind:'delete_label',id:'stock'}]);
 assert.throws(()=>inventoryOperations({...base,permissions:{delete:true}},{...base,labels:[]}),/administrador/);
 assert.throws(()=>inventoryOperations({...base,labels:[{id:'bound',equipmentId:'eq'}]},{...base,labels:[]}),/vinculada/);
});
test('stock cards show delete only for admin, without nesting a button in a label',()=>{
 const nodes=new Map();const $=s=>{if(!nodes.has(s))nodes.set(s,{});return nodes.get(s);};
 $('#labelUnitFilter').value='u';$('#labelYear').value='2026';
 const state={units:[{id:'u',code:'035',name:'Escola'}],labels:[{id:'a',unitCode:'035',year:'2026',number:'001',sequence:1}],permissions:{admin:true}};
 const fn=html.split(/\r?\n/).find(l=>l.startsWith('function renderLabelStockList'));
 const ctx={state,$,selectedLabelStock:new Set(),emptyBlock:()=>'',esc:String};
 vm.runInNewContext(fn+';renderLabelStockList();',ctx);
 assert.match($('#labelStockList').innerHTML,/data-delete-label="a"/);
 for(const label of $('#labelStockList').innerHTML.match(/<label\b[^>]*>[\s\S]*?<\/label>/g)||[])assert.doesNotMatch(label,/<button/);
 state.permissions={delete:true};vm.runInNewContext('renderLabelStockList();',ctx);
 assert.doesNotMatch($('#labelStockList').innerHTML,/data-delete-label/);
});
test('UI deletion requires admin, confirms disposal of printed copies and retains state on cancellation',async()=>{
 const fn=html.match(/async function deleteStockLabel\(id\)\{[\s\S]*?\n\}/)[0];
 const state={permissions:{admin:true},labels:[{id:'a',number:'001'}]};
 let saved=0,rendered=0,confirmed=0;
 const ctx={state,saving:false,selectedLabelStock:new Set(['a']),save:async()=>{saved++;return true;},renderAll:()=>rendered++,notify:()=>{},confirm:()=>{confirmed++;return false;}};
 vm.runInNewContext(fn,ctx);await vm.runInNewContext('deleteStockLabel("a")',ctx);
 assert.equal(state.labels.length,1);assert.equal(saved,0);
 state.permissions.admin=false;await vm.runInNewContext('deleteStockLabel("a")',ctx);assert.equal(confirmed,1);
 state.permissions.admin=true;ctx.confirm=()=>true;await vm.runInNewContext('deleteStockLabel("a")',ctx);
 assert.equal(saved,1);assert.equal(rendered,1);assert.equal(ctx.selectedLabelStock.size,0);
 assert.match(fn,/Descarte qualquer cópia impressa/);
});
