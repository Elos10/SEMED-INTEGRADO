import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {loadAccessContext,safePortalReturn,accessFailure} from '../portal-access-policy.js';
const active={user:{active:true}};
test('network recovery has bounded progressive delays and no logout',async()=>{
 let calls=0;const waits=[];
 const client={rpc:async()=>++calls<3?{error:new TypeError('Failed to fetch')}:{data:active}};
 assert.equal(await loadAccessContext(client,{wait:async ms=>waits.push(ms)}),active);
 assert.deepEqual(waits,[250,500]);assert.equal(calls,3);
});
test('persistent failure stops after three requests',async()=>{
 let calls=0;await assert.rejects(loadAccessContext({rpc:async()=>{calls++;return {error:{status:503}};}},{wait:async()=>{}}),/indisponível/);assert.equal(calls,3);
});
test('permission denial never retries or refreshes',async()=>{
 let calls=0;await assert.rejects(loadAccessContext({rpc:async()=>{calls++;return {error:{code:'42501'}};}}),/autoriza/);assert.equal(calls,1);
});
test('401 refreshes only once then requires fresh server authorization',async()=>{
 let calls=0,refreshes=0;const client={rpc:async()=>{calls++;return {error:{status:401}};},auth:{refreshSession:async()=>{refreshes++;return {data:{session:{}}};}}};
 await assert.rejects(loadAccessContext(client),/sessão/);assert.equal(refreshes,1);assert.equal(calls,2);
});
test('inactive and missing profile never permit entry',async()=>{
 for(const data of [{},{user:{active:false}}])await assert.rejects(loadAccessContext({rpc:async()=>({data})}),/Perfil/);
});
test('context must belong to requested identity and active must be boolean',async()=>{
 for(const data of [{user:{id:'other',active:true}},{user:{id:'expected',active:'false'}}]) {
  await assert.rejects(loadAccessContext({rpc:async()=>({data})},{expectedUserId:'expected'}));
 }
 const data={user:{id:'expected',active:true}};
 assert.equal(await loadAccessContext({rpc:async()=>({data})},{expectedUserId:'expected'}),data);
});
test('error categories and safe messages exclude raw server content',()=>{
 assert.equal(accessFailure({status:429}).kind,'rate');assert.equal(accessFailure({message:'private secret'}).message.includes('private secret'),false);
});
test('return cannot redirect to external origin or executable scheme',()=>{
 const origin='https://portal.example';
 for(const target of ['https://evil.example/avaliacoes','//evil.example/avaliacoes','javascript:alert(1)'])assert.equal(safePortalReturn(target,origin),'');
 assert.equal(safePortalReturn('/avaliacoes/?x=1',origin),'/avaliacoes/?x=1');
});
test('runtime removes stale authorization fallback and ships recovery policy',async()=>{
 const runtime=await readFile(new URL('../portal-runtime.js',import.meta.url),'utf8');
 assert.equal(runtime.includes('readCache(session.user.id, true)'),false);
 const build=await readFile(new URL('./build-portal.mjs',import.meta.url),'utf8');assert.ok(build.includes('portal-access-policy.js'));
});
