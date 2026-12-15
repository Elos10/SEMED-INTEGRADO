import { createClient } from "npm:@supabase/supabase-js@2.57.4";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const headers = { ...corsHeaders, "Content-Type": "application/json" };
const respond = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers });
const strongPassword = (value: string) => /(?=.*[A-Za-z])(?=.*\d)(?=.*[^A-Za-z0-9]).{8,}/.test(value);
const DETIC_EMAIL = "detic@uberabadigital.com.br";
const INSTITUTIONAL_STRUCTURE: Record<string, readonly string[]> = {
  "Gabinete": ["GABINETE DO(A) SECRETÁRIO(A)", "SECRETÁRIO(A) ADJUNTO(A)", "ASSESSORIA DE COMUNICAÇÃO", "ASSESSORIA JURÍDICA", "NÚCLEOS DE TRABALHO"],
  "Diretoria de Ensino": ["DIRETORIA DE ENSINO", "DEPARTAMENTO DE EDUCAÇÃO FÍSICA ESCOLAR", "DEPARTAMENTO DE EDUCAÇÃO INFANTIL", "DEPARTAMENTO DE EDUCAÇÃO TECNOLÓGICA", "DEPARTAMENTO DE ENSINO FUNDAMENTAL", "DEPARTAMENTO DE INSPEÇÃO ESCOLAR", "DEPARTAMENTO DE FORMAÇÃO PROFISSIONAL", "SEÇÃO DE MANUTENÇÃO DE COMPUTADORES", "SEÇÃO DE PARADESPORTO EDUCACIONAL", "CASA DO EDUCADOR", "POLO UAB"],
  "Diretoria de Apoio à Educação Básica": ["DIRETORIA DE APOIO À EDUCAÇÃO BÁSICA", "DEPARTAMENTO DE ARTE E CULTURA", "DEPARTAMENTO DE BIBLIOTECAS", "DEPARTAMENTO DE EDUCAÇÃO INCLUSIVA", "CEMEA ABADIA", "CEU DAS ARTES", "SEÇÃO DE ASSISTÊNCIA AO EDUCANDO", "SEÇÃO DE ATENDIMENTO ESPECIALIZADO", "SEÇÃO DE BIBLIOTECAS ESCOLARES", "SEÇÃO DE REFERÊNCIA, PROCESSAMENTO TÉCNICO E DESENVOLVIMENTO DE ACERVOS"],
  "Diretoria de Logística": ["DIRETORIA DE LOGÍSTICA", "DEPARTAMENTO DE GESTÃO DE PESSOAL", "DEPARTAMENTO DE MANUTENÇÃO E INFRAESTRUTURA ESCOLAR", "DEPARTAMENTO DE TRANSPORTE", "SEÇÃO DE ALIMENTAÇÃO ESCOLAR", "SEÇÃO DE PATRIMÔNIO", "SEÇÃO DE PROVIMENTO DE PESSOAL", "SEÇÃO DE ACOMPANHAMENTO E SUPORTE DE PESSOAL", "SEÇÃO DE TRANSPORTE ESCOLAR URBANO"],
  "Diretoria de Planejamento, Gestão e Finanças": ["DIRETORIA DE PLANEJAMENTO, GESTÃO E FINANÇAS", "DEPARTAMENTO DE PLANEJAMENTO, GESTÃO, PROJETOS E CONVÊNIOS", "DEPARTAMENTO DE PROJETOS ESPECIAIS", "SEÇÃO DE CONTROLE DE CONTRATOS", "SEÇÃO DE CONVÊNIOS E RECURSOS", "SEÇÃO DE PLANEJAMENTO FINANCEIRO E ORÇAMENTÁRIO", "SEÇÃO DE MONITORAMENTO DE PROCESSOS LICITATÓRIOS"],
};
const USER_AREAS = Object.keys(INSTITUTIONAL_STRUCTURE);
const JOB_TITLES = ["Secretário(a)", "Secretário(a) Adjunto(a)", "Assessor(a)", "Diretor(a) de Diretoria", "Chefe de Departamento", "Chefe de Seção", "Diretor(a) de Unidade", "Vice-Diretor(a) de Unidade", "Coordenador(a) Pedagógico(a)", "Administrativo"];
const MODULE_ROLES: Record<string, readonly string[]> = {
  tecnoinventario: ["ADMINISTRADOR", "OPERADOR", "INVENTARISTA"],
  avaliacoes: ["ADMINISTRADOR", "GESTOR DA REDE", "GESTOR DE UNIDADE", "PROFESSOR", "OPERADOR", "CONSULTA"],
  monitor: ["administrador", "gabinete", "assessoria", "diretoria", "departamento", "secao", "servidor"],
  comunicacao: ["administrador", "gestor", "emissor", "destinatario", "auditoria", "publicador"],
  incidentes: ["REGISTRADOR", "GESTOR DE UNIDADE", "GESTÃO CENTRAL", "ADMINISTRADOR"],
};
const SCOPE_MODES = new Set(["ALL", "DIRECTORATE", "AREA", "UNIT", "TEAM", "OWN", "ASSIGNED", "READ_ONLY"]);
const SCOPES_REQUIRING_REFERENCE = new Set(["DIRECTORATE", "AREA", "UNIT"]);

