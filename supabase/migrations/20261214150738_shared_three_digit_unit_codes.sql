-- Administrator assigns 001..999; existing UUIDs and legacy aliases survive.
alter table public.avalia_educational_units add column legacy_codes text[] not null default '{}';
update public.avalia_educational_units u set legacy_codes=coalesce((
 select array_agg(distinct value) from (
  select nullif(u.code,'') value union select nullif(r.code,'') from public.semed_reference_catalogs r where r.catalog='EDUCATIONAL_UNIT' and r.source_id=u.id
  union select nullif(o.code,'') from public.semed_shared_options o join public.semed_reference_catalogs r on r.id=o.legacy_reference_id where r.catalog='EDUCATIONAL_UNIT' and r.source_id=u.id
 ) aliases where value is not null and value !~ '^[0-9]{3}$'
),'{}');
do $$ begin
 if exists(select 1 from public.tecno_unit_settings s join public.avalia_educational_units u on u.id=s.unit_id where s.detic_code is distinct from u.code) then
  raise exception 'Existem códigos DETIC divergentes. Confira a correspondência antes da migração.';
 end if;
 if exists(select 1 from public.avalia_educational_units where code='000') then raise exception 'O código 000 está reservado.'; end if;
end $$;
create unique index semed_unit_three_digit_code_unique on public.avalia_educational_units(code) where code ~ '^[0-9]{3}$';
create table private.semed_unit_code_registry (
 unit_id uuid primary key references public.avalia_educational_units(id),
 code text not null unique check(code ~ '^[0-9]{3}$' and code<>'000'),
 assigned_by uuid references auth.users(id), assigned_at timestamptz not null default now()
);
create index semed_unit_code_registry_actor_idx on private.semed_unit_code_registry(assigned_by);
insert into private.semed_unit_code_registry(unit_id,code) select id,code from public.avalia_educational_units where code ~ '^[0-9]{3}$';
alter table private.semed_unit_code_registry enable row level security;
create policy unit_codes_internal_only on private.semed_unit_code_registry for all to authenticated using(false) with check(false);
revoke all on private.semed_unit_code_registry from public,anon,authenticated;

create function private.semed_unit_code_admin() returns boolean language plpgsql stable security definer set search_path='' as $$
declare c jsonb; m jsonb;
begin
 if auth.uid() is null or coalesce((auth.jwt()->>'is_anonymous')::boolean,false) then return false; end if;
 c:=public.get_my_access_context();
 if c->'user'->>'id' is distinct from auth.uid()::text or c->'user'->>'active' is distinct from 'true' or coalesce((c->'user'->>'must_change_password')::boolean,false) then return false; end if;
 select value into m from jsonb_array_elements(c->'modules') where value->>'code'='cadastros';
 return coalesce((c->>'portal_admin')::boolean,false) or coalesce((m->'permissions'->>'admin')::boolean,false);
end $$;
revoke all on function private.semed_unit_code_admin() from public,anon;
grant execute on function private.semed_unit_code_admin() to authenticated;

-- A shared-catalog administrator does not need an Avaliações profile to assign a code.
alter policy avalia_units_read on public.avalia_educational_units using(organization_id=(select private.avalia_current_organization_id()) or (select private.semed_unit_code_admin()));
alter policy avalia_units_insert on public.avalia_educational_units with check((organization_id=(select private.avalia_current_organization_id()) and ((select private.semed_can_module('avaliacoes','create')) or (select private.semed_can_module('cadastros','create')))) or (select private.semed_unit_code_admin()));
alter policy avalia_units_update on public.avalia_educational_units using((organization_id=(select private.avalia_current_organization_id()) and ((select private.semed_can_module('avaliacoes','edit')) or (select private.semed_can_module('cadastros','edit')))) or (select private.semed_unit_code_admin())) with check((organization_id=(select private.avalia_current_organization_id()) and ((select private.semed_can_module('avaliacoes','edit')) or (select private.semed_can_module('cadastros','edit')))) or (select private.semed_unit_code_admin()));

