// Fixed upstreams only. This relay never creates credentials or grants access;
// Supabase validates the forwarded session, API key and request as before.
const origins={crei:'https://vurgswhwkscxkqkpbwxf.supabase.co',portal:'https://mqzaaelyiskwshqjwaxy.supabase.co'};
const endpoints=new Set(['user','token','verify','logout','settings','recover','signup','factors']);
const allowedHeaders=['authorization','apikey','content-type','x-client-info','x-supabase-api-version','x-portal-authorization'];
const json=(data,status)=>new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'private, no-store, max-age=0','X-Content-Type-Options':'nosniff'}});
export async function relayAuth({backend,endpoint,query=new URLSearchParams(),method='GET',headers={},body,fetcher=globalThis.fetch}){
 if(!Object.hasOwn(origins,backend)||(!endpoints.has(endpoint)&&!(backend==='crei'&&endpoint==='exchange')))return json({error:'Rota de autenticação inválida.'},404);
 if(!['GET','HEAD','POST','PUT','DELETE','OPTIONS'].includes(method))return json({error:'Método não permitido.'},405);
 if(method==='OPTIONS')return new Response(null,{status:204,headers:{'Cache-Control':'no-store'}});
 if(body!==undefined&&Buffer.byteLength(body)>65536)return json({error:'Solicitação acima do limite permitido.'},413);
 const target=new URL(endpoint==='exchange'?'/functions/v1/portal-session-exchange':'/auth/v1/'+endpoint,origins[backend]);
 for(const [key,value]of query)if(key!=='endpoint')target.searchParams.append(key,value);
 const supplied=new Headers(headers),forwarded=new Headers();
 for(const name of allowedHeaders)if(supplied.has(name))forwarded.set(name,supplied.get(name));
 try{
  const upstream=await fetcher(target.href,{method,headers:forwarded,body:['GET','HEAD'].includes(method)?undefined:body,redirect:'manual',cache:'no-store',signal:AbortSignal.timeout(15000)});
  if(upstream.status===204||method==='HEAD')return new Response(null,{status:upstream.status,headers:{'Cache-Control':'no-store'}});
  // Do not follow a redirect with a bearer token, expose HTML, or retry OTP/refresh writes.
  if(upstream.status>=300&&upstream.status<400)return json({error:'A integração de autenticação retornou um redirecionamento inesperado. Tente novamente.'},502);
  if(upstream.status>=500)return json({error:'O serviço de autenticação está temporariamente indisponível. Sua sessão do portal foi preservada; tente novamente.'},502);
  if(!upstream.headers.get('content-type')?.toLowerCase().includes('application/json'))return json({error:'O serviço de autenticação está temporariamente indisponível. Aguarde e tente novamente.'},502);
  let data;try{data=await upstream.json();}catch{return json({error:'A integração de autenticação retornou uma resposta inválida. Tente novamente.'},502);}
  return json(data,upstream.status);
 }catch{return json({error:'Não foi possível conectar ao serviço de autenticação. Sua sessão foi preservada; tente novamente.'},502);}
}
export function createAuthGateway(backend){
 return async(req,res)=>{
  try{
   const url=new URL(req.url,'https://semed-integrado.vercel.app');
   const endpoint=req.query?.endpoint??url.searchParams.get('endpoint');
   if(typeof endpoint!=='string'){const response=json({error:'Rota inválida.'},404);res.statusCode=404;res.setHeader('Content-Type',response.headers.get('content-type'));res.setHeader('Cache-Control','no-store');return res.end(await response.text());}
   let body;
   if(!['GET','HEAD','OPTIONS'].includes(req.method)){
    if(req.body!==undefined)body=typeof req.body==='string'?req.body:Buffer.isBuffer(req.body)?req.body.toString('utf8'):JSON.stringify(req.body);
    else{const chunks=[];let size=0;for await(const chunk of req){size+=Buffer.byteLength(chunk);if(size>65536){res.statusCode=413;res.setHeader('Content-Type','application/json');res.setHeader('Cache-Control','no-store');return res.end(JSON.stringify({error:'Solicitação acima do limite permitido.'}));}chunks.push(Buffer.from(chunk));}if(chunks.length)body=Buffer.concat(chunks).toString('utf8');}
   }
   const response=await relayAuth({backend,endpoint,query:url.searchParams,method:req.method,headers:req.headers,body});
   res.statusCode=response.status;response.headers.forEach((value,name)=>res.setHeader(name,value));res.end(await response.text());
  }catch{res.statusCode=502;res.setHeader('Content-Type','application/json');res.setHeader('Cache-Control','no-store');res.end(JSON.stringify({error:'Não foi possível concluir a comunicação de autenticação. Tente novamente.'}));}
 };
}
