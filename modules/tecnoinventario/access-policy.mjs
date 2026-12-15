// Presentation guard only: the database independently checks fresh corporate grants.
export function inventoryViewAllowed(permissions,view){
 if(permissions?.view!==true)return false;
 if(!['dashboard','equipment','units','report','labels','check','catalog'].includes(view))return false;
 if(permissions.admin===true)return true;
 if(view==='dashboard'||view==='report')return true;
 return permissions.create===true&&['equipment','labels','check'].includes(view);
}
