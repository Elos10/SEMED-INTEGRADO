-- Preserve profile IDs, assignments and scopes; change only TecnoInventário tiers.
update public.semed_profiles set name=case code when 'TECNO_ADMIN' then 'TecnoInventário — Administrador' when 'TECNO_UNIDADE' then 'TecnoInventário — Operador' else 'TecnoInventário — Inventarista' end,
description=case code when 'TECNO_ADMIN' then 'Acesso total ao TecnoInventário.' when 'TECNO_UNIDADE' then 'Cadastro de equipamentos, presença/conferência, criação de etiquetas e relatórios no alcance autorizado.' else 'Somente Dashboard e Relatórios no alcance autorizado, sem alterações.' end
where code in ('TECNO_ADMIN','TECNO_UNIDADE','TECNO_CONSULTA');
update public.semed_profile_module_permissions pm set can_view=true,
can_create=p.code in ('ADMIN_GERAL','TECNO_ADMIN','TECNO_UNIDADE'),
can_edit=p.code in ('ADMIN_GERAL','TECNO_ADMIN'),can_delete=p.code in ('ADMIN_GERAL','TECNO_ADMIN'),
can_admin=p.code in ('ADMIN_GERAL','TECNO_ADMIN'),can_assign=p.code in ('ADMIN_GERAL','TECNO_ADMIN'),
can_export=true
from public.semed_profiles p,public.semed_modules m
where pm.profile_id=p.id and pm.module_id=m.id and m.code='tecnoinventario'
and p.code in ('ADMIN_GERAL','TECNO_ADMIN','TECNO_UNIDADE','TECNO_CONSULTA');
update public.semed_user_module_roles r set role_code=case r.role_code when 'OPERADOR DE UNIDADE' then 'OPERADOR' when 'CONSULTA' then 'INVENTARISTA' else r.role_code end
from public.semed_modules m where r.module_id=m.id and m.code='tecnoinventario' and r.role_code in ('OPERADOR DE UNIDADE','CONSULTA');
CREATE OR REPLACE FUNCTION private.tecno_context()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare c jsonb; m jsonb; is_admin boolean; is_operator boolean; capped jsonb; k text;
begin
 if auth.uid() is null or coalesce((auth.jwt()->>'is_anonymous')::boolean,false) then raise exception 'Sessão necessária.' using errcode='42501'; end if;
 c := public.get_my_access_context();
 if c->'user'->>'id' is distinct from auth.uid()::text or c->'user'->>'active' is distinct from 'true' or coalesce((c->'user'->>'must_change_password')::boolean,false) then raise exception 'Perfil corporativo indisponível.' using errcode='42501'; end if;
 select value into m from jsonb_array_elements(c->'modules') where value->>'code'='tecnoinventario';
 if coalesce((c->>'portal_admin')::boolean,false) then return jsonb_build_object('permissions',jsonb_build_object('view',true,'create',true,'edit',true,'delete',true,'admin',true,'assign',true,'export',true),'scope',jsonb_build_object('mode','ALL')); end if;
 if m is null or m->'permissions'->>'view' is distinct from 'true' then raise exception 'TecnoInventário não autorizado.' using errcode='42501'; end if;
 -- Profile-backed upper bounds: individual overrides may reduce, never elevate a tier.
 is_admin:=exists(select 1 from jsonb_array_elements(c->'profiles') p where p->>'code'='TECNO_ADMIN');
 is_operator:=is_admin or exists(select 1 from jsonb_array_elements(c->'profiles') p where p->>'code'='TECNO_UNIDADE');
 capped:='{}'::jsonb;
 foreach k in array array['view','create','edit','delete','approve','admin','assign','export','view_sensitive'] loop
  capped:=capped||jsonb_build_object(k,coalesce((m->'permissions'->>k)::boolean,false) and
   (k in ('view','export') or (k='create' and is_operator) or is_admin));
 end loop;
 return m||jsonb_build_object('permissions',capped);
