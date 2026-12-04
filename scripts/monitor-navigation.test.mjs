import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const source=readFileSync(new URL('../modules/monitor/app.js',import.meta.url),'utf8');
const headLine=source.split('\n').find(line=>line.startsWith('function head('));
const context=vm.createContext({});vm.runInContext(headLine,context);
test('page headings omit duplicate back buttons and preserve business actions',()=>{
 for(const label of ['← Voltar','← Voltar aos objetos']){
  const result=context.head('Detalhes','Objeto','Histórico',`<button class="btn secondary" onclick="go('objects')">${label}</button><button onclick="edit()">Editar objeto</button><button>Excluir</button><button>+ Nova Etapa</button>`);
  assert.doesNotMatch(result,/Voltar/);assert.match(result,/Editar objeto/);assert.match(result,/Excluir/);assert.match(result,/Nova Etapa/);
 }
});
test('only page heading actions change, not form wizard navigation',()=>{
 assert.match(readFileSync(new URL('../modules/monitor/import-workflow.js',import.meta.url),'utf8'),/Voltar à validação/);
 const guard=readFileSync(new URL('../module-auth-guard.js',import.meta.url),'utf8');
 assert.match(guard,/module-menu-back/);assert.match(guard,/Voltar ao Portal/);
});
test('theme control removed and bell no longer depends on button position',()=>{
 assert.doesNotMatch(source,/toggleTheme|semed-theme/);
 assert.match(source,/data-monitor-notifications/);
 const enhancements=readFileSync(new URL('../modules/monitor/workflow-enhancements.js',import.meta.url),'utf8');
 assert.equal((enhancements.match(/querySelector\('\[data-monitor-notifications\]'\)/g)||[]).length,2);
 assert.doesNotMatch(enhancements,/querySelectorAll\('\.top-actions \.icon-btn'\)/);
});
