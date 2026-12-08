export function installResponsiveNavigation(){
 const install=()=>{
  const app=document.body.dataset.portalApp;
  if(!['inteligencia','monitor'].includes(app))return;
  const sidebar=document.querySelector('.shell>.sidebar'),nav=sidebar?.querySelector('.nav');
  if(!nav||sidebar.querySelector('.responsive-nav-toggle'))return;
  if(app==='monitor'){
   const closeButton=document.createElement('button');closeButton.type='button';closeButton.className='responsive-nav-toggle';closeButton.textContent='Fechar menu ×';
   closeButton.setAttribute('aria-label','Fechar menu de opções');
   const closeMonitor=()=>{sidebar.classList.remove('open');document.querySelector('.mobile-menu')?.focus();};
   closeButton.addEventListener('click',closeMonitor);
   sidebar.addEventListener('keydown',event=>{if(event.key==='Escape')closeMonitor();});
   sidebar.prepend(closeButton);document.querySelector('.mobile-menu')?.setAttribute('aria-label','Abrir menu de opções');return;
  }
  nav.id='intelligence-mobile-navigation';
  const toggle=document.createElement('button');toggle.type='button';toggle.className='responsive-nav-toggle';toggle.textContent='Menu de opções';
  toggle.setAttribute('aria-controls',nav.id);toggle.setAttribute('aria-expanded','false');
  const close=()=>{sidebar.classList.remove('responsive-nav-open');toggle.setAttribute('aria-expanded','false');};
  toggle.addEventListener('click',()=>{const open=sidebar.classList.toggle('responsive-nav-open');toggle.setAttribute('aria-expanded',String(open));});
  nav.addEventListener('click',event=>{if(event.target.closest('button'))close();});
  sidebar.addEventListener('keydown',event=>{if(event.key==='Escape'){close();toggle.focus();}});
  nav.before(toggle);
 };
 install();new MutationObserver(install).observe(document.body,{childList:true,subtree:true});
}
