import { mountCreiDecisionPanel } from "./crei-decision-panel.js?v=20261204-3";
import { mountCommunicationPanel } from "./communication-panel.js?v=20261204-1";
import { readAllPages,scopeLearning,financialSummary,learningSummary,safeCsvCell } from "./analytics-core.js?v=20261204-1";
import { semedUi } from "/shared-runtime.js";
import { mountStudentDossier } from "./student-dossier.js?v=20261123-list-4";

const access = await window.SEMED_MODULE_ACCESS;
if (!access) throw new Error("Acesso gerencial não autorizado.");

const { supabase, context, session } = access;
const canConsultStudent = context.portal_admin || context.profiles?.some(p => p.code === "ADMIN_GERAL") || context.modules?.some(m => m.code === "prontuario" && m.permissions?.view);
const state = { unit: "all", year: String(new Date().getFullYear()), view: "executive", data: null, decisions: [], sources: { communication: null }, loadingSource: "" };
let loadRevision=0,loadedYear='',loadedGroups=new Set();
state.health={};state.updatedAt=null;

const icons = {
  executive: '<svg viewBox="0 0 24 24"><path d="M4 19V9m5 10V5m5 14v-7m5 7V3"/></svg>',
  alerts: '<svg viewBox="0 0 24 24"><path d="M12 3 2.8 19h18.4L12 3Z"/><path d="M12 9v4m0 3h.01"/></svg>',
  learning: '<svg viewBox="0 0 24 24"><path d="M3 6.5 12 3l9 3.5-9 3.7L3 6.5Z"/><path d="M6 9v5c3 2.4 9 2.4 12 0V9"/></svg>',
  communication: '<svg viewBox="0 0 24 24"><path d="M4 4h16v12H9l-5 4V4Z"/></svg>',
  risks: '<svg viewBox="0 0 24 24"><path d="M12 3 4 6v6c0 5 3.4 8 8 9 4.6-1 8-4 8-9V6l-8-3Z"/><path d="M12 8v5m0 3h.01"/></svg>',
  strategy: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/><path d="m14 10 6-6"/></svg>',
  decisions: '<svg viewBox="0 0 24 24"><path d="M6 3h12v18H6z"/><path d="M9 8h6m-6 4h6m-6 4h4"/></svg>',
  student: '<svg viewBox="0 0 24 24"><circle cx="12" cy="7" r="4"/><path d="M4 21v-3a8 8 0 0 1 16 0v3M9 17h6m-3-3v6"/></svg>',
};

