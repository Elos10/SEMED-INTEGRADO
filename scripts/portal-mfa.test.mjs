import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createPortalMfaFlow, passwordSecurityMessage } from '../portal-entry-state.js';

function fixture() {
  let level = 'aal1', user = 'A', factors = [], verificationError = null;
  const calls = [];
  const client = { auth: {
    getUser: async () => ({ data: { user: { id: user } } }),
    getSession: async () => ({ data: { session: { user: { id: user } } } }),
    mfa: {
      getAuthenticatorAssuranceLevel: async () => ({ data: { currentLevel: level } }),
      listFactors: async () => ({ data: { totp: factors } }),
      enroll: async options => { calls.push(['enroll', options]); return { data: { id: 'new', totp: { secret: 'SYNTHETIC-NOT-A-CREDENTIAL', qr_code: '<svg/>' } } }; },
      unenroll: async options => { calls.push(['unenroll', options]); return {}; },
      challengeAndVerify: async options => { calls.push(['verify', options]); if (!verificationError) level = 'aal2'; return { error: verificationError }; },
    },
  } };
  return { client, calls, flow: createPortalMfaFlow(client), setLevel: v => level = v, setUser: v => user = v,
    setFactors: v => factors = v, failVerify: () => verificationError = new Error('Invalid code') };
}
const factor = { id: 'existing', status: 'verified', factor_type: 'totp', friendly_name: 'Test' };

test('password-only session cannot satisfy MFA', async () => {
  const h = fixture(); assert.equal((await h.flow.state('A')).verified, false);
});
test('existing AAL2 session needs no repeated challenge on portal return', async () => {
  const h = fixture(); h.setLevel('aal2'); assert.equal((await h.flow.state('A')).verified, true); assert.equal(h.calls.length, 0);
});
test('factor list excludes unverified and other factor types', async () => {
  const h = fixture(); h.setFactors([factor, { ...factor, id: 'pending', status: 'unverified' }, { ...factor, id: 'phone', factor_type: 'phone' }]);
  assert.deepEqual((await h.flow.state('A')).factors.map(f => f.id), ['existing']);
});
test('enrollment is explicit and reuses only this in-memory attempt', async () => {
  const h = fixture(); await h.flow.state('A'); assert.equal(h.calls.length, 0);
  await h.flow.enroll('A'); await h.flow.enroll('A'); assert.equal(h.calls.length, 1); assert.equal(h.calls[0][1].factorType, 'totp');
});
test('existing authenticator cannot be replaced by onboarding', async () => {
  const h = fixture(); h.setFactors([factor]); await assert.rejects(h.flow.enroll('A')); assert.equal(h.calls.length, 0);
});
test('foreign identity cannot enroll or verify', async () => {
  const h = fixture(); h.setUser('B'); await assert.rejects(h.flow.enroll('A')); await assert.rejects(h.flow.verify('A', 'existing', '123456')); assert.equal(h.calls.length, 0);
});
test('code must contain exactly six digits', async () => {
  for (const code of ['', '12345', '1234567', 'abcdef', '12 456']) {
    const h = fixture(); await assert.rejects(h.flow.verify('A', 'existing', code)); assert.equal(h.calls.length, 0);
  }
});
test('factor from another account is not submitted to Auth', async () => {
  const h = fixture(); h.setFactors([factor]); await assert.rejects(h.flow.verify('A', 'foreign', '123456')); assert.equal(h.calls.length, 0);
});
test('invalid challenge cannot open portal', async () => {
  const h = fixture(); h.setFactors([factor]); h.failVerify(); await assert.rejects(h.flow.verify('A', 'existing', '123456')); assert.equal((await h.flow.state('A')).verified, false);
});
test('successful challenge requires Auth AAL2 and returns same account', async () => {
  const h = fixture(); h.setFactors([factor]); assert.equal((await h.flow.verify('A', 'existing', '123456')).user.id, 'A');
});
test('pending enrollment cannot be used after clearing its secret', async () => {
  const h = fixture(); await h.flow.enroll('A'); h.flow.clear(); await assert.rejects(h.flow.verify('A', 'new', '123456'));
});
test('abandoned enrollment requires explicit restart, never automatic factor deletion',async()=>{
 const h=fixture();h.setFactors([{...factor,id:'pending',status:'unverified',friendly_name:'Autenticador SEMED Integra'}]);
 await assert.rejects(h.flow.enroll('A'),/Reinicie/);assert.equal(h.calls.length,0);
 await h.flow.discardPending('A');assert.equal(h.calls[0][0],'unenroll');assert.equal(h.calls[0][1].factorId,'pending');
});
test('restart never removes verified or unrelated pending authenticators',async()=>{
 const h=fixture();h.setFactors([factor]);await assert.rejects(h.flow.discardPending('A'));assert.equal(h.calls.length,0);
 h.setFactors([{...factor,status:'unverified',friendly_name:'Different application'}]);await h.flow.discardPending('A');assert.equal(h.calls.length,0);
});
test('weak-password feedback does not include password or upstream details', () => {
  assert.match(passwordSecurityMessage({ code: 'weak_password', message: 'PRIVATE' }), /vazamentos/);
  assert.doesNotMatch(passwordSecurityMessage({ message: 'PRIVATE' }), /PRIVATE/);
});
test('MFA UI precedes permissions and keeps QR out of HTML/storage/logs', async () => {
  const auth = await readFile('portal-auth.js', 'utf8');
  const reveal = auth.slice(auth.indexOf('async function revealPortal'));
  assert.ok(reveal.indexOf('requestMfa(session)') < reveal.indexOf('accessContext(session'));
  assert.match(auth, /one-time-code/); assert.match(auth, /removeAttribute\('src'\)/);
  assert.doesNotMatch(auth, /innerHTML\s*=\s*(?:factor|qr)|console\.(?:log|info).*secret|setItem\([^\n]*secret/);
});
test('idle unlock refreshes original MFA session, never adopts password-only tokens', async () => {
  const source = await readFile('portal-idle-lock.js', 'utf8');
  assert.match(source, /client\.auth\.refreshSession\(\)/);
  assert.doesNotMatch(source, /client\.auth\.setSession/);
  assert.match(source, /credential\?\.access_token/);
});
