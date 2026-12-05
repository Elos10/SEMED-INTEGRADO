import {createClient} from 'jsr:@supabase/supabase-js@2.57.4';
import {aggregateModule,mergeAggregates} from './aggregate.js';
import {aggregateCommunication,mergeCommunication} from './communication.js';
const central='https://mqzaaelyiskwshqjwaxy.supabase.co',source='https://vurgswhwkscxkqkpbwxf.supabase.co';
const centralKey='sb_publishable_qz1ZoagSgKJSwBbRarSOMQ_hapL8htu',sourceKey='sb_publishable_6jMKw16IL6Xvsa86--pPtQ_dRxdwN6f';
Deno.serve(async req=>{
 const headers={'Content-Type':'application/json','Cache-Control':'private, no-store','Access-Control-Allow-Origin':'https://semed-integrado.vercel.app','Access-Control-Allow-Headers':'authorization,x-portal-authorization,content-type','Access-Control-Allow-Methods':'POST,OPTIONS'};
 const reply=(body:unknown,status=200)=>new Response(JSON.stringify(body),{headers,status});
 if(req.method==='OPTIONS')return new Response('ok',{headers});if(req.method!=='POST')return reply({error:'Método não permitido.'},405);
 let local:ReturnType<typeof createClient>|null=null;
 try{
  const token=(req.headers.get('X-Portal-Authorization')||req.headers.get('Authorization')||'').replace(/^Bearer\s+/i,'');
  const portal=createClient(central,centralKey,{global:{headers:{Authorization:`Bearer ${token}`}},auth:{persistSession:false,autoRefreshToken:false}});
  const {data:user,error:authError}=await portal.auth.getUser(token);if(authError||!user.user)return reply({error:'Sessão inválida.'},401);
  const {data:context,error:contextError}=await portal.rpc('get_my_access_context');
  if(contextError||!context?.user?.active||!(context.portal_admin||context.modules?.some((m:any)=>m.code==='inteligencia'&&m.permissions?.view)))return reply({error:'Consulta gerencial não autorizada.'},403);
  const {year,scope='crei'}=await req.json();if(!Number.isInteger(year)||year<2000||year>2100||!['crei','communication'].includes(scope))return reply({error:'Filtro inválido.'},400);
  const exchange=await fetch(`${source}/functions/v1/portal-session-exchange`,{method:'POST',headers:{Authorization:`Bearer ${token}`,apikey:sourceKey,'Content-Type':'application/json'},body:'{}',signal:AbortSignal.timeout(20000)});
  const temporary=await exchange.json();if(!exchange.ok||!temporary.token_hash)return reply({error:'Seu acesso ao CREI/SAE não pôde ser validado.'},403);
  local=createClient(source,sourceKey,{auth:{persistSession:false,autoRefreshToken:false}});
  const {data:login,error:loginError}=await local.auth.verifyOtp({token_hash:temporary.token_hash,type:'magiclink'});
  if(loginError||login.user?.email?.toLowerCase()!==user.user.email?.toLowerCase())return reply({error:'Falha na validação da origem.'},403);
  const {data:profile,error:profileError}=await local.from('profiles').select('role,active,protected_access,protected_manager,incident_access,incident_reports,sae_access,sae_reports,active_search_monitor').eq('id',login.user.id).single();
  if(profileError||!profile?.active)return reply({error:'Perfil de origem indisponível.'},403);
  const admin=profile.role==='administrador';
  const communicationAllowed=context.portal_admin||context.modules?.some((m:any)=>m.code==='comunicacao'&&m.permissions?.view);
  const definitions:any=scope==='communication'?{
   semed:{allowed:communicationAllowed,query:()=>local!.from('communications').select('id,created_at,created_by,status,due_at,requires_acknowledgement,acknowledgements(acknowledged_at),messages(created_at,created_by)').gte('created_at',`${year}-01-01T03:00:00Z`).lt('created_at',`${year+1}-01-01T03:00:00Z`)},
   internal:{allowed:communicationAllowed,query:()=>local!.from('internal_communications').select('id,communication_date,status,validation_status,pending_item').gte('communication_date',`${year}-01-01`).lt('communication_date',`${year+1}-01-01`)},
   batches:{allowed:communicationAllowed,query:()=>local!.from('internal_information_batches').select('id,created_at,sent_at,status').is('deleted_at',null)},
  }:{
   protected:{allowed:admin||(profile.protected_access&&profile.protected_manager),query:()=>local!.rpc('list_protected_case_summaries').select('id,unit_name,status,risk_level,occurred_at,created_at')},
   incidents:{allowed:admin||(profile.incident_access&&profile.incident_reports),query:()=>local!.from('school_incidents').select('id,reporting_unit,status,occurred_at,created_at')},
   active_search:{allowed:admin||profile.active_search_monitor||profile.incident_access||profile.protected_access||profile.sae_access||context.profiles?.some((p:any)=>p.code==='BUSCA_ATIVA_REGISTRO'),query:()=>local!.from('active_search_records').select('id,unit_name,created_at,updated_at,absence_count,certified_absence_count,workflow_status,submitted_at,received_at,sae_case_id,sae_action_count,sae_referral_count,events:active_search_events(event_type,occurred_at)').gte('created_at',`${year}-01-01T03:00:00Z`).lt('created_at',`${year+1}-01-01T03:00:00Z`)},
   sae:{allowed:admin||(profile.sae_access&&profile.sae_reports),query:()=>local!.from('sae_cases').select('id,unit_name,status,opened_on,updated_at,demand_origin,demand_type,active_search_id').gte('opened_on',`${year}-01-01`).lt('opened_on',`${year+1}-01-01`)},
  };
  const results:any={};
  await Promise.all(Object.entries(definitions).map(async([module,d]:[string,any])=>{
   if(!d.allowed){results[module]={status:'restricted'};return;}
   const started=performance.now();
   try{
    let combined:any={status:'available',buckets:[],undated:0},cursor:string|null=null,finished=false;
    for(let page=0;page<400;page++){
     let query=d.query().order('id').limit(500);if(cursor)query=query.gt('id',cursor);
     const {data,error}=await query;if(error)throw error;if(!data?.length){finished=true;break;}
     const rows=scope==='communication'&&module==='internal'?data.map((r:any)=>({id:r.id,communication_date:r.communication_date,status:r.status,validation_status:r.validation_status,has_pending:!!r.pending_item?.trim()})):data;
     combined=scope==='communication'?mergeCommunication(combined,aggregateCommunication(module,rows,year)):mergeAggregates(combined,aggregateModule(module,rows,year));
     const last=data.at(-1)?.id;if(!last||last===cursor)throw new Error('Cursor inválido');cursor=last;
    }
    if(!finished)throw new Error('Limite seguro excedido');
    results[module]={...combined,workflow_tracked:module==='active_search',duration_ms:Math.round(performance.now()-started)};
   }catch{results[module]={status:'unavailable',duration_ms:Math.round(performance.now()-started)};}
  }));
  return reply({version:3,scope,year,modules:results,updated_at:new Date().toISOString(),date_basis:scope==='communication'?'Cadastro SEMED; data do registro interno; envio/cadastro de lote':'Ocorrência em proteção/incidentes; cadastro em Busca Ativa; abertura em SAE'});
 }catch{return reply({error:'Não foi possível carregar os indicadores. Tente atualizar.'},503);}
 finally{if(local)await local.auth.signOut({scope:'local'}).catch(()=>{});}
});
