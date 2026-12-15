import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

const source = (await readFile(new URL('../portal-idle-lock.js', import.meta.url), 'utf8'))
 .replaceAll('export ', '')
 .replace("import('./captcha.js')", "Promise.resolve({createCaptcha:async()=>({enabled:false,token:()=>undefined,reset(){}})})")
 + '\nglobalThis.lib={installIdleLock,idleStage,isApplicationRequest};';
function harness(saved, {authOk=true,credentialUser='a'}={}) {
 let now=1_000_000, callback, interval, sent=0;
 const events={}, store=new Map(saved ? [['semed.privacy-lock.v1',JSON.stringify(saved)]] : []);
 function element(tag='div') {
  const queries={}, listeners={}, attrs=new Map();
  return {tagName:tag.toUpperCase(),style:{},inert:false,children:[],isConnected:true,hidden:false,
   setAttribute(k,v){attrs.set(k,v);},getAttribute:k=>attrs.get(k)??null,removeAttribute:k=>attrs.delete(k),
   append(child){this.children.push(child);child.parent=this;},
   remove(){this.isConnected=false;if(this.parent)this.parent.children=this.parent.children.filter(x=>x!==this);},
   querySelector(q){if(!queries[q]){queries[q]=element(q==='form'?'form':'div'); if(q==='form')queries[q].elements={password:{value:'correct',focus(){}}};}return queries[q];},
   querySelectorAll(){return [];},addEventListener(k,f){listeners[k]=f;},listeners,focus(){},queries};
 }
 const body=element('body'), content=element(); body.append(content);
 const document={body,activeElement:content,createElement:element,dispatchEvent(e){events[e.type]?.(e);},addEventListener(k,f){events[k]=f;}};
 const window={addEventListener(k,f){events[k]=f;}};
 const client={auth:{onAuthStateChange(f){callback=f;},getSession:async()=>({data:{session:{user:{id:'a',email:'a@example.test'}}}}),getUser:async()=>({data:{user:{id:'a'}}}),refreshSession:async()=>({data:{session:{user:{id:'a'}}}})}};
 const context=vm.createContext({document,window,location:{origin:'https://portal.test',replace(){}},localStorage:{getItem:k=>store.get(k),setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)},
  Date:class extends Date{static now(){return now;}},setInterval:f=>{interval=f;},queueMicrotask,MutationObserver:class{observe(){}},CustomEvent:class{constructor(type){this.type=type;}},
  fetch:async()=>{sent++;return {ok:authOk,json:async()=>({user:{id:credentialUser},access_token:'synthetic'})};},URL,console});
 vm.runInContext(source,context);
 const api=context.lib.installIdleLock({client,url:'https://auth.test',key:'public'});
 const flush=()=>new Promise(resolve=>setImmediate(resolve));
 return {context,api,body,content,events,store,client,flush,advance(ms){now+=ms;interval();},activity(){events.pointerdown({isTrusted:true});},sent:()=>sent,session(s){callback('SIGNED_IN',s);}};
}
test('warning at 105 seconds; locking at exactly two minutes preserves content',async()=>{
 const h=harness();await h.flush();h.advance(104999);assert.equal(h.body.children.length,1);
 h.advance(1);assert.equal(h.body.children.length,2);assert.equal(h.api.locked,false);
 h.advance(15000);assert.equal(h.api.locked,true);assert.equal(h.content.inert,true);assert.equal(h.content.style.visibility,'hidden');
});
test('real activity resets timer, synthetic events do not',async()=>{
 const h=harness();await h.flush();h.advance(100000);h.activity();h.advance(30000);assert.equal(h.api.locked,false);
 h.events.keydown({isTrusted:false});h.advance(90000);assert.equal(h.api.locked,true);
});
test('background/resume and saved lock cannot be bypassed by navigation',async()=>{
 const h=harness({userId:'a',lastActivity:1,locked:true});await h.flush();assert.equal(h.api.locked,true);
 h.activity();assert.equal(h.api.locked,true);assert.throws(()=>h.api.assertActive(),/bloqueada/);
});
test('application requests are denied while authentication/static requests remain possible',async()=>{
 const h=harness();await h.flush();h.advance(120000);
 await assert.rejects(h.context.fetch('/api/students'),/bloqueada/);
 await assert.rejects(h.context.fetch('https://auth.test/rest/v1/students'),/bloqueada/);
 await h.context.fetch('https://auth.test/auth/v1/token');await h.context.fetch('/portal.css');assert.equal(h.sent(),2);
});
test('another tab lock is respected before an activity write',async()=>{
 const h=harness();await h.flush();h.store.set('semed.privacy-lock.v1',JSON.stringify({userId:'a',lastActivity:1,locked:true}));h.activity();assert.equal(h.api.locked,true);
});
test('successful same-account password verification restores the unchanged document',async()=>{
 const h=harness();await h.flush();h.advance(120000);
 const form=h.body.children.at(-1).querySelector('form');
 await form.listeners.submit({preventDefault(){}});assert.equal(h.api.locked,false);assert.equal(h.content.inert,false);assert.equal(h.content.style.visibility,undefined);assert.equal(form.elements.password.value,'');
 const serialized=h.store.get('semed.privacy-lock.v1');assert.doesNotMatch(serialized,/correct|synthetic|token|password/);
});
test('identity change during password verification never unlocks',async()=>{
 const h=harness();await h.flush();h.advance(120000);h.client.auth.getUser=async()=>({data:{user:{id:'b'}}});
 const form=h.body.children.at(-1).querySelector('form');await form.listeners.submit({preventDefault(){}});assert.equal(h.api.locked,true);assert.match(form.querySelector('[data-error]').textContent,/identidade/);
});
test('other account storage events cannot release this account',async()=>{
 const h=harness();await h.flush();h.advance(120000);h.store.set('semed.privacy-lock.v1',JSON.stringify({userId:'b',lastActivity:1_000_000,locked:false}));h.events.storage({key:'semed.privacy-lock.v1'});assert.equal(h.api.locked,true);
});
test('incorrect password does not release content or retain password',async()=>{
 const h=harness(null,{authOk:false});await h.flush();h.advance(120000);
 const form=h.body.children.at(-1).querySelector('form');await form.listeners.submit({preventDefault(){}});assert.equal(h.api.locked,true);assert.equal(form.elements.password.value,'');
});
test('credentials for a different identity do not release the lock',async()=>{
 const h=harness(null,{credentialUser:'b'});await h.flush();h.advance(120000);
 const form=h.body.children.at(-1).querySelector('form');await form.listeners.submit({preventDefault(){}});assert.equal(h.api.locked,true);
});
test('failed refresh of original session keeps the document locked',async()=>{
 const h=harness();await h.flush();h.advance(120000);
 h.client.auth.refreshSession=async()=>({error:new Error('expired')});
 const form=h.body.children.at(-1).querySelector('form');await form.listeners.submit({preventDefault(){}});assert.equal(h.api.locked,true);
});
test('signing out removes the previous lock so a new login does not ask for the password twice',async()=>{
 const h=harness();await h.flush();h.advance(120000);h.session(null);await h.flush();assert.equal(h.store.has('semed.privacy-lock.v1'),false);
 h.session({user:{id:'a',email:'a@example.test'}});await h.flush();assert.equal(h.api.locked,false);
});
