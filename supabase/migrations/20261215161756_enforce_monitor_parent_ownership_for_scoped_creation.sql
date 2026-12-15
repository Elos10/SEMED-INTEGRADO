create or replace function private.monitor_record_allowed(p_data jsonb,p_creator uuid,p_action text)
returns boolean language plpgsql stable security definer set search_path='' as $$
declare c jsonb:=public.get_my_access_context(); m jsonb; s jsonb; mode text; v text; parent jsonb; parent_creator uuid;
begin
 if not private.monitor_action(p_action) then return false; end if;
 select value into m from jsonb_array_elements(c->'modules') where value->>'code'='monitor';
 s:=coalesce(m->'scope','{}'::jsonb); mode:=s->>'mode'; v:=nullif(btrim(s->>'value'),'');
 if m->'permissions'->>'admin'='true' or mode='ALL' then return true; end if;
 -- Events and auxiliary collections may inherit their object's institutional area.
 select r.data,r.created_by into parent,parent_creator from public.monitor_records r
 where r.collection='objects' and r.id=p_data->>'objectId' limit 1;
 if nullif(p_data->>'objectId','') is not null then
  if parent is null then return false; end if;
  if mode='OWN' and parent_creator is distinct from auth.uid() then return false; end if;
  if mode='ASSIGNED' and p_action='create'
   and parent_creator is distinct from auth.uid() and parent->>'assignedTo' is distinct from auth.uid()::text then return false; end if;
 end if;
 if mode='OWN' then return p_creator=auth.uid(); end if;
 if mode='ASSIGNED' then return p_data->>'assignedTo'=auth.uid()::text or p_creator=auth.uid(); end if;
 if parent is not null then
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