create function private.guard_semed_unit_code() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if tg_op='UPDATE' and (new.id is distinct from old.id or new.organization_id is distinct from old.organization_id) then raise exception 'A identidade interna da unidade deve ser preservada.' using errcode='22023'; end if;
 if tg_op='INSERT' or new.code is distinct from old.code then
  if not private.semed_unit_code_admin() then raise exception 'Somente o administrador pode cadastrar o código compartilhado da unidade.' using errcode='42501'; end if;
  if new.code is null or new.code !~ '^[0-9]{3}$' or new.code='000' then raise exception 'Informe exatamente três dígitos entre 001 e 999.' using errcode='22023'; end if;
  if tg_op='UPDATE' and exists(select 1 from private.semed_unit_code_registry where unit_id=old.id) then raise exception 'Código já atribuído: alteração bloqueada para preservar as integrações e o histórico.' using errcode='22023'; end if;
 end if;
 if tg_op='UPDATE' then new.legacy_codes:=old.legacy_codes; else new.legacy_codes:='{}'; end if;
 return new;
end $$;
revoke all on function private.guard_semed_unit_code() from public,anon,authenticated;
create trigger semed_unit_code_guard before insert or update on public.avalia_educational_units for each row execute function private.guard_semed_unit_code();

-- Existing sync must update by stable reference ID, not create another option on code change.
create or replace function private.sync_reference_to_shared_option() returns trigger language plpgsql security definer set search_path='' as $$
declare target_table uuid;
begin
 select id into target_table from public.semed_shared_tables where code=new.catalog;
 if target_table is null then return new; end if;
 update public.semed_shared_options set code=new.code,label=new.label,sort_order=new.sort_order,active=new.active,
  metadata=metadata||jsonb_build_object('source','semed_reference_catalogs')||case when new.catalog='EDUCATIONAL_UNIT' then jsonb_build_object('legacy_codes',coalesce(new.metadata->'legacy_codes','[]'::jsonb),'shared_unit_code',new.metadata->'shared_unit_code') else '{}'::jsonb end,
  updated_at=now() where table_id=target_table and legacy_reference_id=new.id;
 if found then return new; end if;
 insert into public.semed_shared_options(table_id,code,label,sort_order,active,legacy_reference_id,metadata,updated_at)
 values(target_table,new.code,new.label,new.sort_order,new.active,new.id,jsonb_build_object('source','semed_reference_catalogs')||case when new.catalog='EDUCATIONAL_UNIT' then jsonb_build_object('legacy_codes',coalesce(new.metadata->'legacy_codes','[]'::jsonb),'shared_unit_code',new.metadata->'shared_unit_code') else '{}'::jsonb end,now())
 on conflict(table_id,code) do update set label=excluded.label,sort_order=excluded.sort_order,active=excluded.active,legacy_reference_id=excluded.legacy_reference_id,updated_at=now();
 return new;
end $$;
create or replace function private.sync_semed_reference_unit() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if tg_op='DELETE' then
  update public.semed_reference_catalogs set active=false,updated_at=now() where catalog='EDUCATIONAL_UNIT' and source_id=old.id;
  return old;
 end if;
 insert into public.semed_reference_catalogs(id,catalog,code,label,source_id,metadata,active,sort_order,updated_at)
 values(new.id,'EDUCATIONAL_UNIT',coalesce(nullif(new.code,''),new.id::text),new.name,new.id,
  jsonb_build_object('organization_id',new.organization_id,'legacy_codes',new.legacy_codes,'shared_unit_code',case when new.code ~ '^[0-9]{3}$' and new.code<>'000' then new.code else null end),new.active,1000,now())
 on conflict(catalog,source_id) where source_id is not null do update set code=excluded.code,label=excluded.label,
 metadata=public.semed_reference_catalogs.metadata||excluded.metadata,active=excluded.active,updated_at=now();
 return new;
end $$;

-- Reject alternative writes that bypass the canonical unit row.
create function private.guard_semed_unit_reference() returns trigger language plpgsql security definer set search_path='' as $$
declare u public.avalia_educational_units;
begin
 if tg_op='UPDATE' and old.catalog='EDUCATIONAL_UNIT' and new.catalog<>old.catalog then raise exception 'Natureza da unidade não pode ser substituída.' using errcode='22023'; end if;
 if new.catalog<>'EDUCATIONAL_UNIT' then return new; end if;
 select * into u from public.avalia_educational_units where id=new.source_id;
 if u.id is null or new.code is distinct from coalesce(nullif(u.code,''),u.id::text) or new.label is distinct from u.name or new.active is distinct from u.active then
  raise exception 'Edite a unidade no cadastro mestre compartilhado.' using errcode='22023';
 end if;
 if tg_op='UPDATE' and (new.source_id is distinct from old.source_id or new.id<>old.id) then raise exception 'Identidade da unidade não pode ser substituída.' using errcode='22023'; end if;
 new.metadata:=new.metadata||jsonb_build_object('organization_id',u.organization_id,'legacy_codes',u.legacy_codes,'shared_unit_code',case when u.code ~ '^[0-9]{3}$' and u.code<>'000' then u.code else null end);
 return new;
