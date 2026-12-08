import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const read=p=>readFile(new URL('../'+p,import.meta.url),'utf8');
test('responsive rules ship to portal, monitor and intelligence without altering print',async()=>{
 const css=await read('responsive-workspace.css');assert.match(css,/@media screen and \(max-width:1023px\)/);assert.doesNotMatch(css,/@media print/);
 for(const [file,app] of [['index.html','portal'],['modules/monitor/index.html','monitor'],['modules/inteligencia/index.html','inteligencia']]){const html=await read(file);assert.ok(html.includes(`data-portal-app="${app}"`));assert.match(html,/responsive-workspace.css/);}
 const build=await read('scripts/build-portal.mjs');for(const file of ['responsive-workspace.css','responsive-navigation.js'])assert.ok(build.includes(`"${file}"`));
});
test('tablet navigation retains return controls and tables retain columns in local scrollers',async()=>{
 const css=await read('responsive-workspace.css');assert.match(css,/min-height:44px/);assert.match(css,/font-size:16px/);assert.match(css,/overflow-x:auto/);assert.match(css,/module-portal-switch,.module-menu-back/);assert.match(css,/sidebar\.open/);
 assert.doesNotMatch(css,/\b(?:th|td)\b[^{}]*\{[^}]*display:none/);
});
test('intelligence menu is labeled and closes on selection or Escape without business actions',async()=>{
 const source=await read('responsive-navigation.js');assert.match(source,/aria-controls/);assert.match(source,/aria-expanded/);assert.match(source,/Escape/);assert.match(source,/nav.addEventListener\('click'/);assert.doesNotMatch(source,/fetch\(|\.rpc\(|signOut|localStorage/);
});
test('privacy lock touch fields are readable without changing idle threshold',async()=>{
 const source=await read('portal-idle-lock.js');assert.match(source,/IDLE_MS = 120_000/);assert.match(source,/control.style.minHeight='44px'/);assert.match(source,/control.style.font='inherit'/);
});
