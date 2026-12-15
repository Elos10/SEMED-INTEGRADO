-- Corporate account fields are never writable by the browser.
drop policy if exists semed_people_update_password_flag_self on public.semed_people;
revoke insert,update,delete,truncate,references,trigger on public.semed_people from public,anon,authenticated;
revoke update(must_change_password,password_changed_at) on public.semed_people from public,anon,authenticated;

create or replace function private.semed_password_changed()
returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.encrypted_password is distinct from old.encrypted_password
    and coalesce(new.encrypted_password,'')<>'' then
  update public.semed_people set must_change_password=false,password_changed_at=now(),updated_at=now()
  where user_id=new.id;
 end if;
 return new;
end $$;
revoke all on function private.semed_password_changed() from public,anon,authenticated;
create trigger semed_password_changed after update of encrypted_password on auth.users
for each row execute function private.semed_password_changed();

-- Compatibility endpoint. Only the Auth-owned password update can clear the flag.
create or replace function public.confirm_my_password_change()
returns void language plpgsql security invoker set search_path='' as $$
begin
 if auth.uid() is null or not exists(select 1 from public.semed_people
  where user_id=auth.uid() and not must_change_password and password_changed_at is not null)
 then raise exception 'A alteração da senha ainda não foi confirmada pelo serviço de autenticação.' using errcode='42501'; end if;
end $$;
revoke all on function public.confirm_my_password_change() from public,anon;
grant execute on function public.confirm_my_password_change() to authenticated;

create or replace function private.monitor_action(p_action text)
returns boolean language plpgsql stable security definer set search_path='' as $$
declare c jsonb:=public.get_my_access_context(); m jsonb;
begin
 if auth.uid() is null or c->'user'->>'id' is distinct from auth.uid()::text
 or c->'user'->>'active' is distinct from 'true' or coalesce((c->'user'->>'must_change_password')::boolean,true)
 or not exists(select 1 from public.monitor_profiles where user_id=auth.uid() and active)
 then return false; end if;
 select value into m from jsonb_array_elements(c->'modules') where value->>'code'='monitor';
 if m->'permissions'->>'view' is distinct from 'true' then return false; end if;
 if p_action not in ('view','create','edit','delete','admin','assign','export','approve') then return false; end if;
 if p_action not in ('view','export') and m->'scope'->>'mode'='READ_ONLY' then return false; end if;
 return coalesce((m->'permissions'->>p_action)::boolean,false)
   or coalesce((m->'permissions'->>'admin')::boolean,false);
end $$;
revoke all on function private.monitor_action(text) from public,anon;
grant execute on function private.monitor_action(text) to authenticated;

create or replace function private.monitor_record_allowed(p_data jsonb,p_creator uuid,p_action text)
returns boolean language plpgsql stable security definer set search_path='' as $$
declare c jsonb:=public.get_my_access_context(); m jsonb; s jsonb; mode text; v text; parent jsonb;
begin
 if not private.monitor_action(p_action) then return false; end if;
 select value into m from jsonb_array_elements(c->'modules') where value->>'code'='monitor';
 s:=coalesce(m->'scope','{}'::jsonb); mode:=s->>'mode'; v:=nullif(btrim(s->>'value'),'');
 if m->'permissions'->>'admin'='true' or mode='ALL' then return true; end if;
 if mode='OWN' then return p_creator=auth.uid(); end if;
 if mode='ASSIGNED' then return p_data->>'assignedTo'=auth.uid()::text or p_creator=auth.uid(); end if;
 -- Events and auxiliary collections may inherit their object's institutional area.
 select r.data into parent from public.monitor_records r
 where r.collection='objects' and r.id=p_data->>'objectId' limit 1;
 if nullif(p_data->>'objectId','') is not null then
  if parent is null then return false; end if;
  p_data:=parent;
 end if;
 if mode in ('AREA','DIRECTORATE','UNIT','READ_ONLY') and v is not null then
  return lower(v)=any(array[
   lower(p_data->>'area'),lower(p_data->>'directorate'),lower(p_data->>'unitId'),lower(p_data->>'unit_name'),
   lower(p_data->>'unit'),lower(p_data->>'unidade')
  ]);
 end if;
 return false;
end $$;
revoke all on function private.monitor_record_allowed(jsonb,uuid,text) from public,anon;
grant execute on function private.monitor_record_allowed(jsonb,uuid,text) to authenticated;

create or replace function private.monitor_role()
returns text language sql stable security definer set search_path='' as $$
 select case when role='administrador' and not private.monitor_action('admin') then 'consulta' else role end
 from public.monitor_profiles where user_id=auth.uid() and active and private.monitor_action('view')
$$;