end $$;
create trigger semed_unit_reference_guard before insert or update on public.semed_reference_catalogs for each row execute function private.guard_semed_unit_reference();
create function private.guard_semed_unit_option() returns trigger language plpgsql security definer set search_path='' as $$
declare r public.semed_reference_catalogs;
begin
 if tg_op='UPDATE' and new.table_id<>old.table_id and exists(select 1 from public.semed_shared_tables where id=old.table_id and code='EDUCATIONAL_UNIT') then raise exception 'Tabela da unidade não pode ser substituída.' using errcode='22023'; end if;
 if not exists(select 1 from public.semed_shared_tables where id=new.table_id and code='EDUCATIONAL_UNIT') then return new; end if;
 select * into r from public.semed_reference_catalogs where id=new.legacy_reference_id and catalog='EDUCATIONAL_UNIT';
 if r.id is null or new.code is distinct from r.code or new.label is distinct from r.label or new.active is distinct from r.active then raise exception 'Unidade deve ser editada no cadastro mestre, não em uma opção isolada.' using errcode='22023'; end if;
 if tg_op='UPDATE' and (new.legacy_reference_id is distinct from old.legacy_reference_id or new.id<>old.id) then raise exception 'Vínculo da unidade não pode ser substituído.' using errcode='22023'; end if;
 return new;
end $$;
create trigger semed_unit_option_guard before insert or update on public.semed_shared_options for each row execute function private.guard_semed_unit_option();
revoke all on function private.guard_semed_unit_reference(),private.guard_semed_unit_option() from public,anon,authenticated;

create function private.record_semed_unit_code() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.code ~ '^[0-9]{3}$' then
  insert into private.semed_unit_code_registry(unit_id,code,assigned_by) values(new.id,new.code,auth.uid()) on conflict(unit_id) do nothing;
  if tg_op='INSERT' or new.code is distinct from old.code then
   insert into public.semed_audit(user_id,module_code,action,entity_type,entity_id,metadata)
   values(auth.uid(),'cadastros','ASSIGN_SHARED_UNIT_CODE','avalia_educational_units',new.id::text,jsonb_build_object('code',new.code,'legacy_codes',new.legacy_codes));
  end if;
 end if;
 update private.tecno_revision set revision=revision+1;
 return new;
end $$;
revoke all on function private.record_semed_unit_code() from public,anon,authenticated;
create trigger zz_record_semed_unit_code after insert or update on public.avalia_educational_units for each row execute function private.record_semed_unit_code();

create function public.save_semed_shared_unit(p_id uuid,p_organization_id uuid,p_label text,p_code text,p_active boolean,p_parent_code text) returns uuid language plpgsql security invoker set search_path='' as $$
declare result uuid;
begin
 if auth.uid() is null then raise exception 'Sessão necessária.' using errcode='42501'; end if;
 if length(btrim(p_label))<2 or p_label is null or p_active is null then raise exception 'Nome e situação são obrigatórios.' using errcode='22023'; end if;
 if p_parent_code is not null and not exists(select 1 from public.semed_reference_catalogs where catalog='DIRECTORATE' and code=p_parent_code and active) then raise exception 'Vínculo superior inválido.' using errcode='22023'; end if;
 if p_id is null then
  insert into public.avalia_educational_units(organization_id,name,code,active) values(p_organization_id,btrim(p_label),p_code,p_active) returning id into result;
 else
  update public.avalia_educational_units set name=btrim(p_label),code=p_code,active=p_active where id=p_id returning id into result;
 end if;
 if result is null then raise exception 'Cadastro não autorizado.' using errcode='42501'; end if;
 update public.semed_reference_catalogs set parent_code=p_parent_code,updated_at=now() where catalog='EDUCATIONAL_UNIT' and source_id=result;
 if not found then raise exception 'Vínculo compartilhado não disponível.' using errcode='42501'; end if;
 return result;