const fmt = new Intl.NumberFormat("pt-BR");
const money = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const date = (value) => value ? new Date(`${String(value).slice(0, 10)}T12:00:00`).toLocaleDateString("pt-BR") : "—";
const esc = (value) => String(value ?? "").replace(/[&<>'"]/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "'": "&#39;", '"': "&quot;" })[char]);
const profileName = context?.user?.full_name || session.user.email;

document.querySelector("#app").innerHTML = `
  <div class="shell">
    <aside class="sidebar">
      <div class="brand"><span class="brand-mark">◎</span><div><strong>SEMED Integra</strong><span>Inteligência Gerencial</span></div></div>
      <nav class="nav" aria-label="Relatórios de gestão">
        ${[["executive","Visão Geral"],["alerts","Alertas e Prioridades"],["decisions","Agenda de Decisões"],["quality","Qualidade e Fontes"]].map(([id,label], index) => `<button type="button" data-view="${id}" class="${index === 0 ? "active" : ""}">${icons[id]||icons.alerts}<span>${label}</span></button>`).join("")}
      </nav>
      <div class="sidebar-note"><strong>${esc(profileName)}</strong><br>Indicadores respeitam seu perfil e o alcance autorizado em cada sistema.</div>
    </aside>
    <main class="main">
      <header class="topbar"><div><h1>Central de Inteligência Gerencial</h1><p>Informação confiável para orientar decisões da Secretaria de Educação</p></div><div class="top-actions"><span class="status-live">Dados atualizados</span><button class="icon-button" type="button" data-refresh>Atualizar</button><button class="icon-button" type="button" data-print>Imprimir</button></div></header>
      <section class="content"><div class="content-inner"><nav class="system-switcher" aria-label="Selecionar sistema">${[["executive","Visão Geral","Indicadores integrados"],["learning","Avaliações","Aprendizagem e participação"],["strategy","Monitoramento","Metas, prazos e recursos"],["communication","Comunicação","Informações institucionais"],["risks","CREI/SAE","Proteção e acompanhamento"]].map(([id,label,detail]) => `<button type="button" data-system-view="${id}" aria-pressed="${id === "executive"}" class="${id === "executive" ? "active" : ""}">${icons[id]}<span><strong>${label}</strong><small>${detail}</small></span><i aria-hidden="true">→</i></button>`).join("")}</nav><div id="notice"></div><div id="views"></div></div></section>
    </main>
  </div>`;

document.querySelectorAll("[data-view]").forEach((button) => button.addEventListener("click", () => selectView(button.dataset.view)));
if (canConsultStudent) {
  const button = document.createElement("button");
  button.type = "button"; button.dataset.view = "student";
  button.innerHTML = `${icons.student}<span>Consulta Integrada do Aluno</span>`;
  button.addEventListener("click", () => selectView("student"));
  document.querySelector(".sidebar .nav").append(button);
}
document.querySelectorAll("[data-system-view]").forEach((button) => button.addEventListener("click", () => selectView(button.dataset.systemView)));
document.querySelector("[data-refresh]").addEventListener("click", async () => { if(['risks','communication'].includes(state.view)){const node=document.querySelector(`.view[data-view="${state.view}"]`);delete node.dataset.initialized;await loadSystemSource(state.view);}else await load(true); });
document.querySelector("[data-print]").addEventListener("click", () => { if (state.view !== "student") window.print(); });

async function selectView(id, loadSource = true) {
  if (id === "student" && !canConsultStudent) return;
  state.view = id;
  if (loadSource && !['student','risks','communication'].includes(id)) await load();
  if(id!=='student'&&!document.querySelector(`.view[data-view="${id}"]`)){if(!state.data)state.data={units:[],unitMetrics:[],classes:[],assessments:[],sheets:[],results:[],processings:[],records:[],budgets:[],entries:[]};render();}
  document.querySelector("[data-print]").hidden = id === "student";
  document.querySelectorAll("[data-view]").forEach((button) => button.classList.toggle("active", button.dataset.view === id));
  document.querySelectorAll("[data-system-view]").forEach((button) => { const active = button.dataset.systemView === id; button.classList.toggle("active", active); button.setAttribute("aria-pressed", String(active)); });
  document.querySelectorAll(".view").forEach((view) => { view.hidden = view.dataset.view !== id; });
  if (['risks','communication'].includes(id)) await loadSystemSource(id);
}

async function loadSystemSource(view) {
 if(!['risks','communication'].includes(view))return;
 const node=document.querySelector(`.view[data-view="${view}"]`);
 if(node&&!node.dataset.initialized){node.dataset.initialized="true";(view==='risks'?mountCreiDecisionPanel:mountCommunicationPanel)(node,{supabase});}
}

async function load(showNotice=false) {
 const revision=++loadRevision,year=Number(state.year);
 if(loadedYear!==state.year){loadedYear=state.year;loadedGroups=new Set();state.health={};state.data=null;}
 if(!state.data)state.data={units:[],unitMetrics:[],classes:[],assessments:[],sheets:[],results:[],processings:[],records:[],budgets:[],entries:[]};
 const groups=state.view==='learning'?['base','learning']:state.view==='strategy'?['base','strategy','decisions']:state.view==='decisions'?['decisions']:['base','learning','strategy','decisions'];
 const needed=groups.filter(g=>showNotice||!loadedGroups.has(g));
 if(!needed.length){render();return;}
 document.querySelector('.status-live').textContent='Atualizando…';
 const definitions={
  base:{units:()=>supabase.from('avalia_educational_units').select('id,name,active').order('id'),unitMetrics:()=>supabase.from('semed_intelligence_unit_metrics').select('unit_id,unit_name,unit_active,school_year,class_count,student_count').eq('school_year',year).order('unit_id')},
  learning:{classes:()=>supabase.from('avalia_school_classes').select('id,unit_id,school_year,grade,time_mode').eq('school_year',year).order('id'),assessments:()=>supabase.from('avalia_assessments').select('id,unit_id,class_id,number,year,grade,subject,time_mode,assessment_date,status').eq('year',year).order('id'),sheets:()=>supabase.from('avalia_answer_sheets').select('id,assessment_id,student_id,created_at,assessment:avalia_assessments!inner(year)').eq('assessment.year',year).order('id'),results:()=>supabase.from('avalia_results').select('id,sheet_id,percentage,score,finalized_at,sheet:avalia_answer_sheets!inner(assessment:avalia_assessments!inner(year))').eq('sheet.assessment.year',year).order('id'),processings:()=>supabase.from('avalia_reading_processings').select('id,sheet_id,status,sheet:avalia_answer_sheets!inner(assessment:avalia_assessments!inner(year))').eq('sheet.assessment.year',year).order('id')},
  strategy:{records:()=>supabase.from('monitor_records').select('collection,id,data,active,updated_at').eq('active',true).order('collection').order('id'),budgets:()=>supabase.from('monitor_financial_annual_budgets').select('id,planned_amount,fiscal_year,active').eq('fiscal_year',year).eq('active',true).order('id'),entries:()=>supabase.from('monitor_financial_entries').select('id,amount,entry_type,fiscal_year,active,occurred_on').eq('fiscal_year',year).eq('active',true).order('id')},
  decisions:{decisions:()=>supabase.from('semed_management_decisions').select('*').order('id')}
 };
 await Promise.all(needed.flatMap(group=>Object.entries(definitions[group]).map(async([key,factory])=>{
  const started=performance.now();try{const rows=await readAllPages(factory);if(revision!==loadRevision)return;if(key==='decisions')state.decisions=rows;else state.data[key]=rows;state.health[key]={status:'available',rows:rows.length,duration:Math.round(performance.now()-started)};}
  catch{if(revision!==loadRevision)return;if(key==='decisions')state.decisions=[];else state.data[key]=[];state.health[key]={status:'unavailable',duration:Math.round(performance.now()-started)};}
 })));
 if(revision!==loadRevision)return;needed.forEach(g=>loadedGroups.add(g));state.updatedAt=new Date();render();
 const failed=Object.values(state.health).filter(x=>x.status!=='available').length;
 document.querySelector('.status-live').textContent=failed?'Consulta parcial':'Fontes consultadas';
 if(showNotice)notify(failed?'Consulta parcial: fontes indisponíveis não representam zero.':'Indicadores atualizados no alcance autorizado.',!!failed);
}
function filtered(){return scopeLearning(state.data,state.unit);}
function available(...keys){return keys.every(key=>state.health[key]?.status==='available');}
function measured(value,...keys){return available(...keys)?value:'Não disponível';}
function healthHtml(){return '<article class="panel"><h3>Qualidade e disponibilidade das fontes</h3><p>Disponível significa consulta concluída no alcance autorizado; não certifica completude do cadastro. Atualização: '+(state.updatedAt?.toLocaleString('pt-BR')||'não consultada')+'</p><div class="table-wrap"><table><thead><tr><th>Fonte</th><th>Situação</th><th>Linhas retornadas</th><th>Tempo</th></tr></thead><tbody>'+Object.entries(state.health).map(([key,h])=>'<tr><td>'+esc(key)+'</td><td>'+(h.status==='available'?'Disponível':'Indisponível')+'</td><td>'+(h.status==='available'?fmt.format(h.rows):'—')+'</td><td>'+h.duration+' ms</td></tr>').join('')+'</tbody></table></div><p>As fontes CREI/SAE e Comunicação são consultadas ao abrir cada contexto e apresentam disponibilidade própria. Comparações devem usar o mesmo período e a mesma base.</p></article>';}

function render() {
  const d = filtered();
  const communication = state.sources.communication;
  const selectedUnitName = state.unit === "all" ? "" : state.data.units.find((item) => item.id === state.unit)?.name || "";
  const protectedCases = (communication?.protectedCases || []).filter((item) => inSelectedYear(item.occurred_at || item.created_at) && (!selectedUnitName || sameText(item.unit_name, selectedUnitName)));
  const incidents = (communication?.incidents || []).filter((item) => inSelectedYear(item.occurred_at || item.created_at) && (!selectedUnitName || sameText(item.reporting_unit, selectedUnitName)));
  const openProtected = protectedCases.filter((item) => !["concluida","arquivada"].includes(item.status));
  const criticalProtected = protectedCases.filter((item) => ["imediato","alto"].includes(item.risk_level));
  const openIncidents = incidents.filter((item) => !["resolvido","encerrado","reclassificado_protegido"].includes(item.status));
  const criticalIncidents = incidents.filter((item) => ["alto","emergencial"].includes(item.severity) || item.physical_risk);
  const directionRate = incidents.length ? incidents.filter((item) => item.direction_notified).length / incidents.length * 100 : 0;
  const familyRate = incidents.length ? incidents.filter((item) => item.family_contacted).length / incidents.length * 100 : 0;
  const activeUnits = state.data.units.filter((item) => item.active);
  const learning=learningSummary(d),completed=d.assessments.filter(item=>item.status==='CLOSED'),avg=learning.average;
  const openDecisions = state.decisions.filter((item) => !["concluida","cancelada"].includes(item.status));
  const overdue = openDecisions.filter((item) => item.due_date && new Date(`${item.due_date}T23:59:59`) < new Date());
  const planned = d.budgets.reduce((sum, item) => sum + Number(item.planned_amount || 0), 0);
  const finance=financialSummary(d.budgets,d.entries),executed=finance.paid;
  const execution = planned ? Math.min(999, executed / planned * 100) : 0;
  const assessmentsWithoutSheets = d.assessments.filter((assessment) => !d.sheets.some((sheet) => sheet.assessment_id === assessment.id));
  const alerts = [
    ...overdue.map((item) => ({ tone: "#be3b49", title: `Decisão vencida: ${item.title}`, detail: `${item.responsible_name || "Sem responsável"} · prazo ${date(item.due_date)}`, label: "Crítico" })),
    ...assessmentsWithoutSheets.slice(0, 5).map((item) => ({ tone: "#c56d08", title: `Avaliação sem folhas geradas: ${item.number || item.subject}`, detail: `${item.grade || "—"}º ano · ${date(item.assessment_date)}`, label: "Atenção" })),
    ...(available('budgets','entries') && finance.committed>planned ? [{ tone: "#be3b49", title: "Empenho acima do planejado", detail: "Conferir lançamentos e orçamento anual registrado.", label: "Atenção" }] : []),
  ];
  const unitStats = state.data.unitMetrics.filter(item=>state.unit==='all'||item.unit_id===state.unit).map((item) => ({ name: item.unit_name, students: Number(item.student_count || 0) })).sort((a,b) => b.students - a.students).slice(0, 8);
  const maxStudents = Math.max(1, ...unitStats.map((item) => item.students));
  const options = `<option value="all">Toda a rede</option>${activeUnits.map((unit) => `<option value="${unit.id}" ${state.unit === unit.id ? "selected" : ""}>${esc(unit.name)}</option>`).join("")}`;
  const filters = `<div class="filters"><label>Ano<select data-year>${[yearNow()-1,yearNow(),yearNow()+1].map((year) => `<option ${String(year)===state.year?"selected":""}>${year}</option>`).join("")}</select></label><label>Unidade<select data-unit>${options}</select></label></div>`;

  document.querySelector("#views").innerHTML = `${Object.values(state.health).some(h=>h.status!=='available')?'<p class="notice error">Consulta parcial: verifique Qualidade e Fontes. Indicadores dependentes não estão disponíveis.</p>':''}
    <section class="view" data-view="executive"><div class="intro"><div><h2>Painel Executivo da Educação</h2><p>Visão consolidada dos dados disponíveis para apoiar decisões, identificar prioridades e acompanhar resultados.</p></div>${filters}</div>
      <div class="metrics">${metric("Unidades ativas", measured(state.unit==='all'?activeUnits.length:activeUnits.filter(x=>x.id===state.unit).length,'units'), "Cadastro compartilhado da rede", "#3157b7")}${metric("Alunos ativos", measured(d.studentCount,'unitMetrics'), `${d.classes.length} turma(s) no recorte`, "#16845b")}${metric("Avaliações", measured(d.assessments.length,'assessments'), `${completed.length} concluída(s)`, "#7453c6")}${metric("Desempenho médio", !available('results','sheets','assessments')?'Não disponível':avg === null ? "Sem dados" : `${avg.toFixed(1)}%`, avg === null ? "Resultados ainda não processados" : `${d.results.length} resultado(s)`, "#c56d08")}</div>
      <div class="grid-2"><article class="panel"><div class="panel-head"><div><h3>Prioridades para decisão</h3><p>Questões que exigem acompanhamento gerencial.</p></div><span class="spacer badge ${alerts.length ? "amber" : "green"}">${alerts.length} alerta(s)</span></div>${available('decisions','assessments','sheets','budgets','entries')?priorityList(alerts):empty('Análise parcial: não é possível afirmar ausência de prioridades.')}</article>
      <aside class="panel"><div class="panel-head"><div><h3>Agenda de decisões</h3><p>Acompanhamento dos compromissos gerenciais.</p></div></div><div class="metrics" style="grid-template-columns:repeat(2,1fr)">${metric("Em aberto", measured(openDecisions.length,'decisions'), "decisões ativas", "#3157b7")}${metric("Vencidas", measured(overdue.length,'decisions'), "exigem providência", "#be3b49")}</div><div class="quick-links" style="margin-top:14px"><a href="#" data-go="decisions">Abrir Agenda de Decisões <span>→</span></a><a href="#" data-go="alerts">Ver todos os alertas <span>→</span></a></div></aside></div>
      <div class="grid-2"><article class="panel"><div class="panel-head"><div><h3>Alunos por unidade</h3><p>Maiores quantitativos no cadastro atual.</p></div></div>${!available('unitMetrics')?empty('Fonte de alunos indisponível; não significa ausência de matrículas.'):unitStats.length ? `<div class="bar-list">${unitStats.map((item)=>`<div class="bar-row"><span title="${esc(item.name)}">${esc(short(item.name,22))}</span><div class="bar-track"><div class="bar-fill" style="width:${item.students/maxStudents*100}%"></div></div><strong>${fmt.format(item.students)}</strong></div>`).join("")}</div>` : empty("Nenhum aluno disponível neste recorte.")}</article>
      <aside class="panel"><div class="panel-head"><div><h3>Execução estratégica</h3><p>Dados institucionais do Monitoramento, por exercício.</p></div></div>${!available('budgets','entries')?empty('Fonte financeira indisponível.'):planned ? `<strong style="font-size:28px;color:var(--navy)">${execution.toFixed(1)}%</strong><p style="color:var(--muted)">${money.format(executed)} pagos de ${money.format(planned)} planejados.</p><div class="bar-track"><div class="bar-fill" style="width:${Math.min(100,execution)}%"></div></div>` : empty("Ainda não há orçamento anual registrado para o período.")}</aside></div>
    </section>
    <section class="view" data-view="alerts" hidden><div class="intro"><div><h2>Alertas e Prioridades</h2><p>O que precisa de atenção, decisão ou encaminhamento agora.</p></div>${filters}</div><article class="panel">${available('decisions','assessments','sheets','budgets','entries')?priorityList(alerts,true):empty('Fontes indisponíveis; não é possível afirmar ausência de alertas.')}</article></section>
    <section class="view" data-view="learning" hidden><div class="intro"><div><h2>Desempenho e Equidade Educacional</h2><p>Acompanhe participação, evolução e diferenças entre unidades sem criar rankings simplistas.</p></div>${filters}</div><div class="metrics">${metric("Folhas geradas", measured(d.sheets.length,'sheets'), "participação preparada", "#3157b7")}${metric("Resultados processados", measured(d.results.length,'results'), "leituras finalizadas", "#16845b")}${metric("Média da rede", !available('results','sheets','assessments')?'Não disponível':avg === null ? "Sem dados" : `${avg.toFixed(1)}%`, "no recorte selecionado", "#7453c6")}${metric("Avaliações sem folhas", measured(assessmentsWithoutSheets.length,'assessments','sheets'), "requerem conferência", "#c56d08")}</div><article class="panel" style="margin-top:16px">${!available('results','sheets','assessments')?empty('Fonte indisponível; não se trata de ausência de resultados.'):d.results.length ? performanceTable(d) : empty("Os resultados ainda não foram processados. O painel será preenchido automaticamente quando a Gestão de Avaliações concluir as leituras.")}</article></section>
    <section class="view" data-view="communication" hidden></section>
    <section class="view crei-decision-panel" data-view="risks" hidden></section>
    <section class="view" data-view="strategy" hidden><div class="intro"><div><h2>Execução Estratégica</h2><p>Relação entre planejamento, execução física e aplicação dos recursos.</p></div>${filters}</div><p class="notice">Abrangência institucional no Monitoramento e na Agenda de Decisões; o filtro de unidade aplica-se aos indicadores escolares. Objetos refletem o cadastro atual, valores financeiros o exercício selecionado.</p><div class="metrics">${metric("Objetos monitorados", measured(countObjects(d.records),'records'), "registros estratégicos", "#3157b7")}${metric("Orçamento planejado", measured(money.format(planned),'budgets'), `exercício ${state.year}`, "#7453c6")}${metric("Pago", measured(money.format(executed),'entries'), `${execution.toFixed(1)}% do planejado`, "#16845b")}${metric("Decisões abertas", measured(openDecisions.length,'decisions'), `${overdue.length} vencida(s)`, "#c56d08")}</div><article class="panel" style="margin-top:16px"><div class="panel-head"><div><h3>Matriz de acompanhamento</h3><p>Estágios e saldos, sem dupla contagem da despesa.</p></div></div>${available('budgets','entries')?financialDetailHtml(finance):empty('Dados financeiros indisponíveis.')}</article></section>
    <section class="view" data-view="decisions" hidden><div class="intro"><div><h2>Agenda de Decisões</h2><p>Registre o problema, a evidência, a decisão, o responsável e a data de reavaliação.</p></div><div class="actions"><button class="secondary" data-export>Exportar CSV</button></div></div><article class="panel"><form class="decision-form" data-decision-form><div class="field"><label>Título da decisão<input name="title" required maxlength="160"></label></div><div class="field"><label>Origem<select name="source_module"><option>Portal</option><option>Gestão de Avaliações</option><option>Monitoramento</option><option>Comunicação</option><option>CREI/SAE</option></select></label></div><div class="field wide"><label>Problema analisado<textarea name="problem" required></textarea></label></div><div class="field wide"><label>Evidências utilizadas<textarea name="evidence" required></textarea></label></div><div class="field wide"><label>Decisão adotada<textarea name="decision" required></textarea></label></div><div class="field"><label>Responsável<input name="responsible_name" required></label></div><div class="field"><label>Prioridade<select name="priority"><option value="alta">Alta</option><option value="media" selected>Média</option><option value="baixa">Baixa</option></select></label></div><div class="field"><label>Prazo<input name="due_date" type="date" required></label></div><div class="field"><label>Data de reavaliação<input name="review_date" type="date"></label></div><div class="field wide actions"><button class="primary" type="submit">Registrar decisão</button></div></form></article><article class="panel" style="margin-top:16px"><div class="panel-head"><div><h3>Decisões registradas</h3><p>Histórico institucional e acompanhamento dos responsáveis.</p></div></div>${decisionTable()}</article></section>`;

  document.querySelector('.view[data-view="learning"]').insertAdjacentHTML('beforeend',`<article class="panel" style="margin-top:16px">${learningDetailHtml(d)}</article>`);
  document.querySelector('.view[data-view="strategy"]').insertAdjacentHTML('beforeend',`<article class="panel" style="margin-top:16px">${physicalDetailHtml(d.records)}</article>`);
  document.querySelector("#views").insertAdjacentHTML("beforeend",`<section class="view" data-view="quality" hidden><div class="intro"><h2>Qualidade e Fontes</h2></div>${healthHtml()}</section>`);
  bindFilters();
  if (canConsultStudent) {
    const section = document.createElement("section");
    section.className = "view"; section.dataset.view = "student"; section.hidden = true;
    document.querySelector("#views").append(section);
    mountStudentDossier(section, { supabase });
  }
  void selectView(state.view, false);
  document.querySelectorAll("[data-go]").forEach((link) => link.addEventListener("click", (event) => { event.preventDefault(); selectView(link.dataset.go); }));
  document.querySelector("[data-decision-form]")?.addEventListener("submit", saveDecision);
  document.querySelector("[data-export]")?.addEventListener("click", exportDecisions);
  document.querySelectorAll("[data-decision-status]").forEach((select) => select.addEventListener("change", updateDecision));
}

function yearNow(){ return new Date().getFullYear(); }
function inSelectedYear(value){ return !value || String(new Date(value).getFullYear()) === state.year; }
function sameText(left,right){ return String(left||"").trim().localeCompare(String(right||"").trim(),"pt-BR",{sensitivity:"base"})===0; }
function metric(label, value, detail, tone){ return `<article class="metric" style="--tone:${tone}"><span class="metric-label"><i></i>${label}</span><strong>${typeof value === "number" ? fmt.format(value) : esc(value)}</strong><small>${detail}</small></article>`; }
function financialDetailHtml(f){return `<p>Abrangência institucional: os lançamentos não possuem vínculo escolar validado para aplicar o filtro de unidade. Valores por exercício, sem somar os estágios da mesma despesa. Percentual pago não comprova entrega física.</p><div class="metrics">${[['Previsto',f.planned],['Empenhado',f.committed],['Liquidado',f.liquidated],['Pago',f.paid],['Saldo a empenhar',f.balance],['Saldo a pagar',f.payable]].map(([label,value])=>metric(label,money.format(value),'Exercício '+state.year,'#3157b7')).join('')}</div><p>${f.unknown} lançamento(s) com tipo não reconhecido. Sem classificação automática de desempenho por percentual financeiro.</p>`;}
function learningDetailHtml(d){
 if(!available('results','sheets','assessments'))return empty('Fontes de aprendizagem indisponíveis.');
 const s=learningSummary(d),sheetMap=new Map(d.sheets.map(x=>[x.id,x])),assessmentMap=new Map(d.assessments.map(x=>[x.id,x])),groups=new Map();
 for(const r of d.results){const a=assessmentMap.get(sheetMap.get(r.sheet_id)?.assessment_id);if(!a)continue;const key=JSON.stringify([a.grade,a.subject,a.number]);const row=groups.get(key)||{grade:a.grade,subject:a.subject,number:a.number,values:[]};if(Number.isFinite(Number(r.percentage)))row.values.push(Number(r.percentage));groups.set(key,row);}
 return `<div class="metrics">${metric('Alunos com resultado',s.studentsWithResult,'Alunos distintos no recorte','#3157b7')}${metric('Cobertura de correção',s.coverage===null?'Sem base':s.coverage.toFixed(1)+'%','Folhas com resultado / folhas geradas','#16845b')}${metric('Leituras em revisão',measured(d.processings.filter(x=>x.status==='REVIEW_REQUIRED').length,'processings'),'Processamentos, não alunos','#c56d08')}</div><h3>Comparação por avaliação, série e disciplina</h3><p>Resultados finais por folha. Comparação descritiva; não é evolução pareada do mesmo grupo de alunos.</p><div class="table-wrap"><table><thead><tr><th>Série</th><th>Disciplina</th><th>Avaliação</th><th>Resultados</th><th>Média</th></tr></thead><tbody>${[...groups.values()].sort((a,b)=>a.grade-b.grade||a.subject.localeCompare(b.subject)||a.number.localeCompare(b.number)).map(r=>`<tr><td>${r.grade}º</td><td>${esc(r.subject)}</td><td>${esc(r.number)}</td><td>${r.values.length}</td><td>${r.values.length?(r.values.reduce((a,b)=>a+b,0)/r.values.length).toFixed(1)+'%':'Sem base'}</td></tr>`).join('')||'<tr><td colspan="5">Sem resultados disponíveis.</td></tr>'}</tbody></table></div>`;
}
function physicalDetailHtml(records){if(!available('records'))return empty('Objetos indisponíveis.');const groups=new Map();for(const r of records.filter(x=>['objects','objetos'].includes(String(x.collection).toLowerCase()))){const o=r.data||{},program=String(o.strategicProgram||o.programCode||'OBJECTS'),g=groups.get(program)||{count:0,late:0,progress:0,progressCount:0};g.count++;const done=/conclu|cancelad/i.test(o.status||'');if(o.due&&!done&&new Date(o.due+'T23:59:59')<new Date())g.late++;const progress=Number(o.progress);if(Number.isFinite(progress)&&progress>=0&&progress<=100){g.progress+=progress;g.progressCount++;}groups.set(program,g);}return `<h3>Projetos e execução física</h3><p>Cadastro atual institucional, não filtrado por unidade nem por ano. Percentual informado no objeto, não certificação de entrega.</p><div class="table-wrap"><table><thead><tr><th>Programa</th><th>Objetos</th><th>Prazo vencido</th><th>Progresso médio informado</th></tr></thead><tbody>${[...groups].map(([name,g])=>`<tr><td>${esc(name)}</td><td>${g.count}</td><td>${g.late}</td><td>${g.progressCount?(g.progress/g.progressCount).toFixed(1)+'%':'Não informado'}</td></tr>`).join('')||'<tr><td colspan="4">Nenhum objeto disponível.</td></tr>'}</tbody></table></div>`;}
function empty(text){ return `<div class="empty">${esc(text)}</div>`; }
function short(value, max){ const text=String(value||""); return text.length>max?`${text.slice(0,max-1)}…`:text; }
function labelValue(value){ const labels={violencia_fisica:"Violência física",violencia_sexual:"Violência sexual",violencia_psicologica:"Violência psicológica",negligencia:"Negligência",ameaca:"Ameaça",discriminacao:"Discriminação",violencia_institucional:"Violência institucional",conflito_interpessoal:"Conflito interpessoal",indisciplina:"Indisciplina",agressao_verbal:"Agressão verbal",agressao_fisica:"Agressão física",discriminacao_intimidacao:"Discriminação ou intimidação",dano_patrimonio:"Dano ao patrimônio",acidente:"Acidente",alimentacao:"Alimentação",animal_dependencias:"Animal nas dependências",seguranca_unidade:"Segurança da unidade",transporte_escolar:"Transporte escolar",conduta_servidor:"Conduta de servidor",saude:"Saúde",imediato:"Imediato",alto:"Alto",moderado:"Moderado",acompanhamento:"Acompanhamento",aguardando:"Aguardando",votou:"Votou"}; const key=String(value||"não informado").toLowerCase(); return labels[key]||key.replaceAll("_"," ").replace(/^./,char=>char.toUpperCase()); }
function categoryTable(rows, key){ if(!rows.length)return empty("Ainda não há registros disponíveis neste recorte."); const counts=rows.reduce((map,item)=>map.set(item[key]||"não informado",(map.get(item[key]||"não informado")||0)+1),new Map()); const ordered=[...counts.entries()].sort((a,b)=>b[1]-a[1]); return `<div class="table-wrap"><table><thead><tr><th>Classificação</th><th>Quantidade</th><th>Participação</th></tr></thead><tbody>${ordered.map(([label,count])=>`<tr><td>${esc(labelValue(label))}</td><td>${fmt.format(count)}</td><td>${(count/rows.length*100).toFixed(1)}%</td></tr>`).join("")}</tbody></table></div>`; }
function sourceStatus(source, label){ if(!source)return `Carregando ${label}…`; if(!source.available)return "Fonte indisponível neste acesso"; return `Atualizado às ${source.updatedAt.toLocaleTimeString("pt-BR",{hour:"2-digit",minute:"2-digit"})}`; }
function sourceUnavailable(label,href){ return `<article class="panel"><div class="source-unavailable"><strong>Os indicadores de ${esc(label)} não estão disponíveis neste acesso.</strong><p>Isso pode ocorrer quando o sistema usa outra base de dados ou quando o seu perfil não possui permissão para consultar os registros consolidados.</p><a href="${href}">Abrir o sistema de origem <span>→</span></a></div></article>`; }
function priorityList(items, expanded=false){ if(!items.length) return empty("Nenhuma prioridade crítica foi identificada com os dados disponíveis."); return `<div class="priority-list">${items.slice(0,expanded?50:6).map((item)=>`<div class="priority"><span class="priority-dot" style="--priority:${item.tone}"></span><div><strong>${esc(item.title)}</strong><p>${esc(item.detail)}</p></div><span class="badge ${item.label === "Crítico" ? "red" : "amber"}">${item.label}</span></div>`).join("")}</div>`; }
function countObjects(records){ return records.filter((item)=>["objects","objetos"].includes(String(item.collection).toLowerCase())).length; }
function performanceTable(d){ const values=d.results.map((item)=>Number(item.percentage||0)); const ranges=[["Abaixo de 50%",values.filter(v=>v<50).length],["50% a 69,9%",values.filter(v=>v>=50&&v<70).length],["70% a 84,9%",values.filter(v=>v>=70&&v<85).length],["85% ou mais",values.filter(v=>v>=85).length]]; return `<div class="table-wrap"><table><thead><tr><th>Faixa de desempenho</th><th>Resultados</th><th>Participação</th></tr></thead><tbody>${ranges.map(([label,count])=>`<tr><td>${label}</td><td>${fmt.format(count)}</td><td>${values.length?(count/values.length*100).toFixed(1):"0,0"}%</td></tr>`).join("")}</tbody></table></div>`; }

function decisionTable(){ if(!state.decisions.length)return empty("Nenhuma decisão foi registrada. Use o formulário acima para iniciar a agenda gerencial."); return `<div class="table-wrap"><table><thead><tr><th>Decisão</th><th>Origem</th><th>Responsável</th><th>Prazo</th><th>Prioridade</th><th>Situação</th></tr></thead><tbody>${state.decisions.map((item)=>`<tr><td><strong>${esc(item.title)}</strong><br><small>${esc(short(item.decision,90))}</small></td><td>${esc(item.source_module)}</td><td>${esc(item.responsible_name)}</td><td>${date(item.due_date)}</td><td><span class="badge ${item.priority==="alta"?"red":item.priority==="media"?"amber":"blue"}">${esc(item.priority)}</span></td><td><select data-decision-status="${item.id}"><option value="aberta" ${item.status==="aberta"?"selected":""}>Aberta</option><option value="em_execucao" ${item.status==="em_execucao"?"selected":""}>Em execução</option><option value="concluida" ${item.status==="concluida"?"selected":""}>Concluída</option><option value="cancelada" ${item.status==="cancelada"?"selected":""}>Cancelada</option></select></td></tr>`).join("")}</tbody></table></div>`; }

function bindFilters(){ document.querySelectorAll("[data-year]").forEach((select)=>select.addEventListener("change",async()=>{state.year=select.value;await load();})); document.querySelectorAll("[data-unit]").forEach((select)=>select.addEventListener("change",()=>{state.unit=select.value;render();})); }
async function saveDecision(event){ event.preventDefault(); const form=event.currentTarget; const payload=Object.fromEntries(new FormData(form)); payload.created_by=session.user.id; const {error}=await supabase.from("semed_management_decisions").insert(payload); if(error){notify(`Não foi possível registrar: ${error.message}`,true);return;} form.reset(); notify("Decisão registrada com sucesso."); await load(); selectView("decisions"); }
async function updateDecision(event){ const id=event.currentTarget.dataset.decisionStatus; const {error}=await supabase.from("semed_management_decisions").update({status:event.currentTarget.value,updated_at:new Date().toISOString()}).eq("id",id); if(error)notify(`Não foi possível atualizar: ${error.message}`,true); else notify("Situação atualizada.",false,2000); }
function exportDecisions(){ const cols=["Título","Origem","Problema","Evidências","Decisão","Responsável","Prazo","Reavaliação","Prioridade","Situação"]; const rows=state.decisions.map((item)=>[item.title,item.source_module,item.problem,item.evidence,item.decision,item.responsible_name,item.due_date,item.review_date,item.priority,item.status]); const csv=[cols,...rows].map((row)=>row.map((value)=>`"${safeCsvCell(value).replaceAll('"','""')}"`).join(";")).join("\r\n"); const blob=new Blob(["\ufeff"+csv],{type:"text/csv;charset=utf-8"}); const url=URL.createObjectURL(blob); const a=document.createElement("a"); a.href=url;a.download=`agenda-decisoes-${new Date().toISOString().slice(0,10)}.csv`;a.click();URL.revokeObjectURL(url); }
function notify(message,error=false,timeout=4500){ const node=document.querySelector("#notice"); node.innerHTML=`<div class="notice ${error?"error":""}">${esc(message)}</div>`; if(timeout)setTimeout(()=>{node.innerHTML="";},timeout); }

try {
  if (new URLSearchParams(location.search).get("view") === "student" && canConsultStudent) {
    // An individual consultation does not need to download network-wide metrics.
    const section = document.createElement("section"); section.className = "view"; section.dataset.view = "student";
    document.querySelector("#views").append(section); mountStudentDossier(section, { supabase });
    await selectView("student");
  } else await load();
  semedUi.clear();
} catch (error) { semedUi.error(`Não foi possível carregar a Central de Inteligência: ${error.message}`, "/?select=1"); }
