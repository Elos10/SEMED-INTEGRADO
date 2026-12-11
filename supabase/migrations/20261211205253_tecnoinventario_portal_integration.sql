-- TecnoInventário: central identity, explicit module scope, append-only history.
-- No legacy inventory or demo records are imported by this script.
create table public.tecno_unit_settings (
 unit_id uuid primary key references public.avalia_educational_units(id),
 detic_code text not null unique check (detic_code ~ '^[0-9]{3}$'),
 updated_by uuid not null references auth.users(id), updated_at timestamptz not null default now()
);
create table public.tecno_equipment (
 id uuid primary key, unit_id uuid not null references public.avalia_educational_units(id),
 data jsonb not null check(jsonb_typeof(data)='object'),
 created_by uuid not null references auth.users(id), created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(), deleted_at timestamptz
);
create index tecno_equipment_unit_idx on public.tecno_equipment(unit_id);
create unique index tecno_equipment_tag_uq on public.tecno_equipment(lower(btrim(data->>'tag'))) where deleted_at is null and coalesce(btrim(data->>'tag'),'')<>'';
create unique index tecno_equipment_patrimony_uq on public.tecno_equipment(lower(btrim(data->>'patrimony'))) where deleted_at is null and coalesce(btrim(data->>'patrimony'),'')<>'';
create table public.tecno_labels (
 id uuid primary key, unit_id uuid not null references public.tecno_unit_settings(unit_id),
 unit_code text not null, year integer not null check(year between 2000 and 2199),
 sequence bigint not null check(sequence>0), number text not null unique,
 equipment_id uuid references public.tecno_equipment(id), batch_id text,
 created_by uuid not null references auth.users(id), created_at timestamptz not null default now(),
 unique(unit_id,year,sequence)
);
create index tecno_labels_unit_idx on public.tecno_labels(unit_id);
create index tecno_labels_equipment_idx on public.tecno_labels(equipment_id);
create unique index tecno_labels_equipment_year_uq on public.tecno_labels(equipment_id,unit_id,year) where equipment_id is not null;
create table public.tecno_checks (
 id uuid primary key default gen_random_uuid(), equipment_id uuid not null references public.tecno_equipment(id),
 unit_id uuid not null references public.avalia_educational_units(id),
 observed_unit_id uuid not null references public.avalia_educational_units(id),
 data jsonb not null, created_by uuid not null references auth.users(id), created_at timestamptz not null default now()
);
create index tecno_checks_equipment_idx on public.tecno_checks(equipment_id);
create index tecno_checks_unit_idx on public.tecno_checks(unit_id);
create index tecno_checks_observed_unit_idx on public.tecno_checks(observed_unit_id);
create table public.tecno_movements (
 id bigint generated always as identity primary key, equipment_id uuid not null references public.tecno_equipment(id),
 unit_id uuid not null references public.avalia_educational_units(id),
 previous_unit_id uuid references public.avalia_educational_units(id),
 action text not null, before_data jsonb, after_data jsonb,
 created_by uuid not null references auth.users(id), created_at timestamptz not null default now()
);
create index tecno_movements_equipment_idx on public.tecno_movements(equipment_id);
create index tecno_movements_unit_idx on public.tecno_movements(unit_id);
create index tecno_movements_previous_idx on public.tecno_movements(previous_unit_id);
create table public.tecno_catalog (
 key text primary key, data jsonb not null, updated_by uuid references auth.users(id), updated_at timestamptz not null default now()
);
create table private.tecno_revision (id boolean primary key default true check(id), revision bigint not null default 0);
insert into private.tecno_revision values(true,0);

create function private.tecno_context() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare c jsonb; m jsonb;
begin
 if auth.uid() is null or coalesce((auth.jwt()->>'is_anonymous')::boolean,false) then raise exception 'Sessão necessária.' using errcode='42501'; end if;
 c := public.get_my_access_context();
 if c->'user'->>'id' is distinct from auth.uid()::text or c->'user'->>'active' is distinct from 'true' or coalesce((c->'user'->>'must_change_password')::boolean,false) then raise exception 'Perfil corporativo indisponível.' using errcode='42501'; end if;
 select value into m from jsonb_array_elements(c->'modules') where value->>'code'='tecnoinventario';
 if coalesce((c->>'portal_admin')::boolean,false) then return jsonb_build_object('permissions',jsonb_build_object('view',true,'create',true,'edit',true,'delete',true,'admin',true,'assign',true,'export',true),'scope',jsonb_build_object('mode','ALL')); end if;
 if m is null or m->'permissions'->>'view' is distinct from 'true' then raise exception 'TecnoInventário não autorizado.' using errcode='42501'; end if;
 return m;
