// Disposable Auth-only fixture. Never run with a real user's credentials.
// Provision/cleanup of the fixed fixture is performed separately by the operator.
import {createRequire} from 'node:module';
import {createHmac} from 'node:crypto';
import assert from 'node:assert/strict';
const require=createRequire(new URL('../../work/semed-comunicacao-fix/package.json',import.meta.url));
const {createClient}=require('@supabase/supabase-js');
const password=process.env.SEMED_MFA_TEST_PASSWORD;
if(!password)throw new Error('Disposable test password is required');
const make=()=>createClient('https://mqzaaelyiskwshqjwaxy.supabase.co','sb_publishable_qz1ZoagSgKJSwBbRarSOMQ_hapL8htu',{auth:{persistSession:false,autoRefreshToken:false}});
const credentials={email:'mfa-security-fixture@example.invalid',password};
const client=make(),second=make();
const enforced=process.argv.includes('--enforced');
let clockOffset=0;
function totp(secret,time=Date.now()+clockOffset){
 const alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';let bits='';
 for(const c of secret.replace(/=+$/,''))bits+=alphabet.indexOf(c).toString(2).padStart(5,'0');
 const key=Buffer.from((bits.match(/.{8}/g)||[]).map(s=>parseInt(s,2)));
 const counter=Buffer.alloc(8);counter.writeBigUInt64BE(BigInt(Math.floor(time/30000)));
 const hash=createHmac('sha1',key).update(counter).digest(),offset=hash.at(-1)&15;
 return String((hash.readUInt32BE(offset)&0x7fffffff)%1000000).padStart(6,'0');
}
let checks=0;
try{
 const clock=await fetch('https://mqzaaelyiskwshqjwaxy.supabase.co/auth/v1/settings',{headers:{apikey:'sb_publishable_qz1ZoagSgKJSwBbRarSOMQ_hapL8htu'},cache:'no-store'});
 const serverTime=Date.parse(clock.headers.get('date'));assert.ok(Number.isFinite(serverTime));clockOffset=serverTime-Date.now();
 const login=await client.auth.signInWithPassword(credentials);
 if(login.error)throw new Error(`sign-in ${login.error.name}:${login.error.status}:${login.error.code||'no-code'}`);
 assert.equal(login.data.user.id,'fe400000-0000-4000-8000-000000000001');checks++;
 assert.equal((await client.auth.mfa.getAuthenticatorAssuranceLevel()).data.currentLevel,'aal1');checks++;
 if(enforced){
  const denied=await client.rpc('get_my_access_context');assert.equal(denied.error?.code,'42501');checks++;
  const rows=await client.from('semed_people').select('user_id').eq('user_id','fe400000-0000-4000-8000-000000000001');assert.equal(rows.error?.code,'42501');checks++;
  const api=await fetch('https://semed-integrado.vercel.app/api/me',{headers:{Authorization:`Bearer ${login.data.session.access_token}`}});assert.equal(api.status,403);checks++;
 }
 const enrollment=await client.auth.mfa.enroll({factorType:'totp',issuer:'SEMED Security Test',friendlyName:`Disposable test ${Date.now()}`});
 assert.ifError(enrollment.error);checks++;
 const valid=totp(enrollment.data.totp.secret),invalid=String((Number(valid)+1)%1000000).padStart(6,'0');
 const rejected=await client.auth.mfa.challengeAndVerify({factorId:enrollment.data.id,code:invalid});assert.ok(rejected.error);checks++;
 assert.equal((await client.auth.mfa.getAuthenticatorAssuranceLevel()).data.currentLevel,'aal1');checks++;
 const verified=await client.auth.mfa.challengeAndVerify({factorId:enrollment.data.id,code:totp(enrollment.data.totp.secret)});
 assert.ifError(verified.error);checks++;
 assert.equal((await client.auth.mfa.getAuthenticatorAssuranceLevel()).data.currentLevel,'aal2');checks++;
 if(enforced){
  const allowed=await client.rpc('get_my_access_context');assert.ifError(allowed.error);assert.equal(allowed.data?.security?.mfa_verified,true);checks++;
  const rows=await client.from('semed_people').select('user_id').eq('user_id','fe400000-0000-4000-8000-000000000001');assert.ifError(rows.error);assert.equal(rows.data.length,1);checks++;
 }
 const again=await second.auth.signInWithPassword(credentials);assert.ifError(again.error);checks++;
 const assurance=await second.auth.mfa.getAuthenticatorAssuranceLevel();
 assert.equal(assurance.data.currentLevel,'aal1');assert.equal(assurance.data.nextLevel,'aal2');checks++;
 const stale=await second.auth.mfa.challengeAndVerify({factorId:enrollment.data.id,code:totp(enrollment.data.totp.secret,Date.now()+clockOffset-120000)});
 assert.ok(stale.error);checks++;
 const removed=await client.auth.mfa.unenroll({factorId:enrollment.data.id});assert.ifError(removed.error);checks++;
 console.log(`PASS: ${checks} real Supabase Auth checks: TOTP enrollment, invalid/expired codes, AAL2 upgrade and fresh-login AAL1. No school data accessed.`);
}catch(error){console.error(`FAIL after ${checks} checks:`,error.message?.slice(0,160)||'unknown');process.exitCode=1;}
finally{await Promise.all([client.auth.signOut({scope:'local'}),second.auth.signOut({scope:'local'})]);}
