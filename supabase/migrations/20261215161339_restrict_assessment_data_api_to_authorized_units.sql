-- Defense in depth for direct Data API callers. Backend tenant policies are retained.
create or replace function private.avalia_action(p_action text)
returns boolean language plpgsql stable security definer set search_path='' as $$
declare c jsonb:=public.get_my_access_context(); m jsonb;
begin
 if auth.uid() is null or c->'user'->>'id' is distinct from auth.uid()::text
 or c->'user'->>'active' is distinct from 'true' or coalesce((c->'user'->>'must_change_password')::boolean,true)
 or not exists(select 1 from public.avalia_profiles where id=auth.uid() and active) then return false; end if;
 select value into m from jsonb_array_elements(c->'modules') where value->>'code'='avaliacoes';
 if m->'permissions'->>'view' is distinct from 'true' or p_action not in ('view','create','edit','delete','admin','export','approve') then return false; end if;
 if p_action not in ('view','export') and m->'scope'->>'mode'='READ_ONLY' then return false; end if;
 return coalesce((m->'permissions'->>p_action)::boolean,false) or coalesce((m->'permissions'->>'admin')::boolean,false);
end $$;
create or replace function private.avalia_unit_scope(p_unit uuid,p_action text)
returns boolean language plpgsql stable security definer set search_path='' as $$
declare c jsonb:=public.get_my_access_context(); m jsonb; u public.avalia_educational_units; v text; mode text; org uuid;
begin
 if not private.avalia_action(p_action) then return false; end if;
 select organization_id into org from public.avalia_profiles where id=auth.uid() and active;
 select * into u from public.avalia_educational_units where id=p_unit and organization_id=org;
 if u.id is null then return false; end if;
 select value into m from jsonb_array_elements(c->'modules') where value->>'code'='avaliacoes';
 mode:=m->'scope'->>'mode'; v:=nullif(btrim(coalesce(m->'scope'->>'value',m->'scope'->>'unit_id')),'');
 if mode='ALL' or m->'permissions'->>'admin'='true' then return true; end if;
 if mode in ('UNIT','READ_ONLY') and v is not null then return v=u.id::text or v=u.code or lower(v)=lower(u.name); end if;
 if mode is null or mode in ('OWN','ASSIGNED') then
  return exists(select 1 from public.avalia_unit_memberships where profile_id=auth.uid() and unit_id=p_unit);
 end if;
 return false;
end $$;
create or replace function private.avalia_assessment_scope(p_id uuid,p_action text)
returns boolean language sql stable security definer set search_path='' as $$
 select private.avalia_action(p_action) and exists(
  select 1 from public.avalia_assessments a join public.avalia_educational_units u on u.id=a.unit_id
  join public.avalia_profiles p on p.id=auth.uid() and p.active and p.organization_id=u.organization_id
  where a.id=p_id and (private.avalia_unit_scope(a.unit_id,p_action) or
   (p_action='view' and a.class_id is null and u.code='REDE' and exists(
    select 1 from public.avalia_educational_units own where own.organization_id=u.organization_id and private.avalia_unit_scope(own.id,'view')))))
$$;
create or replace function private.avalia_sheet_row_scope(p_assessment uuid,p_student uuid,p_action text)
returns boolean language sql stable security definer set search_path='' as $$
 select private.avalia_action(p_action) and exists(
  select 1 from public.avalia_assessments a join public.avalia_educational_units u on u.id=a.unit_id
  where a.id=p_assessment and (
   (p_student is null and private.avalia_unit_scope(a.unit_id,p_action)) or
   exists(select 1 from public.avalia_students s join public.avalia_school_classes k on k.id=s.class_id
    join public.avalia_educational_units su on su.id=k.unit_id where s.id=p_student and su.organization_id=u.organization_id
    and (a.unit_id=k.unit_id or (a.class_id is null and u.code='REDE'))
    and private.avalia_unit_scope(k.unit_id,p_action))))
$$;
create or replace function private.avalia_sheet_scope(p_id uuid,p_action text)
returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.avalia_answer_sheets s where s.id=p_id and private.avalia_sheet_row_scope(s.assessment_id,s.student_id,p_action))
$$;
create or replace function private.avalia_processing_scope(p_id uuid,p_action text)
returns boolean language sql stable security definer set search_path='' as $$
 select private.avalia_action(p_action) and exists(select 1 from public.avalia_reading_processings p where p.id=p_id
 and ((p.sheet_id is null and p.uploaded_by=auth.uid()) or private.avalia_sheet_scope(p.sheet_id,p_action)))
$$;
revoke all on function private.avalia_action(text),private.avalia_unit_scope(uuid,text),
 private.avalia_assessment_scope(uuid,text),private.avalia_sheet_row_scope(uuid,uuid,text),
 private.avalia_sheet_scope(uuid,text),private.avalia_processing_scope(uuid,text) from public,anon;
grant execute on function private.avalia_action(text),private.avalia_unit_scope(uuid,text),
 private.avalia_assessment_scope(uuid,text),private.avalia_sheet_row_scope(uuid,uuid,text),
 private.avalia_sheet_scope(uuid,text),private.avalia_processing_scope(uuid,text) to authenticated;

-- Restrictive policies cannot be bypassed by the existing permissive organization policies.
create policy avalia_scope_classes_select on public.avalia_school_classes as restrictive for select to authenticated using(private.avalia_unit_scope(unit_id,'view'));
create policy avalia_scope_classes_insert on public.avalia_school_classes as restrictive for insert to authenticated with check(private.avalia_unit_scope(unit_id,'create'));
create policy avalia_scope_classes_update on public.avalia_school_classes as restrictive for update to authenticated using(private.avalia_unit_scope(unit_id,'edit')) with check(private.avalia_unit_scope(unit_id,'edit'));
create policy avalia_scope_classes_delete on public.avalia_school_classes as restrictive for delete to authenticated using(private.avalia_unit_scope(unit_id,'delete'));

