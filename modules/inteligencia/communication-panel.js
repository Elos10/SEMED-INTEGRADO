const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;'}[c]));
const labels={semed:'Comunicação SEMED',internal:'Comunicação INTERNA',batches:'Lotes internos'};
export function communicationPanelHtml(data,month=''){
 const card=(label,value)=>`<article class="metric"><span>${label}</span><strong>${Number(value).toLocaleString('pt-BR')}</strong></article>`;
 return Object.entries(labels).map(([key,title])=>{
  const source=data.modules?.[key];if(source?.status!=='available')return `<article class="panel"><h3>${title}</h3><p>${source?.status==='restricted'?'Acesso restrito':'Fonte indisponível'} — nenhum zero presumido.</p></article>`;
  const totals={};for(const b of source.buckets||[])if(!month||b.month===Number(month))for(const[k,v]of Object.entries(b))if(k!=='month')totals[k]=(totals[k]||0)+v;
  const t=k=>totals[k]||0;
  return `<article class="panel"><h3>${title}</h3><div class="metrics">${card('Registros',t('total'))}${card('Concluídos',t('closed'))}${key==='semed'?card('Vencidas abertas',t('overdue'))+card('Ciência pendente',t('acknowledgement'))+card('Aguardando resposta',t('response'))+card('Para validar',t('validation')):key==='internal'?card('Com pendência',t('pending'))+card('Em correção',t('correction')):card('Em andamento',t('total')-t('closed'))}</div>${key==='semed'?`<p>Primeira resposta: ${t('responseCount')?(t('responseHours')/t('responseCount')).toFixed(1)+' horas em média ('+t('responseCount')+' registros com resposta)':'Sem base para cálculo'}. Ciência significa ao menos uma ciência registrada; não comprova ciência de todos os destinatários.</p>`:''}</article>`;
 }).join('')+`<p class="dossier-help">${esc(data.date_basis||'')} · Ano ${data.year} · Abrangência: registros visíveis ao seu usuário, sem filtro de unidade escolar. Lotes não são somados às informações que contêm. ${Object.values(data.modules||{}).reduce((n,s)=>n+(s.undated||0),0)} registros sem data válida.</p>`;
}
export function mountCommunicationPanel(node,{supabase}){
 let revision=0,data=null;node.innerHTML='<div class="intro"><h2>Comunicação e Prazos</h2></div><form class="filters"><label>Ano<input name="year" type="number" min="2000" max="2100" value="'+new Date().getFullYear()+'"></label><label>Mês<select name="month"><option value="">Ano completo</option>'+Array.from({length:12},(_,i)=>`<option value="${i+1}">${i+1}</option>`).join('')+'</select></label><button class="primary">Atualizar</button></form><p role="status"></p><div data-communication-output></div>';
 const form=node.querySelector('form'),status=node.querySelector('[role="status"]'),output=node.querySelector('[data-communication-output]');
 const render=()=>{if(data)output.innerHTML=communicationPanelHtml(data,form.elements.month.value);};
 async function load(){const current=++revision;data=null;output.innerHTML='';status.textContent='Carregando indicadores autorizados…';form.querySelector('button').disabled=true;
  try{const {data:auth,error}=await supabase.auth.getSession();if(error||!auth.session)throw Error('Entre novamente no portal.');const response=await fetch('/integrations/crei-decision-metrics',{method:'POST',cache:'no-store',headers:{Authorization:`Bearer ${auth.session.access_token}`,'X-Portal-Authorization':`Bearer ${auth.session.access_token}`,'Content-Type':'application/json'},body:JSON.stringify({scope:'communication',year:Number(form.elements.year.value)}),signal:AbortSignal.timeout(60000)});const result=await response.json();if(!response.ok)throw Error(result.error||'Fonte indisponível.');if(current!==revision)return;data=result;status.textContent='Consulta concluída em '+new Date(result.updated_at).toLocaleString('pt-BR')+'. Confira a disponibilidade de cada fonte.';render();}
  catch(e){if(current===revision)status.textContent='Não foi possível consultar: '+(e.message==='Failed to fetch'?'falha de conexão':e.message);}finally{if(current===revision)form.querySelector('button').disabled=false;}
 }
 form.onsubmit=e=>{e.preventDefault();void load();};form.elements.month.onchange=render;form.elements.year.onchange=()=>void load();void load();
}
