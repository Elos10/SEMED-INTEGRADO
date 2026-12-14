create or replace function public.save_semed_shared_unit(p_id uuid,p_organization_id uuid,p_label text,p_code text,p_active boolean,p_parent_code text) returns uuid language plpgsql security invoker set search_path='' as $$
declare result uuid;
begin
 if auth.uid() is null then raise exception 'Sessão necessária.' using errcode='42501'; end if;
 if length(btrim(p_label))<2 or p_label is null or p_active is null then raise exception 'Nome e situação são obrigatórios.' using errcode='22023'; end if;
 if p_parent_code is not null and not exists(select 1 from public.semed_reference_catalogs where catalog='DIRECTORATE' and code=p_parent_code and active) then raise exception 'Vínculo superior inválido.' using errcode='22023'; end if;
 if p_id is null then
  insert into public.avalia_educational_units(organization_id,name,code,active) values(p_organization_id,btrim(p_label),p_code,p_active) returning id into result;
 else
  update public.avalia_educational_units set name=btrim(p_label),code=coalesce(p_code,code),active=p_active where id=p_id returning id into result;
 end if;
 if result is null then raise exception 'Cadastro não autorizado.' using errcode='42501'; end if;
 update public.semed_reference_catalogs set parent_code=p_parent_code,updated_at=now() where catalog='EDUCATIONAL_UNIT' and source_id=result;
 if not found then raise exception 'Vínculo compartilhado não disponível.' using errcode='42501'; end if;
 return result;
end $$;
