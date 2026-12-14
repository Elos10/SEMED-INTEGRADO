import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {relayAuth} from '../lib/server/auth-gateway.mjs';
test('auth gateway preserves payload and credentials only to fixed project upstream, never portal cookies',async()=>{
 let call;const response=await relayAuth({backend:'crei',endpoint:'verify',method:'POST',headers:{authorization:'Bearer TEST',apikey:'PUBLIC',cookie:'PRIVATE_COOKIE','x-portal-authorization':'Bearer TEST','content-type':'application/json'},body:'{"token_hash":"TEST","type":"magiclink"}',query:new URLSearchParams('endpoint=verify&redirect_to=test'),fetcher:async(url,options)=>{call={url,options};return Response.json({access_token:'TEST_RESULT'});}});
 assert.equal(call.url,'https://vurgswhwkscxkqkpbwxf.supabase.co/auth/v1/verify?redirect_to=test');
 assert.equal(call.options.headers.get('authorization'),'Bearer TEST');assert.equal(call.options.headers.get('cookie'),null);assert.match(call.options.body,/TEST/);assert.equal(call.options.redirect,'manual');assert.equal(call.options.cache,'no-store');assert.deepEqual(await response.json(),{access_token:'TEST_RESULT'});
});
test('authentication denial is preserved and exchange goes only to the existing protected function',async()=>{
 let target;const response=await relayAuth({backend:'crei',endpoint:'exchange',method:'POST',fetcher:async(url)=>{target=url;return Response.json({error:'Sessão inválida.'},{status:401});}});
 assert.equal(target,'https://vurgswhwkscxkqkpbwxf.supabase.co/functions/v1/portal-session-exchange');assert.equal(response.status,401);
 const central=await relayAuth({backend:'portal',endpoint:'user',fetcher:async(url)=>{assert.equal(url,'https://mqzaaelyiskwshqjwaxy.supabase.co/auth/v1/user');return Response.json({error:'forbidden'},{status:403});}});assert.equal(central.status,403);
});
test('HTML, invalid JSON, timeouts and redirects fail closed without leaking the upstream body or retrying an OTP',async()=>{
 for(const mock of [()=>new Response('<!DOCTYPE html>PRIVATE',{status:526}),()=>new Response('<html>PRIVATE',{headers:{'content-type':'application/json'}}),()=>{throw new Error('PRIVATE');},()=>new Response(null,{status:302,headers:{location:'https://evil.example'}})]){
  let calls=0;const response=await relayAuth({backend:'crei',endpoint:'verify',method:'POST',fetcher:async()=>{calls++;return mock();}});
  assert.equal(response.status,502);assert.equal(calls,1);const payload=await response.text();assert.doesNotMatch(payload,/PRIVATE|<!DOCTYPE|evil\.example/);assert.doesNotThrow(()=>JSON.parse(payload));
 }
});
test('arbitrary upstreams and paths cannot be selected by the caller',async()=>{
 for(const options of [{backend:'evil',endpoint:'user'},{backend:'crei',endpoint:'../rest/v1/profiles'},{backend:'crei',endpoint:'https://evil.example'},{backend:'portal',endpoint:'exchange'}]){
  assert.equal((await relayAuth({...options,fetcher:()=>{throw Error('must not fetch');}})).status,404);
 }
});
test('empty logout and request size limits remain safe',async()=>{
 assert.equal((await relayAuth({backend:'crei',endpoint:'logout',method:'POST',fetcher:async()=>new Response(null,{status:204})})).status,204);
 assert.equal((await relayAuth({backend:'crei',endpoint:'verify',body:'X'.repeat(65537)})).status,413);
});
test('auth-specific routes precede general backend rewrites and data routes remain unchanged',async()=>{
 const config=JSON.parse(await readFile('vercel.json','utf8'));
 assert.ok(config.rewrites.findIndex(r=>r.source==='/integrations/crei-backend/auth/v1/:endpoint')<config.rewrites.findIndex(r=>r.source==='/integrations/crei-backend/:path*'));
 assert.equal(config.rewrites.find(r=>r.source==='/integrations/crei-backend/:path*').destination,'https://vurgswhwkscxkqkpbwxf.supabase.co/:path*');
});
