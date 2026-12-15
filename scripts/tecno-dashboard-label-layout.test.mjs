import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const html=readFileSync('modules/tecnoinventario/index.html','utf8');
test('dashboard counts printers from the same authorized equipment as every other card',()=>{
 const nodes=new Map();const $=s=>{if(!nodes.has(s))nodes.set(s,{});return nodes.get(s);};
 const equipment=[{type:'Impressora'},{type:'Desktop'},{type:'Impressora'},{type:'Tablet'}];
 const fn=html.split(/\r?\n/).find(l=>l.startsWith('function renderDashboard'));
 vm.runInNewContext(fn+';renderDashboard();',{state:{equipment},$,types:['Desktop','Notebook','Tablet','Impressora'],inventoryTable:()=>''});
 assert.equal($('#statTotal').textContent,4);assert.equal($('#statPrinter').textContent,2);assert.equal($('#statNotebook').textContent,0);
 assert.equal((html.match(/id="statPrinter"/g)||[]).length,1);
 assert.ok(html.includes('repeat(5,minmax(0,1fr))'));
});
test('stock labels preserve identifiers, selection, scope, escaping and sequential order',()=>{
 const nodes=new Map();const $=s=>{if(!nodes.has(s))nodes.set(s,{});return nodes.get(s);};
 const state={units:[{id:'u',name:'Escola <teste>',code:'035'}],labels:[{id:'b',unitCode:'035',year:'2026',sequence:2,number:'002'},{id:'a',unitCode:'035',year:'2026',sequence:1,number:'001'},{id:'other',unitCode:'999',year:'2026'},{id:'used',unitCode:'035',year:'2026',equipmentId:'x'}]};
 $('#labelUnitFilter').value='u';$('#labelYear').value='2026';
 const fn=html.split(/\r?\n/).find(l=>l.startsWith('function renderLabelStockList'));
 vm.runInNewContext(fn+';renderLabelStockList();',{state,$,selectedLabelStock:new Set(['a']),emptyBlock:()=>'',esc:s=>String(s).replaceAll('<','&lt;').replaceAll('>','&gt;')});
 const result=$('#labelStockList').innerHTML;
 assert.match(result,/label-stock-list/);assert.match(result,/data-label-stock="a" checked/);assert.doesNotMatch(result,/data-label-stock="(?:used|other)"|<teste>/);
 assert.ok(result.indexOf('001')<result.indexOf('002'));assert.match(result,/label-stock-status/);
 assert.match($('#labelStockCount').textContent,/2 etiquetas em stock · 1 selecionada/);
 assert.ok(html.includes('.label-eq-main{display:block'));assert.ok(html.includes('.label-stock-row:focus-within'));
});
