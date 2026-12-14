import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
const html=await readFile('modules/tecnoinventario/index.html','utf8');
const renderer=html.match(/function renderUnits\(\)\{[\s\S]*?\n\}/)[0];
const toggler=html.match(/function toggleUnitEquipment\(unitId\)\{[\s\S]*?\n\}/)[0];
const esc=value=>String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
test('units table has three columns and counts equipment by unit without changing shared state',()=>{
 const root={innerHTML:''};const units=[{id:'b',name:'Unidade Z',code:''},{id:'a',name:'Unidade A',code:'035'}];
 vm.runInNewContext(renderer+';renderUnits();',{expandedUnits:new Set(),state:{units,equipment:[{unitId:'a'},{unitId:'a'},{unitId:'outside'}]},$:()=>root,esc});
 assert.equal((root.innerHTML.match(/scope="col"/g)||[]).length,3);
 assert.match(root.innerHTML,/>Unidade<.*>Código<.*>Equipamentos</);
 assert.match(root.innerHTML,/Unidade A<\/span><\/button><\/td><td class="unit-code">035<\/td><td class="unit-count">2</);
 assert.match(root.innerHTML,/Unidade Z<\/span><\/button><\/td><td class="unit-code">Não cadastrado<\/td><td class="unit-count">0</);
 assert.equal(units[0].id,'b');assert.doesNotMatch(root.innerHTML,/unit-card/);
});
test('units table escapes labels and preserves headers in empty state',()=>{
 const root={innerHTML:''};const context={expandedUnits:new Set(),state:{units:[{id:'a',name:'<img src=x>',code:'001'}],equipment:[]},$:()=>root,esc};
 vm.runInNewContext(renderer+';renderUnits();',context);assert.doesNotMatch(root.innerHTML,/<img/);assert.match(root.innerHTML,/&lt;img src=x&gt;/);
 context.state.units=[];vm.runInNewContext('renderUnits();',context);assert.match(root.innerHTML,/colspan="3"/);assert.match(root.innerHTML,/<thead>/);
});
test('clicking the unit name expands only its equipment and the next click collapses it',()=>{
 let click;let focused=false;
 const root={innerHTML:'',addEventListener:(event,listener)=>{assert.equal(event,'click');click=listener;},querySelectorAll:()=>[{dataset:{unitToggle:'a'},focus:()=>{focused=true;}}]};
 const context={expandedUnits:new Set(),state:{units:[{id:'a',name:'Escola A',code:'001'},{id:'b',name:'Escola B',code:'002'}],equipment:[{id:'pc-a',unitId:'a',tag:'PC-A'},{id:'pc-b',unitId:'b',tag:'PC-B'},{id:'outside',unitId:'outside',tag:'OUTSIDE'}]},$:()=>root,esc,inventoryTable:(items,actions)=>{assert.equal(actions,false);return items.map(item=>esc(item.tag)).join(' ');}};
 const listener=html.match(/\$\('#unitsGrid'\)\.addEventListener\('click',event=>\{[\s\S]*?\n\}\);/)[0];
 vm.runInNewContext(renderer+'\n'+toggler+'\n'+listener+'\nrenderUnits();',context);
 assert.doesNotMatch(root.innerHTML,/PC-A|PC-B|OUTSIDE/);
 const event={target:{closest:()=>({dataset:{unitToggle:'a'}})}};
 click(event);assert.match(root.innerHTML,/PC-A/);assert.doesNotMatch(root.innerHTML,/PC-B|OUTSIDE/);assert.equal(focused,true);
 assert.match(root.innerHTML,/data-unit-toggle="a" aria-expanded="true" aria-controls="unit-equipment-a"/);
 click(event);assert.doesNotMatch(root.innerHTML,/PC-A/);assert.match(root.innerHTML,/data-unit-toggle="a" aria-expanded="false"/);
});
test('empty expanded unit shows a message and removed units cannot remain expanded',()=>{
 const root={innerHTML:''};const context={expandedUnits:new Set(),state:{units:[{id:'a',name:'Escola A',code:'001'}],equipment:[]},$:()=>root,esc};
 vm.runInNewContext(renderer+'\n'+toggler+'\ntoggleUnitEquipment("a");',context);
 assert.match(root.innerHTML,/Nenhum equipamento cadastrado nesta unidade/);
 vm.runInNewContext('toggleUnitEquipment("outside");',context);assert.equal(context.expandedUnits.has('outside'),false);
 context.state.units=[];vm.runInNewContext('renderUnits();',context);assert.equal(context.expandedUnits.size,0);
});
test('expanded equipment actions are rendered only for administrators, even when other users have edit/delete permissions',()=>{
 const table=html.match(/^function inventoryTable\([^\n]+/m)[0];
 const items=[{id:'pc-a',unitId:'a',type:'Desktop',status:'Em uso'}];
 for(const admin of [false,true]){
  const state={permissions:{admin,edit:true,delete:true}};
  const context={state,esc,equipmentCell:()=>'<b>PC A</b>',unitName:()=> 'Escola A',statusTag:()=> 'Em uso'};
  const markup=vm.runInNewContext(table+';inventoryTable('+JSON.stringify(items)+',true,false,true);',context);
  if(admin){assert.match(markup,/data-admin-only="true"[^>]*data-edit="pc-a"/);assert.match(markup,/>Editar<\/button>/);assert.match(markup,/>Excluir<\/button>/);}
  else{assert.doesNotMatch(markup,/data-edit|data-delete|<th>Ações<\/th>/);}
 }
 assert.match(renderer,/inventoryTable\(items,state.permissions\?\.admin===true,false,true\)/);
});
test('administrator-only controls are checked again by permission refresh and click handlers',async()=>{
 const bridge=await readFile('modules/tecnoinventario/portal-bridge.js','utf8');
 assert.match(bridge,/if\(permissions\?\.admin!==true\)document.querySelectorAll\('\[data-admin-only\]'\)/);
 assert.match(html,/edit.hasAttribute\('data-admin-only'\)&&state.permissions\?\.admin!==true/);
 assert.match(html,/del.hasAttribute\('data-admin-only'\)&&state.permissions\?\.admin!==true/);
});
