-- TARGET: central portal project mqzaaelyiskwshqjwaxy, NOT CREI source database.
insert into public.semed_profiles(code,name,description,active)
values('BUSCA_ATIVA_ACOMPANHAMENTO','Busca Ativa — Acompanhamento institucional (DAEB/CREI)','Consulta das solicitações enviadas, andamentos públicos e impressão. Não libera gestão SAE ou notas internas.',true)
on conflict(code) do update set name=excluded.name,description=excluded.description;
-- CREI access is recognized by this profile code in the portal shell and gateway.
-- No unrelated Comunicação/Incidentes permission is granted.
