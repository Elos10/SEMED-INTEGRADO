import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {initializePortalEntry} from '../portal-entry-state.js';
function harness(overrides={}) {
 const calls=[];
 const config={recoveryRequested:false,establishRecoverySession:async()=>null,readSession:async()=>({data:{session:null}}),
  reveal:async()=>calls.push('portal'),showUpdate:()=>calls.push('update'),showRecovery:()=>calls.push('recovery'),showLogin:()=>calls.push('login'),showFailure:()=>calls.push('failure'),...overrides};
 return {calls,config,run:()=>initializePortalEntry(config)};
}
test('pending session shows neither login nor portal',async()=>{
 let resolve;const h=harness({readSession:()=>new Promise(done=>{resolve=done;})});const pending=h.run();
 assert.deepEqual(h.calls,[]);resolve({data:{session:{user:{id:'test'}}}});await pending;assert.deepEqual(h.calls,['portal']);
});
test('valid session opens portal without showing login',async()=>{
 const h=harness({readSession:async()=>({data:{session:{user:{id:'test'}}}})});await h.run();assert.deepEqual(h.calls,['portal']);
});
test('login appears only after confirmed missing session',async()=>{
 const h=harness();await h.run();assert.deepEqual(h.calls,['login']);
});
test('session query failure is not presented as a login',async()=>{
 const h=harness({readSession:async()=>({error:new Error('network')})});await h.run();assert.deepEqual(h.calls,['failure']);
});
test('permission failure does not show credential controls',async()=>{
 const h=harness({readSession:async()=>({data:{session:{user:{id:'test'}}}}),reveal:async()=>{throw new Error('permissions');}});await h.run();assert.deepEqual(h.calls,['failure']);
});
test('password recovery retains its existing flow',async()=>{
 const h=harness({recoveryRequested:true,establishRecoverySession:async()=>({user:{id:'test'}})});await h.run();assert.deepEqual(h.calls,['update']);
 const missing=harness({recoveryRequested:true});await missing.run();assert.deepEqual(missing.calls,['recovery']);
});
test('static boot contains no imitation of login and actual overlay starts hidden',async()=>{
 const html=await readFile(new URL('../index.html',import.meta.url),'utf8');
 const boot=html.match(/<section class="portal-session-loading"[\s\S]*?<\/section>/)?.[0];
 assert.ok(boot);assert.match(boot,/Carregando seu ambiente/);assert.doesNotMatch(boot,/Acesse sua conta|E-mail|Senha|Entrar|portal-auth-boot-card/);
 const js=await readFile(new URL('../portal-auth.js',import.meta.url),'utf8');
 assert.ok(js.indexOf('overlay.hidden = true;')<js.indexOf('document.body.append(overlay)'));
 const beforeDecision=js.slice(0,js.indexOf('function showAuthView'));
 assert.doesNotMatch(beforeDecision,/getElementById\("portalAuthBoot"\)\?\.remove/);
});
