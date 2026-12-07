import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
test('reference design applies to real forms while boot remains neutral',()=>{
 const html=read('index.html'),auth=read('portal-auth.js'),css=read('portal-login-reference.css');
 assert.ok(html.includes('portal-login-reference.css'));
 assert.ok(auth.includes('class="portal-auth-logo"'));assert.ok(auth.includes('<em>eficiente.</em>'));
 assert.ok(html.includes('class="portal-session-loading"'));assert.ok(!html.includes('class="portal-auth-boot-card"'));
 assert.ok(css.includes('@media(max-width:760px)'));assert.ok(css.includes('body .portal-auth-boot'));
 assert.ok(css.includes('flex-shrink:0'));
 for(const asset of ['semed-integra-reference.png','login-classroom.svg','login-waves.svg'])assert.ok(existsSync(new URL('../assets/'+asset,import.meta.url)));
 for(const name of ['login','recovery','update'])assert.ok(auth.includes(`data-auth-view="${name}"`));
 for(const field of ['autocomplete="username"','autocomplete="current-password"','data-toggle-password','data-forgot','data-back-login','captcha-slot'])assert.ok(auth.includes(field));
 assert.ok(read('scripts/build-portal.mjs').includes('"portal-login-reference.css"'));
 assert.ok(read('scripts/build-portal.mjs').includes('path.join(root, "assets")'));
});