create policy avalia_scope_students_select on public.avalia_students as restrictive for select to authenticated using(exists(select 1 from public.avalia_school_classes k where k.id=class_id and private.avalia_unit_scope(k.unit_id,'view')));
create policy avalia_scope_students_insert on public.avalia_students as restrictive for insert to authenticated with check(exists(select 1 from public.avalia_school_classes k where k.id=class_id and private.avalia_unit_scope(k.unit_id,'create')));
create policy avalia_scope_students_update on public.avalia_students as restrictive for update to authenticated using(exists(select 1 from public.avalia_school_classes k where k.id=class_id and private.avalia_unit_scope(k.unit_id,'edit'))) with check(exists(select 1 from public.avalia_school_classes k where k.id=class_id and private.avalia_unit_scope(k.unit_id,'edit')));
create policy avalia_scope_students_delete on public.avalia_students as restrictive for delete to authenticated using(exists(select 1 from public.avalia_school_classes k where k.id=class_id and private.avalia_unit_scope(k.unit_id,'delete')));

create policy avalia_scope_assessments_select on public.avalia_assessments as restrictive for select to authenticated using(private.avalia_assessment_scope(id,'view'));
create policy avalia_scope_assessments_insert on public.avalia_assessments as restrictive for insert to authenticated with check(private.avalia_unit_scope(unit_id,'create'));
create policy avalia_scope_assessments_update on public.avalia_assessments as restrictive for update to authenticated using(private.avalia_unit_scope(unit_id,'edit')) with check(private.avalia_unit_scope(unit_id,'edit'));
create policy avalia_scope_assessments_delete on public.avalia_assessments as restrictive for delete to authenticated using(private.avalia_unit_scope(unit_id,'delete'));

create policy avalia_scope_keys_select on public.avalia_official_answers as restrictive for select to authenticated using(private.avalia_assessment_scope(assessment_id,'view'));
create policy avalia_scope_keys_insert on public.avalia_official_answers as restrictive for insert to authenticated with check(private.avalia_assessment_scope(assessment_id,'create'));
create policy avalia_scope_keys_update on public.avalia_official_answers as restrictive for update to authenticated using(private.avalia_assessment_scope(assessment_id,'edit')) with check(private.avalia_assessment_scope(assessment_id,'edit'));
create policy avalia_scope_keys_delete on public.avalia_official_answers as restrictive for delete to authenticated using(private.avalia_assessment_scope(assessment_id,'delete'));

create policy avalia_scope_sheets_select on public.avalia_answer_sheets as restrictive for select to authenticated using(private.avalia_sheet_row_scope(assessment_id,student_id,'view'));
create policy avalia_scope_sheets_insert on public.avalia_answer_sheets as restrictive for insert to authenticated with check(private.avalia_sheet_row_scope(assessment_id,student_id,'create'));
create policy avalia_scope_sheets_update on public.avalia_answer_sheets as restrictive for update to authenticated using(private.avalia_sheet_row_scope(assessment_id,student_id,'edit')) with check(private.avalia_sheet_row_scope(assessment_id,student_id,'edit'));
create policy avalia_scope_sheets_delete on public.avalia_answer_sheets as restrictive for delete to authenticated using(private.avalia_sheet_row_scope(assessment_id,student_id,'delete'));

create policy avalia_scope_processings_select on public.avalia_reading_processings as restrictive for select to authenticated using(private.avalia_action('view') and ((sheet_id is null and uploaded_by=auth.uid()) or private.avalia_sheet_scope(sheet_id,'view')));
create policy avalia_scope_processings_insert on public.avalia_reading_processings as restrictive for insert to authenticated with check(private.avalia_action('create') and uploaded_by=auth.uid() and (sheet_id is null or private.avalia_sheet_scope(sheet_id,'view')));
create policy avalia_scope_processings_update on public.avalia_reading_processings as restrictive for update to authenticated using(private.avalia_processing_scope(id,'edit')) with check(private.avalia_action('edit') and ((sheet_id is null and uploaded_by=auth.uid()) or private.avalia_sheet_scope(sheet_id,'edit')));
create policy avalia_scope_processings_delete on public.avalia_reading_processings as restrictive for delete to authenticated using(private.avalia_processing_scope(id,'delete'));

create policy avalia_scope_answers_select on public.avalia_student_answers as restrictive for select to authenticated using(private.avalia_processing_scope(processing_id,'view'));
create policy avalia_scope_answers_insert on public.avalia_student_answers as restrictive for insert to authenticated with check(private.avalia_processing_scope(processing_id,'create'));
create policy avalia_scope_answers_update on public.avalia_student_answers as restrictive for update to authenticated using(private.avalia_processing_scope(processing_id,'edit')) with check(private.avalia_processing_scope(processing_id,'edit'));
create policy avalia_scope_answers_delete on public.avalia_student_answers as restrictive for delete to authenticated using(private.avalia_processing_scope(processing_id,'delete'));
create policy avalia_scope_results_select on public.avalia_results as restrictive for select to authenticated using(private.avalia_sheet_scope(sheet_id,'view'));

create policy avalia_scope_profiles_select on public.avalia_profiles as restrictive for select to authenticated using(private.avalia_action('view') and (id=auth.uid() or private.avalia_action('admin')));
create policy avalia_scope_memberships_select on public.avalia_unit_memberships as restrictive for select to authenticated using((profile_id=auth.uid() and private.avalia_unit_scope(unit_id,'view')) or private.avalia_action('admin'));
