// Only metadata-derived counts leave the function. No subjects, bodies or identities.
import {dayKey} from './aggregate.js';
const terminal=new Set(['concluido','resolvido','arquivado','cancelado']);
export function aggregateCommunication(kind,rows,year,now=Date.now()){
 const months=new Map();let undated=0;
 for(const r of rows){const date=kind==='internal'?r.communication_date:kind==='batches'?(r.sent_at||r.created_at):r.created_at;const day=dayKey(date);if(!day){undated++;continue;}if(!day.startsWith(`${year}-`))continue;
  const month=Number(day.slice(5,7));if(month<1||month>12){undated++;continue;}
  const b=months.get(month)||{month,total:0,closed:0,overdue:0,acknowledgement:0,response:0,validation:0,pending:0,correction:0,responseHours:0,responseCount:0};b.total++;
  if(kind==='semed'){
   const closed=terminal.has(r.status);b.closed+=Number(closed);b.overdue+=Number(!closed&&!!r.due_at&&new Date(r.due_at).getTime()<now);
   b.acknowledgement+=Number(!closed&&r.requires_acknowledgement&&!(r.acknowledgements||[]).length);
   b.response+=Number(r.status==='aguardando_resposta');b.validation+=Number(r.status==='em_analise');
   const first=(r.messages||[]).filter(x=>x.created_by!==r.created_by).map(x=>x.created_at).filter(Boolean).sort()[0];const hours=(new Date(first)-new Date(r.created_at))/3600000;if(first&&Number.isFinite(hours)&&hours>=0){b.responseHours+=hours;b.responseCount++;}
  }else if(kind==='internal'){b.closed+=Number(terminal.has(r.status));b.pending+=Number(!!r.has_pending);b.correction+=Number(['correcao_solicitada','corrigida'].includes(r.validation_status));}
  else b.closed+=Number(r.status==='concluido');
  months.set(month,b);
 }
 return {status:'available',buckets:[...months.values()],undated};
}
export function mergeCommunication(a,b){const map=new Map((a.buckets||[]).map(x=>[x.month,x]));for(const row of b.buckets){const old=map.get(row.month)||{month:row.month};for(const [k,v]of Object.entries(row))if(k!=='month')old[k]=(old[k]||0)+v;map.set(row.month,old);}return {status:'available',buckets:[...map.values()],undated:(a.undated||0)+(b.undated||0)};}
