import { createClient } from "https://esm.sh/@supabase/supabase-js@2.57.4";
import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } from "/supabase-config.js";
import { installSuggestionLists } from "/suggestion-lists.js";
import { loadAccessContext } from "/portal-access-policy.js";
import { installIdleLock } from "/portal-idle-lock.js";
import { createPortalMfaFlow, PORTAL_MFA_REQUIRED } from "/portal-entry-state.js";

if (document.body) installSuggestionLists();
else document.addEventListener("DOMContentLoaded", () => installSuggestionLists(), { once: true });

const CLIENT_KEY = Symbol.for("semed.portal.supabase");
export const ACCESS_CACHE_KEY = "semed.access-context.v3";
export const ACCESS_CACHE_TTL = 60_000;

export const MODULE_ROUTES = Object.freeze({
  avaliacoes: "/avaliacoes/",
  monitor: "/modules/monitor/",
  comunicacao: "/comunicacao/",
  inteligencia: "/modules/inteligencia/",
  tecnoinventario: "/modules/tecnoinventario/",
});

const routeEntries = Object.entries(MODULE_ROUTES);
let contextRequest;
let contextRequestUser;
let contextGeneration = 0;
const referenceCatalogCache = new Map();

export function getPortalClient() {
  if (!globalThis[CLIENT_KEY]) {
    globalThis[CLIENT_KEY] = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
      global: { fetch: (...args) => globalThis.fetch(...args) },
    });
    installIdleLock({ client: globalThis[CLIENT_KEY], url: SUPABASE_URL, key: SUPABASE_PUBLISHABLE_KEY });
    let observedUserId;
    globalThis[CLIENT_KEY].auth.onAuthStateChange((event, session) => {
      const userId = session?.user?.id || null;
      if (event === "SIGNED_OUT" || (observedUserId !== undefined && userId !== observedUserId)) invalidateAccessContext();
      observedUserId = userId;
    });
  }
  return globalThis[CLIENT_KEY];
}

export function moduleCodeFromPath(pathname = location.pathname) {
  const normalized = `/${String(pathname || "").replace(/^\/+|\/+$/g, "")}/`.toLowerCase();
  return routeEntries.find(([, route]) => normalized.startsWith(route.toLowerCase()))?.[0] || "";
}

export function moduleCodeFromHref(href = "") {
  try { return moduleCodeFromPath(new URL(href, location.href).pathname); }
  catch { return ""; }
}

function readCache(userId) {
  try {
    const cached = JSON.parse(sessionStorage.getItem(ACCESS_CACHE_KEY) || "null");
    if (cached?.userId !== userId || cached.context?.user?.id !== userId || cached.context?.user?.active !== true) return null;
    if (!Number.isFinite(cached.storedAt) || cached.storedAt > Date.now() || Date.now() - cached.storedAt >= ACCESS_CACHE_TTL) return null;
    return cached.context;
  } catch { return null; }
}

function writeCache(session, context) {
  try { sessionStorage.setItem(ACCESS_CACHE_KEY, JSON.stringify({ userId: session.user.id, storedAt: Date.now(), context })); }
  catch { /* armazenamento indisponível: a sessão continua válida */ }
}

export function invalidateAccessContext() {
  contextGeneration++;
  contextRequest = undefined;
  contextRequestUser = undefined;
  referenceCatalogCache.clear();
  try { sessionStorage.removeItem(ACCESS_CACHE_KEY); } catch {}
}

export async function getReferenceCatalogs(catalog = null, { force = false } = {}) {
  const key = catalog || "*";
  const cached = referenceCatalogCache.get(key);
  if (!force && cached && Date.now() - cached.storedAt < 300_000) return cached.items;
  const { data, error } = await getPortalClient().rpc("get_semed_reference_catalogs", { p_catalog: catalog });
  if (error) throw error;
  const items = data || [];
  referenceCatalogCache.set(key, { storedAt: Date.now(), items });
  return items;
}

export async function getPortalSession() {
  const { data, error } = await getPortalClient().auth.getSession();
  if (error) throw error;
  return data.session || null;
}

export async function getAccessContext(session, { force = false, retry = true } = {}) {
  if (!session?.user?.id) return null;
  const assuranceGeneration = contextGeneration;
  if (PORTAL_MFA_REQUIRED && !(await createPortalMfaFlow(getPortalClient()).state(session.user.id)).verified) {
    invalidateAccessContext();
    const error = new Error('Conclua a verificação em duas etapas no Portal.');
    error.code = 'MFA_REQUIRED';
    throw error;
  }
  if (assuranceGeneration !== contextGeneration) throw new Error('A sessão mudou. Valide seu acesso novamente.');
  if (!force) {
    const cached = readCache(session.user.id);
    if (cached) return cached;
    if (contextRequest && contextRequestUser === session.user.id) return contextRequest;
  }
  const generation = contextGeneration;
  const request = (async () => {
    const client = getPortalClient();
    let context;
    try {
      context = await loadAccessContext(client, { retry, expectedUserId: session.user.id });
    } catch (error) {
      // Never retain a previously successful context after a fresh denial/failure.
      try {
        const cached = JSON.parse(sessionStorage.getItem(ACCESS_CACHE_KEY) || "null");
        if (cached?.userId === session.user.id) sessionStorage.removeItem(ACCESS_CACHE_KEY);
      } catch {}
      throw error;
    }
    if (generation !== contextGeneration) throw new Error("A sessão mudou. Valide seu acesso novamente.");
    writeCache(session, context);
    return context;
  })().finally(() => {
    if (contextRequest === request) { contextRequest = undefined; contextRequestUser = undefined; }
  });
  contextRequestUser = session.user.id;
  contextRequest = request;
  return request;
}

export function moduleAccess(context, code) {
  return (context?.modules || []).find((item) => item.code === code) || null;
}

export function canAccess(context, code, operation = "view") {
  if (context?.portal_admin) return true;
  return Boolean(moduleAccess(context, code)?.permissions?.[operation]);
}

export async function signOutPortal() {
  invalidateAccessContext();
  const projectRef = new URL(SUPABASE_URL).hostname.split(".")[0];
  let error = null;
  try {
    const result = await Promise.race([
      getPortalClient().auth.signOut({ scope: "local" }),
      new Promise((resolve) => setTimeout(() => resolve({ error: new Error("Tempo limite ao encerrar a sessão.") }), 3000)),
    ]);
    error = result?.error || null;
  } catch (signOutError) {
    error = signOutError;
  } finally {
    try {
      Object.keys(localStorage).filter((key) => key.startsWith(`sb-${projectRef}-auth-token`)).forEach((key) => localStorage.removeItem(key));
      sessionStorage.removeItem(ACCESS_CACHE_KEY);
    } catch { /* a navegação para o login ainda deve acontecer */ }
  }
  return { error };
}

export function portalSelectionUrl(returnPath = "") {
  const url = new URL("/", location.origin);
  if (returnPath) url.searchParams.set("return", returnPath);
  else url.searchParams.set("select", "1");
  return url;
}
