// Pure, testable business calculations. Never grants access or joins people by name.
export async function readAllPages(factory,{size=500,maxPages=200}={}) {
 const rows=[];let offset=0;
 for(let page=0;page<maxPages;page++){
  const result=await factory().range(offset,offset+size-1);
  if(result.error)throw result.error;
  const batch=result.data||[];if(!batch.length)return rows;
  rows.push(...batch);offset+=batch.length;
 }
 throw new Error('Consulta excedeu o limite seguro. Refine os filtros.');
}
export function scopeLearning(data,unit='all'){
 const classes=data.classes.filter(x=>unit==='all'||x.unit_id===unit),ids=new Set(classes.map(x=>x.id));
 const assessments=data.assessments.filter(x=>unit==='all'||x.unit_id===unit||ids.has(x.class_id));
 const assessmentIds=new Set(assessments.map(x=>x.id));
 const sheets=data.sheets.filter(x=>assessmentIds.has(x.assessment_id)),sheetIds=new Set(sheets.map(x=>x.id));
 const latest=new Map();for(const row of data.results.filter(x=>sheetIds.has(x.sheet_id))){const old=latest.get(row.sheet_id);if(!old||String(row.finalized_at)>String(old.finalized_at))latest.set(row.sheet_id,row);}
 return {...data,classes,assessments,sheets,results:[...latest.values()],processings:(data.processings||[]).filter(x=>sheetIds.has(x.sheet_id)),studentCount:data.unitMetrics.filter(x=>unit==='all'||x.unit_id===unit).reduce((n,x)=>n+Number(x.student_count||0),0)};
}
export function financialSummary(budgets,entries){
 const sum=type=>entries.filter(x=>x.entry_type===type).reduce((n,x)=>n+Number(x.amount||0),0);
 const planned=budgets.reduce((n,x)=>n+Number(x.planned_amount||0),0),committed=sum('EMPENHO'),liquidated=sum('LIQUIDACAO'),paid=sum('PAGAMENTO');
 return {planned,committed,liquidated,paid,balance:planned-committed,payable:liquidated-paid,unknown:entries.filter(x=>!['EMPENHO','LIQUIDACAO','PAGAMENTO'].includes(x.entry_type)).length};
}
export function learningSummary(data){
 const values=data.results.map(x=>Number(x.percentage)).filter(Number.isFinite);
 const assessed=new Set(data.results.map(x=>x.sheet_id)),uniqueStudents=new Set(data.sheets.filter(x=>assessed.has(x.id)&&x.student_id).map(x=>x.student_id));
 return {closed:data.assessments.filter(x=>x.status==='CLOSED').length,average:values.length?values.reduce((n,x)=>n+x,0)/values.length:null,studentsWithResult:uniqueStudents.size,coverage:data.sheets.length?assessed.size/data.sheets.length*100:null,preparedStudents:new Set(data.sheets.map(x=>x.student_id).filter(Boolean)).size};
}
export const safeCsvCell=value=>{const text=String(value??'');return /^[\s]*[=+\-@\t\r]/.test(text)?`'${text}`:text;};
