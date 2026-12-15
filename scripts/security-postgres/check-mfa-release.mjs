// Public assets only. Does not read sessions, credentials or school data.
const root='https://semed-integrado.vercel.app';
const source='https://semed-comunicacao.vercel.app';
const page=await fetch(source,{cache:'no-store'});
if(!page.ok)throw new Error(`Source unavailable: ${page.status}`);
const html=await page.text();
const urls=[...html.matchAll(/<script[^>]+src=["']([^"']+)["']/g)].map(m=>new URL(m[1],source).href);
const scripts=await Promise.all(urls.map(async url=>{const r=await fetch(url,{cache:'no-store'});return r.ok?await r.text():'';}));
const auth=await(await fetch(`${root}/portal-auth.js`,{cache:'no-store'})).text();
const result={sourceScripts:urls.length,sourceSessionBinding:scripts.some(s=>s.includes('source_access_token')),
 sourceProtocolV2:scripts.some(s=>s.includes('session_version')),portalMfa:auth.includes('createPortalMfaFlow'),
 portalPendingRestart:auth.includes('discardPending')};
console.log(JSON.stringify(result));
if(!result.sourceScripts || Object.values(result).some(value=>value===false))process.exitCode=1;
