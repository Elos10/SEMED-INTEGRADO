import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
const read=f=>readFileSync(new URL('../'+f,import.meta.url),'utf8');
test('approved watermark stays behind opaque application cards without intercepting input',()=>{
 const css=read('portal-watermark.css');
 assert.ok(css.includes('.systems-section::before'));
 assert.ok(css.includes('opacity:.3'));
 assert.ok(css.includes('pointer-events:none'));
 assert.ok(css.includes('.systems-section>.systems-wrap{position:relative;z-index:1}'));
 assert.ok(css.includes('.system-card{background:#fff!important}'));
 assert.ok(css.includes('.hero .hero-content,body .hero .slogan,body .hero::after{display:none!important}'));
 assert.ok(css.includes('align-items:center!important;justify-content:center!important'));
 assert.ok(css.includes('min-height:232px!important'));
 assert.ok(!css.includes('.topbar{display:none'));assert.ok(!css.includes('.portal-user{display:none'));
 assert.ok(!css.includes('.footer'));assert.ok(!css.includes('.portal-login'));
 assert.ok(css.includes('@media(max-width:650px)'));assert.ok(css.includes('@media print'));
 const html=read('index.html');
 assert.ok(html.indexOf('portal-watermark.css')>html.indexOf('portal-modern.css'));
 assert.ok(read('scripts/build-portal.mjs').includes('"portal-watermark.css"'));
 assert.ok(existsSync(new URL('../assets/portal-watermark.png',import.meta.url)));
});

test('application cards center wrapped rows and hide only visual permission summaries',()=>{
 const css=read('portal-watermark.css');
 assert.ok(css.includes('flex-wrap:wrap!important;justify-content:center!important'));
 assert.ok(css.includes('flex:0 1 calc((100% - 44px)/3)'));
 assert.ok(css.includes('flex-basis:calc((100% - 22px)/2)'));
 assert.ok(css.includes('flex-basis:100%'));
 assert.ok(css.includes('.system-card[hidden]{display:none!important}'));
 assert.ok(css.includes('.card-access-expiry{display:none!important}'));
 assert.ok(css.includes('border-top:6px solid #284ca5!important'));
 assert.ok(css.includes('color:#fff!important'));
});
