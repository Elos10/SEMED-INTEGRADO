revoke all on private.tecno_revision from public,anon,authenticated;
create policy tecno_revision_internal_only on private.tecno_revision for all to authenticated using(false) with check(false);
create index tecno_catalog_actor_idx on public.tecno_catalog(updated_by);
create index tecno_checks_actor_idx on public.tecno_checks(created_by);
create index tecno_equipment_actor_idx on public.tecno_equipment(created_by);
create index tecno_labels_actor_idx on public.tecno_labels(created_by);
create index tecno_movements_actor_idx on public.tecno_movements(created_by);
create index tecno_unit_settings_actor_idx on public.tecno_unit_settings(updated_by);
