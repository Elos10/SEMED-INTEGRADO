import { catalogKey, pendingModels, previewCatalogCsv, updateCatalog } from './catalogo.mjs';

const equal = (a,b) => JSON.stringify(a) === JSON.stringify(b);
const map = rows => new Map(rows.map(row => [row.id,row]));

// Translate the legacy view model to bounded, individually authorized commands.
// The server never accepts client label numbers, actor IDs or a replacement database.
export function inventoryOperations(previous, next) {
  const operations = [];
  const units = map(previous.units), equipment = map(previous.equipment), labels = map(previous.labels);
  if (next.units.length !== previous.units.length || next.units.some(u => !units.has(u.id) || units.get(u.id).name !== u.name)) {
    throw new Error('As unidades pertencem às Tabelas Compartilhadas do portal.');
  }
  for (const u of next.units) if (u.code !== units.get(u.id).code) throw new Error('O código compartilhado deve ser cadastrado pelo administrador em Tabelas Compartilhadas.');
  const changedLabels = next.labels.filter(l => !labels.has(l.id) || l.equipmentId !== labels.get(l.id).equipmentId);
  for (const l of previous.labels) if (!next.labels.some(item=>item.id===l.id)) {
    if (previous.permissions?.admin!==true) throw new Error('Exclusão de etiqueta restrita ao administrador.');
    if (l.equipmentId) throw new Error('Etiqueta vinculada não pode ser excluída.');
    operations.push({kind:'delete_label',id:l.id});
  }
  for (const e of next.equipment) {
    if (equal(e,equipment.get(e.id))) continue;
    const data = {...e};
    // Client allocators are only UI proposals. The DB allocates the definitive number.
    if (changedLabels.some(l => l.equipmentId===e.id && l.number===e.tag)) data.tag='';
    operations.push({kind:'equipment',id:e.id,data});
  }
  for (const e of previous.equipment) if (!next.equipment.some(item=>item.id===e.id)) operations.push({kind:'archive',id:e.id});
  for (const l of changedLabels) {
    if (labels.has(l.id)) {
      if (labels.get(l.id).equipmentId) throw new Error('Uma etiqueta vinculada não pode ser reassociada.');
      operations.push({kind:'bind_label',id:l.id,equipmentId:l.equipmentId});
    } else {
      const unit = next.units.find(u=>u.id===l.unitId || u.code===l.unitCode);
      if (!unit || !/^\d{3}$/.test(unit.code) || unit.code==='000') throw new Error('Solicite ao administrador o código compartilhado de três dígitos em Tabelas Compartilhadas.');
      operations.push({kind:'label',id:l.id,unitId:unit.id,year:Number(l.year),equipmentId:l.equipmentId,batchId:l.batchId});
    }
  }
  return operations;
}

export function makePortalStore(client) {
  let current;
  async function snapshot() {
    const {data,error}=await client.rpc('tecno_inventory');
    if(error) throw error;
    current=hydrate(data);
    return structuredClone(current);
  }
  function hydrate(data) {
    const value={...data,publicUrl:location.origin+'/modules/tecnoinventario/'};
    value.pendingModels=value.canManageCatalog?pendingModels(value):[];
    return value;
  }
  async function mutate(operations,revision) {
    if(!operations.length) return structuredClone(current);
    const {data,error}=await client.rpc('tecno_mutate',{p_revision:revision,p_operations:operations});
    if(error) {
      if(error.code==='23505') throw new Error('Código, patrimônio ou etiqueta já cadastrado. Atualize a consulta.');
      if(error.code==='40001') throw new Error('Os dados mudaram em outro dispositivo. Recarregue a página antes de repetir a operação.');
      throw error;
    }
    current=hydrate(data);
    return structuredClone(current);
  }
  return async function request(path,method='GET',body) {
    if(path==='/api/inventory' && method==='GET') return snapshot();
    if(!current) throw new Error('Carregue o inventário antes de continuar.');
    if(body?.revision!==current.revision) throw new Error('Recarregue a consulta antes de continuar.');
    if(path==='/api/inventory' && method==='PUT') {
      if(body.restore) throw new Error('Restauração integral desativada: a importação deve preservar unidades e histórico central.');
      return mutate(inventoryOperations(current,body),body.revision);
    }
    if(path==='/api/checks' && method==='POST') return mutate([{...body,kind:'check'}],body.revision);
    if(path.startsWith('/api/catalog') && !current.canManageCatalog) throw new Error('Catálogo restrito à administração.');
    if(path==='/api/catalog/preview') return previewCatalogCsv(current,body.csv);
    if(path==='/api/catalog') {
      const next=updateCatalog(current,body);
      const oldCatalog=new Map(current.catalog.map(row=>[catalogKey(row),row]));
      const operations=next.catalog.filter(row=>!equal(row,oldCatalog.get(catalogKey(row)))).map(data=>({kind:'catalog',data}));
      operations.push(...inventoryOperations(current,next));
      return mutate(operations,body.revision);
    }
    throw new Error('Operação indisponível.');
  };
}
