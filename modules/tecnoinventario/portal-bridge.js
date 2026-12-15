import { getPortalClient, getPortalSession, getAccessContext, canAccess, portalSelectionUrl } from '/portal-runtime.js';
import { makePortalStore } from './portal-store.js';
import { inventoryViewAllowed } from './access-policy.mjs';

const app=document.querySelector('.app');
app.inert=true;
export const ready=(async()=>{
  const session=await getPortalSession();
  if(!session){location.replace(portalSelectionUrl(location.pathname+location.search));throw new Error('Entre no portal para acessar o inventário.');}
  const context=await getAccessContext(session,{force:true});
  if(!canAccess(context,'tecnoinventario')) throw new Error('Seu perfil não autoriza o TecnoInventário.');
  document.querySelector('#operatorName').textContent=context.user.full_name||'Usuário autenticado';
  const client=getPortalClient();
  client.auth.onAuthStateChange((event,next)=>{if(event==='SIGNED_OUT'||(next?.user?.id && next.user.id!==session.user.id)){app.inert=true;location.replace(portalSelectionUrl());}});
  return makePortalStore(client);
})();
ready.catch(error=>showFailure(error));
export async function requestPortal(path,method,body){return (await ready)(path,method,body);}
export function showFailure(error){
  app.inert=true;
  let panel=document.querySelector('#accessFailure');
  if(!panel){panel=document.createElement('section');panel.id='accessFailure';panel.className='access-failure';panel.setAttribute('role','alert');document.body.prepend(panel);}
  panel.replaceChildren();
  const title=document.createElement('h1');title.textContent='Acesso não concluído';
  const text=document.createElement('p');text.textContent=error?.message||'Não foi possível carregar o inventário.';
  const retry=document.createElement('button');retry.className='btn btn-primary';retry.textContent='Tentar novamente';retry.onclick=()=>location.reload();
  const back=document.createElement('a');back.className='btn';back.href=portalSelectionUrl();back.textContent='Voltar ao Portal';
  panel.append(title,text,retry,back);
}
export function applyPermissions(permissions){
  document.querySelectorAll('[data-view]').forEach(el=>{el.hidden=!inventoryViewAllowed(permissions,el.dataset.view);el.disabled=el.hidden;});
  const active=document.querySelector('.page-view.active');
  if(permissions?.view===true&&active&&!inventoryViewAllowed(permissions,active.id.replace('view-',''))){
    document.querySelectorAll('.page-view').forEach(el=>el.classList.toggle('active',el.id==='view-dashboard'));
    document.querySelectorAll('.nav [data-view]').forEach(el=>el.classList.toggle('active',el.dataset.view==='dashboard'));
    const crumb=document.querySelector('#crumbLabel');
    if(crumb.textContent!=='Dashboard')crumb.textContent='Dashboard';
  }
  // Rendering convenience only. Every request is independently authorized in the database.
  const rules={create:'[data-action="new-equipment"],#createLabelBatch,#generateLabels,#checkForm button[type="submit"]',edit:'[data-edit]',delete:'[data-delete]',export:'#backupExport,#exportCsv,#exportExcel,#exportDivergences,#printReport,#printLabels,#confirmLabelPrint',admin:'[data-action="new-unit"],[data-configure-unit]'};
  for(const [operation,selector] of Object.entries(rules)) document.querySelectorAll(selector).forEach(el=>{el.hidden=!permissions?.[operation];el.disabled=!permissions?.[operation];});
  document.querySelectorAll('[data-delete-label]').forEach(el=>{el.hidden=permissions?.admin!==true;el.disabled=permissions?.admin!==true;});
  if(permissions?.admin!==true)document.querySelectorAll('[data-admin-only]').forEach(el=>{el.hidden=true;el.disabled=true;});
  // Whole-server restore and school deletion are not valid portal operations.
  document.querySelectorAll('#backupImport,[data-delete-unit],[data-action="new-unit"],[data-configure-unit],#unitModal').forEach(el=>el.hidden=true);
}