drop policy if exists monitor_records_read on public.monitor_records;
create policy monitor_records_read on public.monitor_records for select to authenticated
using(private.monitor_record_allowed(data,created_by,'view'));
drop policy if exists monitor_records_insert on public.monitor_records;
create policy monitor_records_insert on public.monitor_records for insert to authenticated
with check(created_by=auth.uid() and private.monitor_record_allowed(data,created_by,'create'));
drop policy if exists monitor_records_update on public.monitor_records;
create policy monitor_records_update on public.monitor_records for update to authenticated
using(private.monitor_record_allowed(data,created_by,'edit') and
 (private.monitor_action('admin') or collection<>'events'
 or nullif(data->>'assignedTo','')=auth.uid()::text
 or (nullif(data->>'assignedTo','') is null and created_by=auth.uid())))
with check(updated_by=auth.uid() and private.monitor_record_allowed(data,created_by,case when active then 'edit' else 'delete' end));
revoke delete,truncate,references,trigger on public.monitor_records from public,anon,authenticated;

create or replace function private.monitor_preserve_identity()
returns trigger language plpgsql set search_path='' as $$
begin
 if new.id is distinct from old.id or new.collection is distinct from old.collection then
  raise exception 'A identificação original do registro é imutável.' using errcode='42501';
 end if;
 new.created_by:=old.created_by; new.created_at:=old.created_at;
 return new;
end $$;
create trigger monitor_preserve_identity before update on public.monitor_records
for each row execute function private.monitor_preserve_identity();

create or replace function private.monitor_financial_scope(p_collection text,p_object text,p_action text)
returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.monitor_records r where r.collection=p_collection and r.id=p_object
 and private.monitor_record_allowed(r.data,r.created_by,p_action))
$$;
revoke all on function private.monitor_financial_scope(text,text,text) from public,anon;
grant execute on function private.monitor_financial_scope(text,text,text) to authenticated;
create policy monitor_sources_scope_read on public.monitor_financial_sources as restrictive for select to authenticated using(private.monitor_financial_scope(object_collection,object_record_id,'view'));
create policy monitor_sources_scope_insert on public.monitor_financial_sources as restrictive for insert to authenticated with check(private.monitor_financial_scope(object_collection,object_record_id,'create'));
create policy monitor_sources_scope_update on public.monitor_financial_sources as restrictive for update to authenticated using(private.monitor_financial_scope(object_collection,object_record_id,'edit')) with check(private.monitor_financial_scope(object_collection,object_record_id,case when active then 'edit' else 'delete' end));
create policy monitor_budgets_scope_read on public.monitor_financial_annual_budgets as restrictive for select to authenticated using(private.monitor_financial_scope(object_collection,object_record_id,'view'));
create policy monitor_budgets_scope_insert on public.monitor_financial_annual_budgets as restrictive for insert to authenticated with check(private.monitor_financial_scope(object_collection,object_record_id,'create'));
create policy monitor_budgets_scope_update on public.monitor_financial_annual_budgets as restrictive for update to authenticated using(private.monitor_financial_scope(object_collection,object_record_id,'edit')) with check(private.monitor_financial_scope(object_collection,object_record_id,case when active then 'edit' else 'delete' end));
create policy monitor_processes_scope_read on public.monitor_financial_processes as restrictive for select to authenticated using(private.monitor_financial_scope(object_collection,object_record_id,'view'));
create policy monitor_processes_scope_insert on public.monitor_financial_processes as restrictive for insert to authenticated with check(private.monitor_financial_scope(object_collection,object_record_id,'create'));
create policy monitor_processes_scope_update on public.monitor_financial_processes as restrictive for update to authenticated using(private.monitor_financial_scope(object_collection,object_record_id,'edit')) with check(private.monitor_financial_scope(object_collection,object_record_id,case when active then 'edit' else 'delete' end));
create policy monitor_entries_scope_read on public.monitor_financial_entries as restrictive for select to authenticated using(private.monitor_financial_scope(object_collection,object_record_id,'view'));
create policy monitor_entries_scope_insert on public.monitor_financial_entries as restrictive for insert to authenticated with check(private.monitor_financial_scope(object_collection,object_record_id,'create'));
create policy monitor_entries_scope_update on public.monitor_financial_entries as restrictive for update to authenticated using(private.monitor_financial_scope(object_collection,object_record_id,'edit')) with check(private.monitor_financial_scope(object_collection,object_record_id,case when active then 'edit' else 'delete' end));
create policy monitor_financial_audit_scope on public.monitor_financial_audit as restrictive for select to authenticated using(private.monitor_financial_scope(coalesce(new_data->>'object_collection',old_data->>'object_collection','objects'),object_record_id,'view'));