end $$;
-- Canonical-unit lookup is independent of permissions in the Avaliações application.
-- This helper returns a boolean only; policies always supply the server-derived context.
create function private.tecno_allowed(c jsonb,u uuid,op text) returns boolean language sql stable security definer set search_path='' as $$
 select coalesce((c->'permissions'->>'view')::boolean,false) and
 coalesce((c->'permissions'->>op)::boolean,false) and (
 coalesce((c->'permissions'->>'admin')::boolean,false) or c->'scope'->>'mode'='ALL' or
 (c->'scope'->>'mode' in ('UNIT','READ_ONLY') and (op in ('view','export') or c->'scope'->>'mode'<>'READ_ONLY') and exists(
 select 1 from public.avalia_educational_units where id=u and (id::text=c->'scope'->>'value' or name=c->'scope'->>'value')))
 )
$$;
create function private.tecno_snapshot() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare c jsonb := private.tecno_context(); result jsonb;
begin
 select jsonb_build_object('revision',(select revision from private.tecno_revision),'permissions',c->'permissions',
 'canManageCatalog',coalesce((c->'permissions'->>'admin')::boolean,false),
 'units',coalesce((select jsonb_agg(jsonb_build_object('id',u.id,'name',u.name,'code',coalesce(s.detic_code,''),'officialCode',u.code,'active',u.active) order by u.name) from public.avalia_educational_units u left join public.tecno_unit_settings s on s.unit_id=u.id where private.tecno_allowed(c,u.id,'view') and (u.active or exists(select 1 from public.tecno_equipment e where e.unit_id=u.id and e.deleted_at is null))),'[]'::jsonb),
 'equipment',coalesce((select jsonb_agg(e.data || jsonb_build_object('id',e.id,'unitId',e.unit_id,'createdAt',e.created_at) order by e.created_at) from public.tecno_equipment e where deleted_at is null and private.tecno_allowed(c,e.unit_id,'view')),'[]'::jsonb),
 'labels',coalesce((select jsonb_agg(jsonb_build_object('id',l.id,'unitId',l.unit_id,'unitCode',l.unit_code,'year',l.year::text,'sequence',l.sequence,'number',l.number,'equipmentId',l.equipment_id,'batchId',l.batch_id,'createdAt',l.created_at) order by l.sequence) from public.tecno_labels l where private.tecno_allowed(c,l.unit_id,'view')),'[]'::jsonb),
 'checks',coalesce((select jsonb_agg(ch.data || jsonb_build_object('id',ch.id,'at',ch.created_at) order by ch.created_at) from public.tecno_checks ch where private.tecno_allowed(c,ch.unit_id,'view') and private.tecno_allowed(c,ch.observed_unit_id,'view')),'[]'::jsonb),
 'catalog',coalesce((select jsonb_agg(data order by key) from public.tecno_catalog),'[]'::jsonb)) into result;
 return result;
end $$;