function validateTecnoTier(profiles: string[], roles: Record<string, any>, overrides: Record<string, any>) {
  const tier = profiles.includes("ADMIN_GERAL") || profiles.includes("TECNO_ADMIN") ? "ADMINISTRADOR"
    : profiles.includes("TECNO_UNIDADE") ? "OPERADOR" : profiles.includes("TECNO_CONSULTA") ? "INVENTARISTA" : "";
  const configured = roles.tecnoinventario;
  if (configured?.roleCode === "OPERADOR DE UNIDADE") configured.roleCode = "OPERADOR";
  if (configured?.roleCode === "CONSULTA") configured.roleCode = "INVENTARISTA";
  if (configured?.roleCode && configured.roleCode !== tier) throw new Error("TecnoInventário: o papel deve corresponder ao perfil selecionado.");
  const grant = overrides.tecnoinventario || {};
  const allowed = tier === "ADMINISTRADOR" ? ["can_view","can_create","can_edit","can_delete","can_approve","can_admin","can_assign","can_export","can_view_sensitive"]
    : tier === "OPERADOR" ? ["can_view","can_create","can_export"] : tier === "INVENTARISTA" ? ["can_view","can_export"] : [];
  for (const key of ["can_view","can_create","can_edit","can_delete","can_approve","can_admin","can_assign","can_export","can_view_sensitive"]) {
    if (grant[key] === true && !allowed.includes(key)) throw new Error("TecnoInventário: permissão incompatível com o nível " + (tier || "sem acesso") + ".");
  }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return respond({ error: "Método não permitido." }, 405);

  try {
    const authHeader = req.headers.get("Authorization") || "";
    const token = authHeader.replace(/^Bearer\s+/i, "");
    if (!token) return respond({ error: "Autenticação obrigatória." }, 401);

    const url = Deno.env.get("SUPABASE_URL")!;
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const userClient = createClient(url, anonKey, { global: { headers: { Authorization: authHeader } } });
    const { data: { user }, error: userError } = await userClient.auth.getUser(token);
    if (userError || !user || String(user.email || "").toLowerCase() !== DETIC_EMAIL) {
      return respond({ error: "Apenas o administrador DETIC pode gerenciar usuários." }, 403);
    }
    const { data: context, error: contextError } = await userClient.rpc('get_my_access_context');
    if (contextError || context?.user?.id !== user.id || context?.portal_admin !== true || context.user.must_change_password || (context.security?.mfa_required && context.security?.mfa_verified !== true)) {
      return respond({ error: 'Conclua a verificação de segurança no Portal antes de gerenciar usuários.' }, 403);
    }

    const admin = createClient(url, serviceKey, { auth: { autoRefreshToken: false, persistSession: false } });
    const { data: actor } = await admin.from("semed_people").select("active,account_status,access_starts_at,access_ends_at").eq("user_id", user.id).maybeSingle();
    const today = new Date().toISOString().slice(0, 10);
    if (!actor?.active || actor.account_status !== "ACTIVE" || (actor.access_starts_at && actor.access_starts_at > today) || (actor.access_ends_at && actor.access_ends_at < today)) {
      return respond({ error: "Administrador corporativo sem acesso vigente." }, 403);
    }

    const input = await req.json().catch(() => ({}));
    const action = String(input.action || "list");

    if (action === "list") {
      const [people, profiles, modules, assignments, permissions, roles, overrides, links] = await Promise.all([
        admin.from("semed_people").select("user_id,email,full_name,area,directorate,unit_name,job_title,manager_name,account_status,access_starts_at,access_ends_at,active,must_change_password,password_changed_at,created_at").order("full_name"),
        admin.from("semed_profiles").select("id,code,name,description,active").eq("active", true).order("name"),
        admin.from("semed_modules").select("id,code,name,description,display_order").eq("active", true).order("display_order"),
        admin.from("semed_user_profiles").select("user_id,profile_id,active").eq("active", true),
        admin.from("semed_profile_module_permissions").select("profile_id,module_id,can_view,can_create,can_edit,can_delete,can_approve,can_admin,can_assign,can_export,can_view_sensitive"),
        admin.from("semed_user_module_roles").select("user_id,module_id,role_code,scope,active").eq("active", true),
        admin.from("semed_user_module_overrides").select("user_id,module_id,can_view,can_create,can_edit,can_delete,can_approve,can_admin,can_assign,can_export,can_view_sensitive,scope,expires_at,active").eq("active", true),
        admin.from("semed_person_links").select("id,user_id,link_kind,area,directorate,unit_name,job_title,manager_name,starts_at,ends_at,active").eq("active", true).order("link_kind").order("created_at"),
      ]);
      for (const result of [people, profiles, modules, assignments, permissions, roles, overrides, links]) if (result.error) throw result.error;
      return respond({ users: people.data, profiles: profiles.data, modules: modules.data, assignments: assignments.data, profilePermissions: permissions.data, moduleRoles: roles.data, accessOverrides: overrides.data, institutionalLinks: links.data });
    }

    if (action !== "save") return respond({ error: "Ação inválida." }, 400);
    const uid = input.uid ? String(input.uid) : "";
    const email = String(input.email || "").trim().toLowerCase();
    const fullName = String(input.fullName || "").trim();
    const requestedLinks = (Array.isArray(input.institutionalLinks) ? input.institutionalLinks : []).map((raw: any, index: number) => ({
      linkKind: String(raw?.linkKind || (index === 0 ? "PRIMARY" : "COMPLEMENTARY")).toUpperCase(),
      area: String(raw?.area || "").trim(),
      directorate: String(raw?.directorate || "").trim(),
      unitName: String(raw?.unitName || "").trim(),
      jobTitle: String(raw?.jobTitle || "").trim(),
      managerName: String(raw?.managerName || "").trim(),
      startsAt: raw?.startsAt ? String(raw.startsAt) : null,
      endsAt: raw?.endsAt ? String(raw.endsAt) : null,
    }));
    if (!requestedLinks.length) requestedLinks.push({
      linkKind: "PRIMARY", area: String(input.area || "").trim(), directorate: String(input.directorate || "").trim(),
      unitName: String(input.unitName || "").trim(), jobTitle: String(input.jobTitle || "").trim(),
      managerName: String(input.managerName || "").trim(), startsAt: input.accessStartsAt ? String(input.accessStartsAt) : null,
      endsAt: input.accessEndsAt ? String(input.accessEndsAt) : null,
    });
    const primaryLinks = requestedLinks.filter((link: any) => link.linkKind === "PRIMARY");
    if (primaryLinks.length !== 1) throw new Error("Informe exatamente um vínculo institucional principal.");
    for (const link of requestedLinks) {
      if (!['PRIMARY','COMPLEMENTARY','TEMPORARY'].includes(link.linkKind)) throw new Error("Tipo de vínculo institucional inválido.");
      if (!USER_AREAS.includes(link.area) || link.directorate !== link.area) throw new Error("Área e Diretoria devem representar o mesmo vínculo institucional.");
      if (!(INSTITUTIONAL_STRUCTURE[link.directorate] || []).includes(link.unitName)) throw new Error("Unidade/Estabelecimento incompatível com a diretoria selecionada.");
      if (!JOB_TITLES.includes(link.jobTitle) && !uid) throw new Error("Cargo ou função inválido.");
      if (link.startsAt && link.endsAt && link.endsAt < link.startsAt) throw new Error("O fim da vigência de um vínculo não pode ser anterior ao início.");
    }
    const primaryLink = primaryLinks[0];
    const { area, directorate, unitName, jobTitle, managerName } = primaryLink;
    const accountStatus = String(input.accountStatus || (input.active === false ? "INACTIVE" : "ACTIVE")).toUpperCase();
    const accessStartsAt = input.accessStartsAt ? String(input.accessStartsAt) : null;
    const accessEndsAt = input.accessEndsAt ? String(input.accessEndsAt) : null;
    const temporaryPassword = String(input.temporaryPassword || "");
    const active = input.active !== false && accountStatus === "ACTIVE";
    const requestedProfiles = [...new Set((Array.isArray(input.profileCodes) ? input.profileCodes : []).map(String))];
    const requestedRoles = input.moduleRoles && typeof input.moduleRoles === "object" ? input.moduleRoles : {};
    const requestedOverrides = input.accessOverrides && typeof input.accessOverrides === "object" ? input.accessOverrides : {};

    if (!email || !fullName || !area || !requestedProfiles.length) throw new Error("Nome, e-mail, vínculo principal e ao menos um perfil são obrigatórios.");
    if (!['ACTIVE', 'SUSPENDED', 'INACTIVE'].includes(accountStatus)) throw new Error("Situação da conta inválida.");
    if (accessStartsAt && accessEndsAt && accessEndsAt < accessStartsAt) throw new Error("O fim da vigência não pode ser anterior ao início.");
    if (!uid && !strongPassword(temporaryPassword)) throw new Error("A senha temporária deve ter 8 caracteres, letra, número e símbolo.");
    if (uid && temporaryPassword && !strongPassword(temporaryPassword)) throw new Error("A nova senha temporária não atende aos requisitos de segurança.");
    if (email !== DETIC_EMAIL && requestedProfiles.includes("ADMIN_GERAL")) throw new Error("O perfil Administrador Geral é exclusivo do usuário DETIC.");
    validateTecnoTier(requestedProfiles, requestedRoles, requestedOverrides);
    if (uid === user.id && (!active || email !== DETIC_EMAIL || !requestedProfiles.includes("ADMIN_GERAL"))) {
      throw new Error("O administrador DETIC não pode remover o próprio acesso administrativo.");
    }
    for (const [moduleCode, configuredValue] of Object.entries(requestedRoles)) {
      const configured = configuredValue && typeof configuredValue === "object" ? configuredValue as Record<string, any> : {};
      const roleCode = String(configured.roleCode || "");
      if (roleCode && !(MODULE_ROLES[moduleCode] || []).includes(roleCode)) throw new Error(`Papel inválido para o sistema ${moduleCode}.`);
    }
    for (const [moduleCode, configuredValue] of Object.entries(requestedOverrides)) {
      const configured = configuredValue && typeof configuredValue === "object" ? configuredValue as Record<string, any> : {};
      const scope = configured.scope && typeof configured.scope === "object" ? configured.scope : {};
      const scopeMode = String(scope.mode || "ALL");
      if (moduleCode === "tecnoinventario" && configured.can_view) {
        if (!["ALL", "UNIT", "READ_ONLY"].includes(scopeMode)) throw new Error("TecnoInventário: selecione alcance global, por unidade ou consulta por unidade.");
        if (scopeMode !== "ALL" && !String(scope.value || "").trim()) throw new Error("TecnoInventário: informe a unidade autorizada.");
      }
      if (!SCOPE_MODES.has(scopeMode)) throw new Error(`Alcance inválido para o sistema ${moduleCode}.`);
      if (configured.can_view && SCOPES_REQUIRING_REFERENCE.has(scopeMode) && !String(scope.value || "").trim()) throw new Error(`Informe a referência do alcance para o sistema ${moduleCode}.`);
      const elevated = ["can_create", "can_edit", "can_delete", "can_approve", "can_admin", "can_assign", "can_export", "can_view_sensitive"].some((key) => configured[key] === true);
      if (elevated && configured.can_view !== true) throw new Error(`O sistema ${moduleCode} possui operações liberadas sem permissão de acesso.`);
    }

    const { data: allowedProfiles, error: profileError } = await admin.from("semed_profiles").select("id,code").in("code", requestedProfiles).eq("active", true);
    if (profileError) throw profileError;
    if ((allowedProfiles || []).length !== requestedProfiles.length) throw new Error("Um ou mais perfis são inválidos.");

    let target;
    if (uid) {
      const attributes: Record<string, unknown> = { email, email_confirm: true, user_metadata: { full_name: fullName }, ban_duration: active ? "none" : "876000h" };
      if (temporaryPassword) attributes.password = temporaryPassword;
      const { data, error } = await admin.auth.admin.updateUserById(uid, attributes);
      if (error) throw error;
      target = data.user;
    } else {
      const { data, error } = await admin.auth.admin.createUser({
        email, password: temporaryPassword, email_confirm: true, user_metadata: { full_name: fullName },
      });
      if (error) throw error;
      target = data.user;
    }
    if (!target) throw new Error("Usuário não retornado pelo Supabase Auth.");

    const mustChange = !uid || Boolean(temporaryPassword);
    const { error: personError } = await admin.from("semed_people").upsert({
      user_id: target.id, email, full_name: fullName, area, directorate: directorate || null,
      unit_name: unitName || null, job_title: jobTitle || null, manager_name: managerName || null,
      account_status: accountStatus, access_starts_at: accessStartsAt, access_ends_at: accessEndsAt, active,
      must_change_password: mustChange,
      password_changed_at: mustChange ? null : undefined,
      updated_at: new Date().toISOString(),
    });
    if (personError) throw personError;

    const { error: deleteLinksError } = await admin.from("semed_person_links").delete().eq("user_id", target.id);
    if (deleteLinksError) throw deleteLinksError;
    const { error: insertLinksError } = await admin.from("semed_person_links").insert(requestedLinks.map((link: any) => ({
      user_id: target.id, link_kind: link.linkKind, area: link.area, directorate: link.directorate || null,
      unit_name: link.unitName || null, job_title: link.jobTitle || null, manager_name: link.managerName || null,
      starts_at: link.startsAt, ends_at: link.endsAt, active: true, created_by: user.id,
    })));
    if (insertLinksError) throw insertLinksError;

    const { error: deleteProfilesError } = await admin.from("semed_user_profiles").delete().eq("user_id", target.id);
    if (deleteProfilesError) throw deleteProfilesError;
    const { error: insertProfilesError } = await admin.from("semed_user_profiles").insert(
      (allowedProfiles || []).map((profile) => ({ user_id: target.id, profile_id: profile.id, active: true })),
    );
    if (insertProfilesError) throw insertProfilesError;

    const { data: permittedModules, error: permissionsError } = await admin
      .from("semed_profile_module_permissions").select("module_id").in("profile_id", (allowedProfiles || []).map((profile) => profile.id)).eq("can_view", true);
    if (permissionsError) throw permissionsError;
    const moduleIds = [...new Set((permittedModules || []).map((item) => item.module_id))];
    const { data: moduleRows, error: moduleError } = await admin.from("semed_modules").select("id,code").in("id", moduleIds).eq("active", true);
    if (moduleError) throw moduleError;

    await admin.from("semed_user_module_roles").delete().eq("user_id", target.id);
    const roleRows = (moduleRows || []).map((module) => {
      const configured = requestedRoles[module.code] || {};
      const roleCode = String(configured.roleCode || "");
      if (roleCode && !(MODULE_ROLES[module.code] || []).includes(roleCode)) throw new Error(`Papel inválido para o sistema ${module.code}.`);
      return { user_id: target.id, module_id: module.id, role_code: roleCode, scope: configured.scope || {}, active: true, managed_by: user.id };
    }).filter((row) => row?.role_code);
    if (roleRows.length) {
      const { error } = await admin.from("semed_user_module_roles").insert(roleRows);
      if (error) throw error;
    }

    const { error: deleteOverridesError } = await admin.from("semed_user_module_overrides").delete().eq("user_id", target.id);
    if (deleteOverridesError) throw deleteOverridesError;
    const permissionKeys = ["can_view", "can_create", "can_edit", "can_delete", "can_approve", "can_admin", "can_assign", "can_export", "can_view_sensitive"] as const;
    const overrideRows = (moduleRows || []).map((module) => {
      const configured = requestedOverrides[module.code];
      if (!configured || typeof configured !== "object") return null;
      const scope = configured.scope && typeof configured.scope === "object" ? configured.scope : {};
      const scopeMode = String(scope.mode || "ALL");
      const scopeValue = String(scope.value || "").trim();
      if (!SCOPE_MODES.has(scopeMode)) throw new Error(`Alcance inválido para o sistema ${module.code}.`);
      if (configured.can_view && SCOPES_REQUIRING_REFERENCE.has(scopeMode) && !scopeValue) throw new Error(`Informe a referência do alcance para o sistema ${module.code}.`);
      const elevated = permissionKeys.some((key) => key !== "can_view" && configured[key] === true);
      if (elevated && configured.can_view !== true) throw new Error(`O sistema ${module.code} possui operações liberadas sem permissão de acesso.`);
      const row: Record<string, unknown> = {
        user_id: target.id, module_id: module.id, active: true, managed_by: user.id,
        scope,
        expires_at: configured.expiresAt || null,
      };
      for (const key of permissionKeys) row[key] = typeof configured[key] === "boolean" ? configured[key] : null;
      return row;
    }).filter(Boolean);
    if (overrideRows.length) {
      const { error } = await admin.from("semed_user_module_overrides").insert(overrideRows);
      if (error) throw error;
    }

    const roleFor = (code: string, fallback: string) => String(requestedRoles[code]?.roleCode || fallback);
    const allowedCodes = new Set((moduleRows || []).map((module) => module.code));

    if (allowedCodes.has("monitor")) {
      const { error } = await admin.from("monitor_profiles").upsert({ user_id: target.id, full_name: fullName, email, area, role: roleFor("monitor", "servidor"), active, updated_by: user.id, updated_at: new Date().toISOString() });
      if (error) throw error;
    } else await admin.from("monitor_profiles").update({ active: false, updated_by: user.id }).eq("user_id", target.id);

    await admin.from("semed_audit").insert({
      user_id: user.id, module_code: "portal", action: uid ? "UPDATE_USER_ACCESS" : "CREATE_USER_ACCESS",
      entity_type: "auth.users", entity_id: target.id,
      metadata: { email, fullName, area, directorate, unitName, jobTitle, managerName, institutionalLinkCount: requestedLinks.length, accountStatus, accessStartsAt, accessEndsAt, active, profileCodes: requestedProfiles, moduleOverrides: Object.keys(requestedOverrides), passwordReset: Boolean(temporaryPassword) },
    });

    return respond({ user: { user_id: target.id, email, full_name: fullName, area, directorate, unit_name: unitName, job_title: jobTitle, manager_name: managerName, account_status: accountStatus, access_starts_at: accessStartsAt, access_ends_at: accessEndsAt, active, must_change_password: mustChange } });
  } catch (error) {
    return respond({ error: error instanceof Error ? error.message : String(error) }, 400);
  }
});
