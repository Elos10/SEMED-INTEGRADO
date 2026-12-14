import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
const html=await readFile('modules/tecnoinventario/index.html','utf8');
const renderer=html.match(/function renderUnits\(\)\{[\s\S]*?\n\}/)[0];
const esc=value=>String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
test('units table has three columns and counts equipment by unit without changing shared state',()=>{
 const root={innerHTML:''};const units=[{id:'b',name:'Unidade Z',code:''},{id:'a',name:'Unidade A',code:'035'}];
 vm.runInNewContext(renderer+';renderUnits();',{state:{units,equipment:[{unitId:'a'},{unitId:'a'},{unitId:'outside'}]},$:()=>root,esc});
 assert.equal((root.innerHTML.match(/scope="col"/g)||[]).length,3);
 assert.match(root.innerHTML,/>Unidade<.*>Código<.*>Equipamentos</);
 assert.match(root.innerHTML,/Unidade A<\/td><td class="unit-code">035<\/td><td class="unit-count">2</);
 assert.match(root.innerHTML,/Unidade Z<\/td><td class="unit-code">Não cadastrado<\/td><td class="unit-count">0</);
 assert.equal(units[0].id,'b');assert.doesNotMatch(root.innerHTML,/unit-card/);
});
test('units table escapes labels and preserves headers in empty state',()=>{
 const root={innerHTML:''};const context={state:{units:[{id:'a',name:'<img src=x>',code:'001'}],equipment:[]},$:()=>root,esc};
 vm.runInNewContext(renderer+';renderUnits();',context);assert.doesNotMatch(root.innerHTML,/<img/);assert.match(root.innerHTML,/&lt;img src=x&gt;/);
 context.state.units=[];vm.runInNewContext('renderUnits();',context);assert.match(root.innerHTML,/colspan="3"/);assert.match(root.innerHTML,/<thead>/);
});