-- Single bounded transaction, explicit row operations, no whole-database replacement.
create function private.tecno_apply(p_revision bigint,p_operations jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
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
  if c->'permissions'->>'admin' is distinct from 'true' then raise exception 'Somente administração do inventário.' using errcode='42501'; end if;
  u:=(o->>'unitId')::uuid; dc:=o->>'code';
  if dc !~ '^[0-9]{3}$' or dc is null or not exists(select 1 from public.avalia_educational_units where id=u and active) then raise exception 'Unidade ou código DETIC inválido.' using errcode='22023'; end if;
  if exists(select 1 from public.tecno_labels where unit_id=u and unit_code<>dc) then raise exception 'Código com etiquetas emitidas não pode ser alterado.' using errcode='22023'; end if;
  insert into public.tecno_unit_settings(unit_id,detic_code,updated_by) values(u,dc,auth.uid()) on conflict(unit_id) do update set detic_code=dc,updated_by=auth.uid(),updated_at=now();
 elsif op in ('label','bind_label') then
  rid:=(o->>'id')::uuid; eid:=nullif(o->>'equipmentId','')::uuid;
  if op='label' then
   u:=(o->>'unitId')::uuid; yr:=(o->>'year')::integer;
   if yr not between 2000 and 2199 or yr is null then raise exception 'Ano inválido.' using errcode='22023'; end if;
   if not coalesce(private.tecno_allowed(c,u,'create'),false) then raise exception 'Emissão não autorizada.' using errcode='42501'; end if;
   select detic_code into dc from public.tecno_unit_settings where unit_id=u;
   if dc is null then raise exception 'Configure o código DETIC da unidade antes de emitir etiquetas.' using errcode='22023'; end if;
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

create function public.tecno_inventory() returns jsonb language sql stable security invoker set search_path='' as $$ select private.tecno_snapshot() $$;
create function public.tecno_mutate(p_revision bigint,p_operations jsonb) returns jsonb language sql security invoker set search_path='' as $$ select private.tecno_apply(p_revision,p_operations) $$;
revoke all on function private.tecno_context(),private.tecno_allowed(jsonb,uuid,text),private.tecno_snapshot(),private.tecno_apply(bigint,jsonb),public.tecno_inventory(),public.tecno_mutate(bigint,jsonb) from public,anon;
grant usage on schema private to authenticated;
grant execute on function private.tecno_context(),private.tecno_allowed(jsonb,uuid,text),private.tecno_snapshot(),private.tecno_apply(bigint,jsonb),public.tecno_inventory(),public.tecno_mutate(bigint,jsonb) to authenticated;

alter table public.tecno_unit_settings enable row level security;
alter table public.tecno_equipment enable row level security;
alter table public.tecno_labels enable row level security;
alter table public.tecno_checks enable row level security;
alter table public.tecno_movements enable row level security;
alter table public.tecno_catalog enable row level security;
alter table private.tecno_revision enable row level security;
revoke all on public.tecno_unit_settings,public.tecno_equipment,public.tecno_labels,public.tecno_checks,public.tecno_movements,public.tecno_catalog from anon,authenticated;
grant select on public.tecno_unit_settings,public.tecno_equipment,public.tecno_labels,public.tecno_checks,public.tecno_movements,public.tecno_catalog to authenticated;
create policy tecno_units_read on public.tecno_unit_settings for select to authenticated using(private.tecno_allowed((select private.tecno_context()),unit_id,'view'));
create policy tecno_equipment_read on public.tecno_equipment for select to authenticated using(private.tecno_allowed((select private.tecno_context()),unit_id,'view'));
create policy tecno_labels_read on public.tecno_labels for select to authenticated using(private.tecno_allowed((select private.tecno_context()),unit_id,'view'));
create policy tecno_checks_read on public.tecno_checks for select to authenticated using(private.tecno_allowed((select private.tecno_context()),unit_id,'view') and private.tecno_allowed((select private.tecno_context()),observed_unit_id,'view'));
-- Transfer history can contain the other school's data: both scopes are required.
create policy tecno_movements_read on public.tecno_movements for select to authenticated using(private.tecno_allowed((select private.tecno_context()),unit_id,'view') and (previous_unit_id is null or private.tecno_allowed((select private.tecno_context()),previous_unit_id,'view')));
create policy tecno_catalog_read on public.tecno_catalog for select to authenticated using((select private.tecno_context())->'permissions'->>'view'='true');

insert into public.semed_modules(code,name,description,icon,route,display_order) values('tecnoinventario','TecnoInventário','Patrimônio tecnológico, etiquetas e conferência por unidade','monitor','/modules/tecnoinventario/',60);
insert into public.semed_profiles(code,name,description) values
 ('TECNO_ADMIN','TecnoInventário — Administração','Gestão patrimonial e catálogo técnico; alcance global.'),
 ('TECNO_UNIDADE','TecnoInventário — Unidade','Cadastro e conferência na unidade explicitamente autorizada.'),
 ('TECNO_CONSULTA','TecnoInventário — Consulta','Consulta no alcance explicitamente autorizado.');
insert into public.semed_profile_module_permissions(profile_id,module_id,can_view,can_create,can_edit,can_delete,can_admin,can_assign,can_export)
select p.id,m.id,true,p.code<>'TECNO_CONSULTA',p.code<>'TECNO_CONSULTA',p.code in ('ADMIN_GERAL','TECNO_ADMIN'),p.code in ('ADMIN_GERAL','TECNO_ADMIN'),p.code in ('ADMIN_GERAL','TECNO_ADMIN'),true
from public.semed_profiles p cross join public.semed_modules m where m.code='tecnoinventario' and p.code in ('ADMIN_GERAL','TECNO_ADMIN','TECNO_UNIDADE','TECNO_CONSULTA');
insert into public.semed_shared_table_consumers(table_id,module_code,field_code,required,active)
select id,'tecnoinventario','unit_id',true,true from public.semed_shared_tables where code='EDUCATIONAL_UNIT';
-- Preserved public technical CPU catalogue; no asset/person records.
insert into public.tecno_catalog(key,data)
select jsonb_build_array(lower(regexp_replace(btrim(value->>'maker'),'\s+',' ','g')),lower(regexp_replace(btrim(value->>'family'),'\s+',' ','g')),lower(regexp_replace(btrim(value->>'model'),'\s+',' ','g')))::text,value
from jsonb_array_elements('[{"maker":"Intel","family":"Core i3","model":"Core i3-10100","active":true},{"maker":"Intel","family":"Core i3","model":"Core i3-10110U","active":true},{"maker":"Intel","family":"Core i3","model":"Core i3-1115G4","active":true},{"maker":"Intel","family":"Core i3","model":"Core i3-12100","active":true},{"maker":"Intel","family":"Core i3","model":"Core i3-1215U","active":true},{"maker":"Intel","family":"Core i3","model":"Core i3-13100","active":true},{"maker":"Intel","family":"Core i3","model":"Core i3-1315U","active":true},{"maker":"Intel","family":"Core i3","model":"Core i3-14100","active":true},{"maker":"Intel","family":"Core i5","model":"Core i5-8250U","active":true},{"maker":"Intel","family":"Core i5","model":"Core i5-10210U","active":true},{"maker":"Intel","family":"Core i5","model":"Core i5-10400","active":true},{"maker":"Intel","family":"Core i5","model":"Core i5-11400","active":true},{"maker":"Intel","family":"Core i5","model":"Core i5-1235U","active":true},{"maker":"Intel","family":"Core i5","model":"Core i5-12400","active":true},{"maker":"Intel","family":"Core i5","model":"Core i5-12500H","active":true},{"maker":"Intel","family":"Core i5","model":"Core i5-1335U","active":true},{"maker":"Intel","family":"Core i5","model":"Core i5-13400","active":true},{"maker":"Intel","family":"Core i5","model":"Core i5-14400","active":true},{"maker":"Intel","family":"Core i7","model":"Core i7-8550U","active":true},{"maker":"Intel","family":"Core i7","model":"Core i7-10510U","active":true},{"maker":"Intel","family":"Core i7","model":"Core i7-10700","active":true},{"maker":"Intel","family":"Core i7","model":"Core i7-1165G7","active":true},{"maker":"Intel","family":"Core i7","model":"Core i7-11700","active":true},{"maker":"Intel","family":"Core i7","model":"Core i7-1255U","active":true},{"maker":"Intel","family":"Core i7","model":"Core i7-12700","active":true},{"maker":"Intel","family":"Core i7","model":"Core i7-1355U","active":true},{"maker":"Intel","family":"Core i7","model":"Core i7-13700","active":true},{"maker":"Intel","family":"Core i7","model":"Core i7-14700","active":true},{"maker":"Intel","family":"Core i9","model":"Core i9-10900K","active":true},{"maker":"Intel","family":"Core i9","model":"Core i9-11900K","active":true},{"maker":"Intel","family":"Core i9","model":"Core i9-12900K","active":true},{"maker":"Intel","family":"Core i9","model":"Core i9-13900K","active":true},{"maker":"Intel","family":"Core i9","model":"Core i9-14900K","active":true},{"maker":"Intel","family":"Core Ultra 5","model":"Core Ultra 5 125U","active":true},{"maker":"Intel","family":"Core Ultra 5","model":"Core Ultra 5 125H","active":true},{"maker":"Intel","family":"Core Ultra 5","model":"Core Ultra 5 135H","active":true},{"maker":"Intel","family":"Core Ultra 5","model":"Core Ultra 5 225H","active":true},{"maker":"Intel","family":"Core Ultra 5","model":"Core Ultra 5 225","active":true},{"maker":"Intel","family":"Core Ultra 5","model":"Core Ultra 5 225F","active":true},{"maker":"Intel","family":"Core Ultra 5","model":"Core Ultra 5 225T","active":true},{"maker":"Intel","family":"Core Ultra 5","model":"Core Ultra 5 235","active":true},{"maker":"Intel","family":"Core Ultra 5","model":"Core Ultra 5 235T","active":true},{"maker":"Intel","family":"Core Ultra 5","model":"Core Ultra 5 245","active":true},{"maker":"Intel","family":"Core Ultra 5","model":"Core Ultra 5 245T","active":true},{"maker":"Intel","family":"Core Ultra 5","model":"Core Ultra 5 245K","active":true},{"maker":"Intel","family":"Core Ultra 5","model":"Core Ultra 5 245KF","active":true},{"maker":"Intel","family":"Core Ultra 5","model":"Core Ultra 5 250K Plus","active":true},{"maker":"Intel","family":"Core Ultra 5","model":"Core Ultra 5 250KF Plus","active":true},{"maker":"Intel","family":"Core Ultra 7","model":"Core Ultra 7 155U","active":true},{"maker":"Intel","family":"Core Ultra 7","model":"Core Ultra 7 155H","active":true},{"maker":"Intel","family":"Core Ultra 7","model":"Core Ultra 7 165H","active":true},{"maker":"Intel","family":"Core Ultra 7","model":"Core Ultra 7 255H","active":true},{"maker":"Intel","family":"Core Ultra 7","model":"Core Ultra 7 260K","active":true},{"maker":"Intel","family":"Core Ultra 7","model":"Core Ultra 7 265","active":true},{"maker":"Intel","family":"Core Ultra 7","model":"Core Ultra 7 265F","active":true},{"maker":"Intel","family":"Core Ultra 7","model":"Core Ultra 7 265T","active":true},{"maker":"Intel","family":"Core Ultra 7","model":"Core Ultra 7 265K","active":true},{"maker":"Intel","family":"Core Ultra 7","model":"Core Ultra 7 265KF","active":true},{"maker":"Intel","family":"Core Ultra 7","model":"Core Ultra 7 270K Plus","active":true},{"maker":"Intel","family":"Core Ultra 9","model":"Core Ultra 9 185H","active":true},{"maker":"Intel","family":"Core Ultra 9","model":"Core Ultra 9 285H","active":true},{"maker":"Intel","family":"Core Ultra 9","model":"Core Ultra 9 285","active":true},{"maker":"Intel","family":"Core Ultra 9","model":"Core Ultra 9 285T","active":true},{"maker":"Intel","family":"Core Ultra 9","model":"Core Ultra 9 285K","active":true},{"maker":"Intel","family":"Celeron","model":"Celeron N4020","active":true},{"maker":"Intel","family":"Celeron","model":"Celeron N4500","active":true},{"maker":"Intel","family":"Celeron","model":"Celeron N5100","active":true},{"maker":"Intel","family":"Celeron","model":"Celeron N5095","active":true},{"maker":"Intel","family":"Pentium","model":"Pentium Silver N6000","active":true},{"maker":"Intel","family":"Pentium","model":"Pentium Gold 7505","active":true},{"maker":"AMD","family":"Ryzen 3","model":"Ryzen 3 3200G","active":true},{"maker":"AMD","family":"Ryzen 3","model":"Ryzen 3 4100","active":true},{"maker":"AMD","family":"Ryzen 3","model":"Ryzen 3 5300U","active":true},{"maker":"AMD","family":"Ryzen 3","model":"Ryzen 3 7320U","active":true},{"maker":"AMD","family":"Ryzen 5","model":"Ryzen 5 3600","active":true},{"maker":"AMD","family":"Ryzen 5","model":"Ryzen 5 4500U","active":true},{"maker":"AMD","family":"Ryzen 5","model":"Ryzen 5 5500U","active":true},{"maker":"AMD","family":"Ryzen 5","model":"Ryzen 5 5600G","active":true},{"maker":"AMD","family":"Ryzen 5","model":"Ryzen 5 5600U","active":true},{"maker":"AMD","family":"Ryzen 5","model":"Ryzen 5 5600X","active":true},{"maker":"AMD","family":"Ryzen 5","model":"Ryzen 5 7530U","active":true},{"maker":"AMD","family":"Ryzen 5","model":"Ryzen 5 7600","active":true},{"maker":"AMD","family":"Ryzen 5","model":"Ryzen 5 8640U","active":true},{"maker":"AMD","family":"Ryzen 5","model":"Ryzen 5 PRO 8500GE","active":true},{"maker":"AMD","family":"Ryzen 7","model":"Ryzen 7 3700X","active":true},{"maker":"AMD","family":"Ryzen 7","model":"Ryzen 7 5700U","active":true},{"maker":"AMD","family":"Ryzen 7","model":"Ryzen 7 5700X","active":true},{"maker":"AMD","family":"Ryzen 7","model":"Ryzen 7 5800H","active":true},{"maker":"AMD","family":"Ryzen 7","model":"Ryzen 7 7730U","active":true},{"maker":"AMD","family":"Ryzen 7","model":"Ryzen 7 7840U","active":true},{"maker":"AMD","family":"Ryzen 7","model":"Ryzen 7 7700","active":true},{"maker":"AMD","family":"Ryzen 9","model":"Ryzen 9 5900X","active":true},{"maker":"AMD","family":"Ryzen 9","model":"Ryzen 9 5900HX","active":true},{"maker":"AMD","family":"Ryzen 9","model":"Ryzen 9 7900","active":true},{"maker":"AMD","family":"Ryzen 9","model":"Ryzen 9 7900X","active":true},{"maker":"AMD","family":"Ryzen 9","model":"Ryzen 9 7940HS","active":true},{"maker":"AMD","family":"Athlon","model":"Athlon 3000G","active":true},{"maker":"AMD","family":"Athlon","model":"Athlon Silver 3050U","active":true},{"maker":"AMD","family":"Athlon","model":"Athlon Gold 3150U","active":true},{"maker":"Apple","family":"Apple M Series","model":"M1","active":true},{"maker":"Apple","family":"Apple M Series","model":"M1 Pro","active":true},{"maker":"Apple","family":"Apple M Series","model":"M1 Max","active":true},{"maker":"Apple","family":"Apple M Series","model":"M1 Ultra","active":true},{"maker":"Apple","family":"Apple M Series","model":"M2","active":true},{"maker":"Apple","family":"Apple M Series","model":"M2 Pro","active":true},{"maker":"Apple","family":"Apple M Series","model":"M2 Max","active":true},{"maker":"Apple","family":"Apple M Series","model":"M2 Ultra","active":true},{"maker":"Apple","family":"Apple M Series","model":"M3","active":true},{"maker":"Apple","family":"Apple M Series","model":"M3 Pro","active":true},{"maker":"Apple","family":"Apple M Series","model":"M3 Max","active":true},{"maker":"Apple","family":"Apple M Series","model":"M3 Ultra","active":true},{"maker":"Apple","family":"Apple M Series","model":"M4","active":true},{"maker":"Apple","family":"Apple M Series","model":"M4 Pro","active":true},{"maker":"Apple","family":"Apple M Series","model":"M4 Max","active":true},{"maker":"Apple","family":"Apple A Series","model":"A12 Bionic","active":true},{"maker":"Apple","family":"Apple A Series","model":"A13 Bionic","active":true},{"maker":"Apple","family":"Apple A Series","model":"A14 Bionic","active":true},{"maker":"Apple","family":"Apple A Series","model":"A15 Bionic","active":true},{"maker":"Apple","family":"Apple A Series","model":"A16 Bionic","active":true},{"maker":"Apple","family":"Apple A Series","model":"A17 Pro","active":true},{"maker":"Apple","family":"Apple A Series","model":"A18","active":true},{"maker":"Apple","family":"Apple A Series","model":"A18 Pro","active":true},{"maker":"Qualcomm","family":"Snapdragon X","model":"Snapdragon X Plus X1P-42-100","active":true},{"maker":"Qualcomm","family":"Snapdragon X","model":"Snapdragon X Plus X1P-64-100","active":true},{"maker":"Qualcomm","family":"Snapdragon X","model":"Snapdragon X Elite X1E-78-100","active":true},{"maker":"Qualcomm","family":"Snapdragon X","model":"Snapdragon X Elite X1E-80-100","active":true},{"maker":"Qualcomm","family":"Snapdragon X","model":"Snapdragon X Elite X1E-84-100","active":true},{"maker":"Qualcomm","family":"Snapdragon 8","model":"Snapdragon 8cx Gen 3","active":true},{"maker":"Qualcomm","family":"Snapdragon 8","model":"Snapdragon 8 Gen 1","active":true},{"maker":"Qualcomm","family":"Snapdragon 8","model":"Snapdragon 8 Gen 2","active":true},{"maker":"Qualcomm","family":"Snapdragon 8","model":"Snapdragon 8 Gen 3","active":true},{"maker":"Qualcomm","family":"Snapdragon 7","model":"Snapdragon 7c Gen 2","active":true},{"maker":"Qualcomm","family":"Snapdragon 7","model":"Snapdragon 7c+ Gen 3","active":true},{"maker":"Qualcomm","family":"Snapdragon 7","model":"Snapdragon 7 Gen 1","active":true},{"maker":"Qualcomm","family":"Snapdragon 7","model":"Snapdragon 7 Gen 3","active":true},{"maker":"Qualcomm","family":"Snapdragon 6","model":"Snapdragon 6 Gen 1","active":true},{"maker":"Qualcomm","family":"Snapdragon 6","model":"Snapdragon 6 Gen 3","active":true},{"maker":"MediaTek","family":"Dimensity","model":"Dimensity 700","active":true},{"maker":"MediaTek","family":"Dimensity","model":"Dimensity 800","active":true},{"maker":"MediaTek","family":"Dimensity","model":"Dimensity 900","active":true},{"maker":"MediaTek","family":"Dimensity","model":"Dimensity 1080","active":true},{"maker":"MediaTek","family":"Dimensity","model":"Dimensity 6100+","active":true},{"maker":"MediaTek","family":"Dimensity","model":"Dimensity 7050","active":true},{"maker":"MediaTek","family":"Dimensity","model":"Dimensity 8000","active":true},{"maker":"MediaTek","family":"Dimensity","model":"Dimensity 8100","active":true},{"maker":"MediaTek","family":"Dimensity","model":"Dimensity 8200","active":true},{"maker":"MediaTek","family":"Dimensity","model":"Dimensity 8300","active":true},{"maker":"MediaTek","family":"Dimensity","model":"Dimensity 9000","active":true},{"maker":"MediaTek","family":"Dimensity","model":"Dimensity 9200","active":true},{"maker":"MediaTek","family":"Dimensity","model":"Dimensity 9300","active":true},{"maker":"MediaTek","family":"Helio","model":"Helio P22","active":true},{"maker":"MediaTek","family":"Helio","model":"Helio P35","active":true},{"maker":"MediaTek","family":"Helio","model":"Helio G80","active":true},{"maker":"MediaTek","family":"Helio","model":"Helio G85","active":true},{"maker":"MediaTek","family":"Helio","model":"Helio G99","active":true},{"maker":"MediaTek","family":"Kompanio","model":"Kompanio 500","active":true},{"maker":"MediaTek","family":"Kompanio","model":"Kompanio 520","active":true},{"maker":"MediaTek","family":"Kompanio","model":"Kompanio 528","active":true},{"maker":"MediaTek","family":"Kompanio","model":"Kompanio 800","active":true},{"maker":"MediaTek","family":"Kompanio","model":"Kompanio 900T","active":true},{"maker":"Samsung","family":"Exynos","model":"Exynos 850","active":true},{"maker":"Samsung","family":"Exynos","model":"Exynos 9611","active":true},{"maker":"Samsung","family":"Exynos","model":"Exynos 980","active":true},{"maker":"Samsung","family":"Exynos","model":"Exynos 1080","active":true},{"maker":"Samsung","family":"Exynos","model":"Exynos 1280","active":true},{"maker":"Samsung","family":"Exynos","model":"Exynos 1380","active":true},{"maker":"Samsung","family":"Exynos","model":"Exynos 1480","active":true},{"maker":"Samsung","family":"Exynos","model":"Exynos 2100","active":true},{"maker":"Samsung","family":"Exynos","model":"Exynos 2200","active":true},{"maker":"Samsung","family":"Exynos","model":"Exynos 2400","active":true},{"maker":"Unisoc","family":"Tiger","model":"Tiger T310","active":true},{"maker":"Unisoc","family":"Tiger","model":"Tiger T606","active":true},{"maker":"Unisoc","family":"Tiger","model":"Tiger T610","active":true},{"maker":"Unisoc","family":"Tiger","model":"Tiger T616","active":true},{"maker":"Unisoc","family":"Tiger","model":"Tiger T618","active":true},{"maker":"Unisoc","family":"Tiger","model":"Tiger T700","active":true},{"maker":"Unisoc","family":"Tiger","model":"Tiger T820","active":true}]'::jsonb);