end $function$;
CREATE OR REPLACE FUNCTION private.tecno_apply(p_revision bigint, p_operations jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
 elsif op='delete_label' then
  if c->'permissions'->>'admin' is distinct from 'true' then raise exception 'Exclusão de etiqueta restrita ao administrador.' using errcode='42501'; end if;
  rid:=(o->>'id')::uuid;
  select * into lab from public.tecno_labels where id=rid for update;
  if lab.id is null then raise exception 'Etiqueta indisponível. Atualize a lista.' using errcode='22023'; end if;
  if not coalesce(private.tecno_allowed(c,lab.unit_id,'view'),false) then raise exception 'Unidade não autorizada.' using errcode='42501'; end if;
  if lab.equipment_id is not null or exists(select 1 from public.tecno_equipment where lower(btrim(data->>'tag'))=lower(lab.number)) then raise exception 'Etiqueta vinculada ou utilizada por equipamento não pode ser excluída.' using errcode='22023'; end if;
  before_value:=to_jsonb(lab);
  insert into private.tecno_released_label_numbers(unit_id,year,sequence,number) values(lab.unit_id,lab.year,lab.sequence,lab.number);
  delete from public.tecno_labels where id=rid;
 elsif op in ('label','bind_label') then
  rid:=(o->>'id')::uuid; eid:=nullif(o->>'equipmentId','')::uuid;
  if op='label' then
   u:=(o->>'unitId')::uuid; yr:=(o->>'year')::integer;
   if yr not between 2000 and 2199 or yr is null then raise exception 'Ano inválido.' using errcode='22023'; end if;
   if not coalesce(private.tecno_allowed(c,u,'create'),false) then raise exception 'Emissão não autorizada.' using errcode='42501'; end if;
   select code into dc from public.avalia_educational_units where id=u and active and code ~ '^[0-9]{3}$' and code<>'000';
   if dc is null then raise exception 'O administrador deve cadastrar o código de três dígitos em Tabelas Compartilhadas.' using errcode='22023'; end if;
   select r.sequence into seq from private.tecno_released_label_numbers r
    where r.unit_id=u and r.year=yr
    and not exists(select 1 from public.tecno_labels l where l.number=r.number or (l.unit_id=u and l.year=yr and l.sequence=r.sequence))
    and not exists(select 1 from public.tecno_equipment e where lower(btrim(e.data->>'tag'))=lower(r.number))
    order by r.sequence limit 1;
   if seq is null then select coalesce(max(sequence),0)+1 into seq from public.tecno_labels where unit_id=u and year=yr; end if;
   loop
    num:='SEMED - '||dc||' - '||yr::text||' - '||lpad(seq::text,greatest(6,length(seq::text)),'0');
    exit when not exists(select 1 from public.tecno_equipment where lower(btrim(data->>'tag'))=lower(num)) and not exists(select 1 from public.tecno_labels where number=num or (unit_id=u and year=yr and sequence=seq));
    seq:=seq+1;
   end loop;
   insert into public.tecno_labels(id,unit_id,unit_code,year,sequence,number,equipment_id,batch_id,created_by) values(rid,u,dc,yr,seq,num,null,left(o->>'batchId',100),auth.uid());
   delete from private.tecno_released_label_numbers where unit_id=u and year=yr and sequence=seq;
  else
   select * into lab from public.tecno_labels where id=rid;
   if lab.id is null or lab.equipment_id is not null then raise exception 'Etiqueta indisponível.' using errcode='22023'; end if;
   u:=lab.unit_id; num:=lab.number;
   if not (coalesce(private.tecno_allowed(c,u,'edit'),false) or coalesce(private.tecno_allowed(c,u,'create'),false)) then raise exception 'Vínculo não autorizado.' using errcode='42501'; end if;
  end if;
  if eid is not null then
   select * into old from public.tecno_equipment where id=eid and deleted_at is null;
   if old.id is null or old.unit_id<>u or not (coalesce(private.tecno_allowed(c,u,'edit'),false) or (op='bind_label' and coalesce(private.tecno_allowed(c,u,'create'),false)) or (old.created_by=auth.uid() and coalesce(private.tecno_allowed(c,u,'create'),false) and old.created_at=now())) then raise exception 'Equipamento fora do alcance.' using errcode='42501'; end if;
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
 insert into public.semed_audit(user_id,module_code,action,entity_type,entity_id,metadata) values(auth.uid(),'tecnoinventario',op,'inventory',coalesce(o->>'id',o->>'equipmentId',o->>'unitId'),jsonb_build_object('operation',op)||case when op='delete_label' then jsonb_build_object('deleted_label',before_value,'number_released',true) else '{}'::jsonb end);
 end loop;
 update private.tecno_revision set revision=revision+1 where id=true;
 return private.tecno_snapshot();
end $function$;

