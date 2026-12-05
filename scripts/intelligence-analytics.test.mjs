import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {readAllPages,scopeLearning,financialSummary,learningSummary,safeCsvCell} from '../modules/inteligencia/analytics-core.js';
import {aggregateModule,mergeAggregates,dayKey} from '../supabase/functions/crei-decision-metrics/aggregate.js';
import {aggregateCommunication,mergeCommunication} from '../supabase/functions/crei-decision-metrics/communication.js';
import {decisionSummary,workflowDetailHtml} from '../modules/inteligencia/crei-decision-panel.js';
import {communicationPanelHtml} from '../modules/inteligencia/communication-panel.js';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
test('pagination respects a lower server cap and fails closed on incomplete pages',async()=>{
 const all=[1,2,3,4,5],calls=[];const rows=await readAllPages(()=>({range:async(start)=>{calls.push(start);return {data:all.slice(start,start+2)};}}));assert.deepEqual(rows,all);assert.deepEqual(calls,[0,2,4,5]);
 await assert.rejects(readAllPages(()=>({range:async()=>({error:Error('denied')})})),/denied/);
 await assert.rejects(readAllPages(()=>({range:async()=>({data:[1]})}),{maxPages:2}),/limite seguro/);
});
const data={classes:[{id:'c',unit_id:'u'}],unitMetrics:[{unit_id:'u',student_count:3}],assessments:[{id:'a',unit_id:'u',status:'CLOSED'}],sheets:[{id:'s',assessment_id:'a',student_id:'student'},{id:'old',assessment_id:'previous-year'}],results:[{sheet_id:'old',percentage:100},{sheet_id:'s',percentage:20,finalized_at:'2026-01-01'},{sheet_id:'s',percentage:80,finalized_at:'2026-01-02'}],processings:[{sheet_id:'old'},{sheet_id:'s',status:'REVIEW_REQUIRED'}]};
test('all-units results are restricted to selected assessments and last final result per sheet',()=>{
 const scoped=scopeLearning(data);assert.equal(scoped.sheets.length,1);assert.equal(scoped.results.length,1);assert.equal(scoped.results[0].percentage,80);assert.equal(scoped.processings.length,1);
 const stats=learningSummary(scoped);assert.equal(stats.closed,1);assert.equal(stats.average,80);assert.equal(stats.coverage,100);assert.equal(stats.studentsWithResult,1);
 assert.equal(scopeLearning(data,'other-unit').results.length,0);
});
test('financial stages are not added together or rated by spending',()=>{
 const s=financialSummary([{planned_amount:200}],['EMPENHO','LIQUIDACAO','PAGAMENTO'].map(entry_type=>({entry_type,amount:100})));
 assert.equal(s.paid,100);assert.equal(s.committed,100);assert.equal(s.liquidated,100);assert.equal(s.balance,100);assert.equal(s.payable,0);
 assert.equal(financialSummary([],[{entry_type:'unknown',amount:999}]).unknown,1);
});
test('active search keeps requests, linked attendances, actions and outcomes distinct',()=>{
 const row={unit_name:'Unit',created_at:'2026-02-01',workflow_status:'concluida',submitted_at:'2026-02-01T10:00:00Z',received_at:'2026-02-01T12:00:00Z',sae_case_id:'case',sae_action_count:4,sae_referral_count:1,events:[{event_type:'acao',occurred_at:'2026-02-01T13:00:00Z'}]};
 const source=aggregateModule('active_search',[row],2026),b=source.buckets[0];assert.equal(b.closed,1);assert.equal(b.linked,1);assert.equal(b.actions,4);assert.equal(b.firstActionHours,3);assert.equal(b.receiptHours,2);assert.equal(b.awaitingFirst,0);
 assert.equal(decisionSummary({modules:{active_search:source}}).outcomeBase,1);
});
test('drafts and legacy active-search records are not actionable outcomes',()=>{
 const source=aggregateModule('active_search',['legado','rascunho','enviada'].map(workflow_status=>({created_at:'2026-03-01',workflow_status})),2026);
 assert.equal(decisionSummary({modules:{active_search:source}}).outcomeBase,1);
});
test('SAE separates solved from closed without solution and sanitizes custom classifications',()=>{
 const rows=['solucionado','encerrado_sem_solucao','aberto'].map(status=>({opened_on:'2026-04-01',status,demand_type:'PRIVATE NAME',demand_origin:'judiciario',active_search_id:'link',notes:'SECRET'}));
 const source=aggregateModule('sae',rows,2026),b=source.buckets[0];assert.equal(b.closed,2);assert.equal(b.solved,1);assert.equal(b.unsolved,1);assert.equal(b.linked,3);
 assert.doesNotMatch(JSON.stringify(source),/PRIVATE NAME|SECRET|"link"/);assert.match(workflowDetailHtml(decisionSummary({modules:{sae:source}})),/Encerrados sem solução/);
});
test('aggregation merges pages without retaining narratives and rejects impossible dates',()=>{
 const a=aggregateModule('sae',[{opened_on:'2026-01-01',unit_name:'x',status:'aberto'}],2026),b=aggregateModule('sae',[{opened_on:'2026-01-02',unit_name:'x',status:'solucionado'}],2026);
 assert.equal(mergeAggregates(a,b).buckets[0].total,2);assert.equal(mergeAggregates(a,b).buckets[0].solved,1);assert.equal(dayKey('2026-02-30'),'');
});
test('communication metrics contain counts only, respect Sao Paulo year and do not sum batches',()=>{
 const source=aggregateCommunication('semed',[{created_at:'2027-01-01T01:00:00Z',status:'aguardando_resposta',subject:'SECRET',requires_acknowledgement:true,acknowledgements:[],due_at:'2026-12-31T00:00:00Z'}],2026,new Date('2027-01-02').getTime());
 assert.equal(source.buckets[0].total,1);assert.equal(source.buckets[0].response,1);assert.equal(source.buckets[0].overdue,1);assert.doesNotMatch(JSON.stringify(source),/SECRET/);
 assert.equal(mergeCommunication(source,source).buckets[0].total,2);
 assert.match(communicationPanelHtml({year:2026,modules:{semed:{status:'restricted'}}}),/Acesso restrito/);
});
test('gateway authenticates both sources without privileged keys and keeps errors separate',()=>{
 const code=read('supabase/functions/crei-decision-metrics/index.ts');assert.match(code,/auth.getUser\(token\)/);assert.match(code,/get_my_access_context/);assert.match(code,/profile\.sae_reports/);assert.match(code,/m.code==='comunicacao'&&m.permissions\?\.view/);assert.match(code,/status:'unavailable'/);assert.doesNotMatch(code,/SUPABASE_SERVICE_ROLE_KEY|\.from\('sae_people'\)/);
});
test('dashboard uses availability, lazy groups and matching yearly joins, not silent zero fallbacks',()=>{
 const app=read('modules/inteligencia/app.js');assert.doesNotMatch(app,/async function safeQuery|FINALIZADA|strategyMatrix\(/);assert.match(app,/loadedGroups/);assert.match(app,/eq\('sheet.assessment.year',year\)/);assert.match(app,/Qualidade e Fontes/);assert.match(app,/Abrangência institucional/);assert.match(app,/mountCommunicationPanel/);assert.match(app,/scopeLearning\(state.data,state.unit\)/);
 assert.equal(safeCsvCell('=1+1'),"'=1+1");
});
test('identity continues behind top controls and is excluded from print',()=>{
 const css=read('modules/inteligencia/identity.css');assert.match(css,/identity-watermark.png/);assert.match(css,/pointer-events:none/);assert.match(css,/@media print/);assert.match(css,/background:transparent/);assert.match(css,/\.nav button.active/);
});
