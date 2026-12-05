export const modules=['protected','incidents','active_search','sae'];
export function dayKey(value){
 if(!value)return '';if(/^\d{4}-\d{2}-\d{2}$/.test(value)){const d=new Date(value+'T12:00:00Z');return Number.isFinite(d.getTime())&&d.toISOString().slice(0,10)===value?value:'';}
 const d=new Date(value);if(Number.isNaN(d.getTime()))return '';
 const p=Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(d).map(x=>[x.type,x.value]));return `${p.year}-${p.month}-${p.day}`;
}
export function aggregateModule(module,rows,year){
 const buckets=new Map();let undated=0;
 for(const r of rows){
  const day=dayKey(module==='sae'?r.opened_on:module==='active_search'?r.created_at:r.occurred_at||r.created_at);
  if(!day){undated++;continue;}if(!day.startsWith(`${year}-`))continue;
  const month=Number(day.slice(5,7)),unit=String(r.unit_name||r.reporting_unit||'').trim()||'Unidade não informada',key=JSON.stringify([month,unit]);
  const tracked=module==='active_search'&&Object.hasOwn(r,'workflow_status');
  const b=buckets.get(key)||{month,unit,total:0,closed:module==='active_search'&&!tracked?null:0,critical:0,absences:0,certified:0,solved:0,unsolved:0,sent:0,linked:0,awaitingFirst:0,actions:0,referrals:0,waitingUnit:0,waitingExternal:0,receiptHours:0,receiptCount:0,firstActionHours:0,firstActionCount:0,stale:0,statuses:{},origins:{},demandTypes:{}};
  b.total++;
  const status=module==='active_search'?r.workflow_status:r.status;
  if(b.closed!==null&&({protected:['concluida','arquivada'],incidents:['resolvido','encerrado','reclassificado_protegido'],sae:['solucionado','encerrado_sem_solucao'],active_search:['concluida']}[module]||[]).includes(status))b.closed++;
  if(module==='sae'){b.solved+=Number(status==='solucionado');b.unsolved+=Number(status==='encerrado_sem_solucao');b.linked+=Number(!!r.active_search_id);if(['rede','externa','judiciario'].includes(r.demand_origin))b.origins[r.demand_origin]=(b.origins[r.demand_origin]||0)+1;const kind=['Busca Ativa','Atendimento Social','SIPIA','NEVAS','Direitos Violados','Poder Judiciário','Conselho Tutelar','Política de Proteção às Mulheres','Comportamento','Protocolo de Vagas','Jurídico SEMED','CAPSIJ'].includes(r.demand_type)?r.demand_type:'Outro/não mapeado';b.demandTypes[kind]=(b.demandTypes[kind]||0)+1;}
  const known=['recebida','triagem','risco_imediato','encaminhada','acompanhamento','aguardando_externo','concluida','arquivada','registrado','resolvido','encerrado','reclassificado_protegido','aberto','em_analise','em_acompanhamento','aguardando_retorno','aguardando_familia','solucionado','encerrado_sem_solucao','legado','rascunho','enviada','aguardando_unidade'];
  const statusKey=known.includes(status)?status:'outro';b.statuses[statusKey]=(b.statuses[statusKey]||0)+1;
  const updated=dayKey(r.updated_at);if(updated&&Date.now()-new Date(updated+'T12:00:00Z').getTime()>30*86400000&&!['concluida','arquivada','resolvido','encerrado','reclassificado_protegido','solucionado','encerrado_sem_solucao','legado','rascunho'].includes(status))b.stale++;
  if(module==='protected'&&['alto','imediato'].includes(r.risk_level))b.critical++;
  if(module==='active_search'){
   b.absences+=Number(r.absence_count||0);b.certified+=Number(r.certified_absence_count||0);b.sent+=Number(!!r.submitted_at);b.linked+=Number(!!r.sae_case_id);b.actions+=Number(r.sae_action_count||0);b.referrals+=Number(r.sae_referral_count||0);b.waitingUnit+=Number(status==='aguardando_unidade');b.waitingExternal+=Number(status==='aguardando_externo');
   const first=(r.events||[]).filter(e=>['acao','devolutiva','encaminhamento','conclusao'].includes(e.event_type)&&e.occurred_at).map(e=>e.occurred_at).sort()[0];
   b.awaitingFirst+=Number(!!r.submitted_at&&!first&&status!=='concluida');
   for(const [value,total,count] of [[r.received_at,'receiptHours','receiptCount'],[first,'firstActionHours','firstActionCount']]){const hours=(new Date(value)-new Date(r.submitted_at))/3600000;if(value&&r.submitted_at&&Number.isFinite(hours)&&hours>=0){b[total]+=hours;b[count]++;}}
  }
  buckets.set(key,b);
 }
 return {status:'available',buckets:[...buckets.values()],undated};
}
export function mergeAggregates(left,right){
 const map=new Map((left.buckets||[]).map(b=>[JSON.stringify([b.month,b.unit]),structuredClone(b)]));
 for(const b of right.buckets||[]){const key=JSON.stringify([b.month,b.unit]),old=map.get(key);if(!old){map.set(key,structuredClone(b));continue;}for(const [field,value]of Object.entries(b)){if(['month','unit'].includes(field))continue;if(value&&typeof value==='object'){old[field]||={};for(const [k,n]of Object.entries(value))old[field][k]=(old[field][k]||0)+n;}else if(typeof value==='number')old[field]=(old[field]||0)+value;}}
 return {status:'available',buckets:[...map.values()],undated:(left.undated||0)+(right.undated||0)};
}
