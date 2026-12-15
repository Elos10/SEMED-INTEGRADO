import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
let counter=0;
async function harness(t,rpc,mfaRequired=true){
 const original={document:globalThis.document,sessionStorage:globalThis.sessionStorage};
 const clientKey=Symbol.for('semed.portal.supabase');
 const oldClient=globalThis[clientKey];
 const values=new Map();
 const handlers=[];
 const mock={rpc,auth:{onAuthStateChange:handler=>{handlers.push(handler);return {data:{subscription:{unsubscribe(){}}}};}}};
 globalThis.document={body:{}};
 globalThis.sessionStorage={getItem:key=>values.get(key)||null,setItem:(key,value)=>values.set(key,value),removeItem:key=>values.delete(key)};
 globalThis[clientKey]=undefined;
 const mockKey=`__portalAuditMock${++counter}`;
 globalThis[mockKey]=mock;
 t.after(()=>{globalThis.document=original.document;globalThis.sessionStorage=original.sessionStorage;globalThis[clientKey]=oldClient;delete globalThis[mockKey];});
 let source=await readFile(new URL('../portal-runtime.js',import.meta.url),'utf8');
 source=source.replace(/^import .*createClient.*;$/m,`const createClient=()=>globalThis.${mockKey};`)
 .replace(/^import .*installIdleLock.*;$/m,'const installIdleLock=()=>{};')
 .replace(/^import .*createPortalMfaFlow.*;$/m,`const PORTAL_MFA_REQUIRED=${mfaRequired};const createPortalMfaFlow=()=>({state:async()=>({verified:globalThis.${mockKey}.mfaVerified!==false})});`)
 .replace(/^import .*SUPABASE_URL.*;$/m,'const SUPABASE_URL="https://example.invalid";const SUPABASE_PUBLISHABLE_KEY="synthetic";')
 .replace(/^import .*installSuggestionLists.*;$/m,'const installSuggestionLists=()=>{};')
 .replace('"/portal-access-policy.js"',JSON.stringify(new URL('../portal-access-policy.js',import.meta.url).href));
 const runtime=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
 return {runtime,values,handlers,mock};
}
const session=id=>({user:{id}});
const context=id=>({user:{id,active:true},modules:[]});
test('password-only rollout still loads authoritative corporate permissions without MFA',async t=>{
 let calls=0;
 const {runtime,mock}=await harness(t,async()=>{calls++;return {data:context('a')};},false);
 mock.mfaVerified=false;
 assert.deepEqual(await runtime.getAccessContext(session('a')),context('a'));
 assert.equal(calls,1);
});
test('password-only rollout does not bypass corporate authorization failures',async t=>{
 const {runtime,mock}=await harness(t,async()=>({error:{status:403}}),false);
 mock.mfaVerified=false;
 await assert.rejects(runtime.getAccessContext(session('a')),/autoriza/);
});
test('actual runtime deduplicates concurrent requests only for the same user',async t=>{
 let resolve,calls=0;const pending=new Promise(done=>{resolve=done;});
 const {runtime}=await harness(t,async()=>{calls++;return pending;});
 const first=runtime.getAccessContext(session('a'));
 const second=runtime.getAccessContext(session('a'));
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(calls,1);resolve({data:context('a')});
 assert.deepEqual(await first,await second);
});
test('actual runtime rejects mismatched identity without caching it',async t=>{
 const {runtime,values}=await harness(t,async()=>({data:context('b')}));
 await assert.rejects(runtime.getAccessContext(session('a')),/identidade/);
 assert.equal(values.size,0);
});
test('fresh denial removes even an unexpired cached context',async t=>{
 let deny=false;
 const {runtime,values}=await harness(t,async()=>deny?{error:{status:403}}:{data:context('a')});
 await runtime.getAccessContext(session('a'));assert.equal(values.size,1);
 deny=true;await assert.rejects(runtime.getAccessContext(session('a'),{force:true}),/autoriza/);
 assert.equal(values.size,0);
 await assert.rejects(runtime.getAccessContext(session('a')),/autoriza/);
});
test('logout invalidates pending response before it can repopulate cache',async t=>{
 let resolve;const pending=new Promise(done=>{resolve=done;});
 const {runtime,values,handlers}=await harness(t,async()=>pending);
 const request=runtime.getAccessContext(session('a'));
 handlers[0]('SIGNED_OUT',null);resolve({data:context('a')});
 await assert.rejects(request,/sessão mudou/);assert.equal(values.size,0);
});
test('identity switch invalidates pending context without signing out',async t=>{
 let resolve;const pending=new Promise(done=>{resolve=done;});
 const {runtime,values,handlers}=await harness(t,async()=>pending);
 const request=runtime.getAccessContext(session('a'));
 handlers[0]('SIGNED_IN',session('a'));handlers[0]('SIGNED_IN',session('b'));
 resolve({data:context('a')});
 await assert.rejects(request,/sessão mudou/);assert.equal(values.size,0);
});
test('MFA downgrade refuses even an unexpired cached context',async t=>{
 const {runtime,values,mock}=await harness(t,async()=>({data:context('a')}));
 await runtime.getAccessContext(session('a'));assert.equal(values.size,1);
 mock.mfaVerified=false;
 await assert.rejects(runtime.getAccessContext(session('a')),error=>error.code==='MFA_REQUIRED');
 assert.equal(values.size,0);
});