end $$;
revoke all on function public.save_semed_shared_unit(uuid,uuid,text,text,boolean,text) from public,anon;
grant execute on function public.save_semed_shared_unit(uuid,uuid,text,text,boolean,text) to authenticated;

-- Preserve existing shared option UUIDs and add aliases to metadata without assigning numbers.
update public.avalia_educational_units set name=name;

-- Inventory labels refer to the shared unit, not the retired private DETIC configuration.
alter table public.tecno_labels drop constraint tecno_labels_unit_id_fkey;
alter table public.tecno_labels add constraint tecno_labels_unit_id_fkey foreign key(unit_id) references public.avalia_educational_units(id);

create or replace function private.tecno_snapshot() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare c jsonb := private.tecno_context(); result jsonb;
begin
 select jsonb_build_object('revision',(select revision from private.tecno_revision),'permissions',c->'permissions',
 'canManageCatalog',coalesce((c->'permissions'->>'admin')::boolean,false),
 'units',coalesce((select jsonb_agg(jsonb_build_object('id',u.id,'name',u.name,'code',case when u.code ~ '^[0-9]{3}$' and u.code<>'000' then u.code else '' end,'officialCode',u.code,'active',u.active) order by u.name) from public.avalia_educational_units u where private.tecno_allowed(c,u.id,'view') and (u.active or exists(select 1 from public.tecno_equipment e where e.unit_id=u.id and e.deleted_at is null))),'[]'::jsonb),
 'equipment',coalesce((select jsonb_agg(e.data || jsonb_build_object('id',e.id,'unitId',e.unit_id,'createdAt',e.created_at) order by e.created_at) from public.tecno_equipment e where deleted_at is null and private.tecno_allowed(c,e.unit_id,'view')),'[]'::jsonb),
 'labels',coalesce((select jsonb_agg(jsonb_build_object('id',l.id,'unitId',l.unit_id,'unitCode',l.unit_code,'year',l.year::text,'sequence',l.sequence,'number',l.number,'equipmentId',l.equipment_id,'batchId',l.batch_id,'createdAt',l.created_at) order by l.sequence) from public.tecno_labels l where private.tecno_allowed(c,l.unit_id,'view')),'[]'::jsonb),
 'checks',coalesce((select jsonb_agg(ch.data || jsonb_build_object('id',ch.id,'at',ch.created_at) order by ch.created_at) from public.tecno_checks ch where private.tecno_allowed(c,ch.unit_id,'view') and private.tecno_allowed(c,ch.observed_unit_id,'view')),'[]'::jsonb),
 'catalog',coalesce((select jsonb_agg(data order by key) from public.tecno_catalog),'[]'::jsonb)) into result;
 return result;
end $$;

create or replace function private.tecno_apply(p_revision bigint,p_operations jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare c jsonb:=private.tecno_context(); o jsonb; d jsonb; old public.tecno_equipment; lab public.tecno_labels; u uuid; eid uuid; rid uuid; yr integer; seq bigint; dc text; num text; k text; val jsonb; n integer; op text; before_value jsonb;
begin
 if jsonb_typeof(p_operations)<>'array' or jsonb_array_length(p_operations) not between 1 and 1200 or octet_length(p_operations::text)>4194304 then raise exception 'Operações inválidas ou limite excedido.' using errcode='22023'; end if;
 perform 1 from private.tecno_revision for update;
 if p_revision is distinct from (select revision from private.tecno_revision) then raise exception 'Os dados mudaram. Atualize a página antes de repetir a operação.' using errcode='40001'; end if;
 for o in select value from jsonb_array_elements(p_operations) loop
 op:=o->>'kind'; before_value:=null;
 if op='equipment' then
  eid:=(o->>'id')::uuid; u:=(o->'data'->>'unitId')::uuid;
  select * into old from public.tecno_equipment where id=eid;
  if old.id is not null then
   if old.deleted_at is not null then raise exception 'Equipamento arquivado.' using errcode='22023'; end if;
   if not coalesce(private.tecno_allowed(c,old.unit_id,'edit'),false) then raise exception 'Edição não autorizada.' using errcode='42501'; end if;
   before_value:=old.data;
  elsif not coalesce(private.tecno_allowed(c,u,'create'),false) then raise exception 'Cadastro não autorizado.' using errcode='42501'; end if;
  if not coalesce(private.tecno_allowed(c,u,case when old.id is null then 'create' else 'edit' end),false) or not exists(select 1 from public.avalia_educational_units where id=u and active) then raise exception 'Unidade não autorizada ou inativa.' using errcode='42501'; end if;
  if old.id is not null and old.unit_id<>u and (not coalesce(private.tecno_allowed(c,old.unit_id,'assign'),false) or not coalesce(private.tecno_allowed(c,u,'assign'),false)) then raise exception 'Transferência não autorizada.' using errcode='42501'; end if;
  d:='{}';
  for k,val in select key,value from jsonb_each(o->'data') loop
   if k in ('type','tag','patrimony','status','brand','model','serial','cpuMaker','cpuFamily','cpuModel','ram','storageType','capacity','date','notes') then
    if jsonb_typeof(val)<>'string' or length(val#>>'{}')>2000 then raise exception 'Campo inválido: %',k using errcode='22023'; end if;
    d:=d||jsonb_build_object(k,btrim(val#>>'{}'));
   end if;
  end loop;
  if d->>'type' is null or d->>'type' not in ('Desktop','Notebook','Tablet','Impressora') or d->>'status' is null or d->>'status' not in ('Em uso','Em manutenção','Baixado','Não localizado') then raise exception 'Tipo ou situação inválidos.' using errcode='22023'; end if;
  if exists(select 1 from public.tecno_labels where lower(number)=lower(d->>'tag') and equipment_id is distinct from eid) then raise exception 'Etiqueta reservada para outro equipamento.' using errcode='23505'; end if;
  insert into public.tecno_equipment(id,unit_id,data,created_by) values(eid,u,d,auth.uid()) on conflict(id) do update set unit_id=u,data=d,updated_at=now();
  insert into public.tecno_movements(equipment_id,unit_id,previous_unit_id,action,before_data,after_data,created_by) values(eid,u,old.unit_id,case when old.id is null then 'create' when old.unit_id<>u then 'transfer' else 'edit' end,before_value,d,auth.uid());
 elsif op='archive' then
  eid:=(o->>'id')::uuid; select * into old from public.tecno_equipment where id=eid and deleted_at is null;
  if old.id is null or not coalesce(private.tecno_allowed(c,old.unit_id,'delete'),false) then raise exception 'Exclusão não autorizada.' using errcode='42501'; end if;
  update public.tecno_equipment set deleted_at=now(),updated_at=now() where id=eid;
  insert into public.tecno_movements(equipment_id,unit_id,action,before_data,created_by) values(eid,old.unit_id,'archive',old.data,auth.uid());
 elsif op='unit_code' then
  raise exception 'O código da unidade é compartilhado. Cadastre-o em Tabelas Compartilhadas do portal.' using errcode='42501';
 elsif op in ('label','bind_label') then
  rid:=(o->>'id')::uuid; eid:=nullif(o->>'equipmentId','')::uuid;
  if op='label' then
   u:=(o->>'unitId')::uuid; yr:=(o->>'year')::integer;
   if yr not between 2000 and 2199 or yr is null then raise exception 'Ano inválido.' using errcode='22023'; end if;
   if not coalesce(private.tecno_allowed(c,u,'create'),false) then raise exception 'Emissão não autorizada.' using errcode='42501'; end if;
   select code into dc from public.avalia_educational_units where id=u and active and code ~ '^[0-9]{3}$' and code<>'000';
   if dc is null then raise exception 'O administrador deve cadastrar o código de três dígitos em Tabelas Compartilhadas.' using errcode='22023'; end if;
   select coalesce(max(sequence),0)+1 into seq from public.tecno_labels where unit_id=u and year=yr;
   loop
    num:='SEMED - '||dc||' - '||yr::text||' - '||lpad(seq::text,greatest(6,length(seq::text)),'0');
    exit when not exists(select 1 from public.tecno_equipment where lower(data->>'tag')=lower(num) and deleted_at is null);
    seq:=seq+1;
   end loop;
   insert into public.tecno_labels(id,unit_id,unit_code,year,sequence,number,equipment_id,batch_id,created_by) values(rid,u,dc,yr,seq,num,null,left(o->>'batchId',100),auth.uid());
  else
   select * into lab from public.tecno_labels where id=rid;
   if lab.id is null or lab.equipment_id is not null then raise exception 'Etiqueta indisponível.' using errcode='22023'; end if;
   u:=lab.unit_id; num:=lab.number;
   if not coalesce(private.tecno_allowed(c,u,'edit'),false) then raise exception 'Vínculo não autorizado.' using errcode='42501'; end if;
  end if;
  if eid is not null then
   select * into old from public.tecno_equipment where id=eid and deleted_at is null;
   if old.id is null or old.unit_id<>u or not (coalesce(private.tecno_allowed(c,u,'edit'),false) or (old.created_by=auth.uid() and coalesce(private.tecno_allowed(c,u,'create'),false) and old.created_at=now())) then raise exception 'Equipamento fora do alcance.' using errcode='42501'; end if;
   update public.tecno_labels set equipment_id=eid where id=rid;
   -- An existing external tag is retained; an automatic or empty tag receives the server number.
   if coalesce(old.data->>'tag','')='' then
    update public.tecno_equipment set data=data||jsonb_build_object('tag',num),updated_at=now() where id=eid;
   end if;
  end if;
 elsif op='check' then
  eid:=(o->>'equipmentId')::uuid; u:=(o->>'unitId')::uuid;
  select * into old from public.tecno_equipment where id=eid and deleted_at is null;
  if old.id is null or not coalesce(private.tecno_allowed(c,old.unit_id,'create'),false) or not coalesce(private.tecno_allowed(c,u,'create'),false) then raise exception 'Conferência fora do alcance.' using errcode='42501'; end if;
  if o->>'status' is null or o->>'status' not in ('Em uso','Em manutenção','Baixado','Não localizado') or jsonb_typeof(o->'note') is distinct from 'string' or length(o->>'note')>1000 or jsonb_typeof(o->'extra') is distinct from 'boolean' then raise exception 'Conferência inválida.' using errcode='22023'; end if;
  d:=jsonb_build_object('equipmentId',eid,'tag',coalesce(old.data->>'tag',old.data->>'patrimony',''),'expectedUnitId',old.unit_id,'expectedUnit',(select name from public.avalia_educational_units where id=old.unit_id),'expectedStatus',old.data->>'status','observedUnitId',u,'observedUnit',(select name from public.avalia_educational_units where id=u),'observedStatus',o->>'status','note',btrim(o->>'note'),'divergent',old.unit_id<>u or old.data->>'status'<>o->>'status' or (o->>'extra')::boolean);
  if (d->>'divergent')::boolean and coalesce(btrim(o->>'note'),'')='' then raise exception 'Descreva a divergência.' using errcode='22023'; end if;
  insert into public.tecno_checks(equipment_id,unit_id,observed_unit_id,data,created_by) values(eid,old.unit_id,u,d,auth.uid());
 elsif op='catalog' then
  if c->'permissions'->>'admin' is distinct from 'true' then raise exception 'Catálogo restrito à administração.' using errcode='42501'; end if;
  d:=o->'data';
  if jsonb_typeof(d) is distinct from 'object' or jsonb_typeof(d->'active') is distinct from 'boolean' then raise exception 'Catálogo inválido.' using errcode='22023'; end if;
  foreach k in array array['maker','family','model'] loop
   if jsonb_typeof(d->k)<>'string' or coalesce(length(btrim(d->>k)),0) not between 1 and 160 then raise exception 'Modelo inválido.' using errcode='22023'; end if;
  end loop;
  k:=jsonb_build_array(lower(regexp_replace(btrim(d->>'maker'),'\s+',' ','g')),lower(regexp_replace(btrim(d->>'family'),'\s+',' ','g')),lower(regexp_replace(btrim(d->>'model'),'\s+',' ','g')))::text;
  insert into public.tecno_catalog(key,data,updated_by) values(k,jsonb_build_object('maker',btrim(d->>'maker'),'family',btrim(d->>'family'),'model',btrim(d->>'model'),'active',(d->>'active')::boolean),auth.uid()) on conflict(key) do update set data=excluded.data,updated_by=auth.uid(),updated_at=now();
 else raise exception 'Operação desconhecida.' using errcode='22023';
 end if;
 insert into public.semed_audit(user_id,module_code,action,entity_type,entity_id,metadata) values(auth.uid(),'tecnoinventario',op,'inventory',coalesce(o->>'id',o->>'equipmentId',o->>'unitId'),jsonb_build_object('operation',op));
 end loop;
 update private.tecno_revision set revision=revision+1;
 return private.tecno_snapshot();
end $$;
