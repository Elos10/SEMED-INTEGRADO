import { getPortalClient, getAccessContext, invalidateAccessContext, moduleAccess, moduleCodeFromHref, signOutPortal } from "/portal-runtime.js";
import { safePortalReturn } from "/portal-access-policy.js";
import { initializePortalEntry, createPortalMfaFlow, passwordSecurityMessage, PORTAL_MFA_REQUIRED } from "/portal-entry-state.js";

const supabase = getPortalClient();
const moduleByHref = {
  "./modules/avaliacoes/": "avaliacoes",
  "./avaliacoes/": "avaliacoes",
  "./modules/monitor/": "monitor",
  "./comunicacao/": "comunicacao",
  "./modules/inteligencia/": "inteligencia",
};

const style = document.createElement("style");
style.textContent = `
  body.portal-auth-pending{overflow:hidden}body.portal-auth-pending .systems-section{visibility:hidden}
  .portal-auth{--auth-navy:#1d376f;--auth-navy-deep:#102653;--auth-blue:#3459aa;--auth-blue-hover:#294990;--auth-page:#f1f4fa;--auth-line:#d9e1ef;--auth-muted:#526481;position:fixed;inset:0;z-index:100;display:grid;grid-template-columns:minmax(520px,58.5fr) minmax(420px,41.5fr);gap:0;padding:16px 0 16px 16px;background:var(--auth-page);overflow:auto}
  .portal-auth[hidden]{display:none}.portal-auth-brand{position:relative;min-height:calc(100vh - 32px);display:flex;flex-direction:column;align-items:center;padding:48px clamp(32px,5vw,80px) 42px;overflow:hidden;border-radius:32px;background:linear-gradient(145deg,#203b77 0%,var(--auth-navy) 52%,var(--auth-navy-deep) 100%);color:#fff}
  .portal-auth-brand-head{display:flex;align-items:center;gap:14px}.portal-auth-brand-mark{width:50px;height:50px;display:grid;place-items:center;border-radius:15px;background:#eef3ff;color:var(--auth-navy);box-shadow:0 8px 24px #07173530}.portal-auth-brand-mark svg{width:28px;height:28px;fill:none;stroke:currentColor;stroke-width:1.8}.portal-auth-brand-name strong,.portal-auth-brand-name span{display:block}.portal-auth-brand-name strong{font-size:16px}.portal-auth-brand-name span{margin-top:3px;color:#b9c9eb;font-size:13px}
  .portal-auth-intro{width:min(660px,100%);margin:auto;text-align:center}.portal-auth-kicker{display:block;margin-bottom:26px;color:#a8c3ff;font-size:13px;font-weight:900;letter-spacing:.24em;text-transform:uppercase}.portal-auth-intro h1{margin:0;color:#fff;font:800 clamp(42px,4.2vw,65px)/1.28 Inter,"Segoe UI",sans-serif;letter-spacing:-.035em}.portal-auth-intro p{max-width:610px;margin:26px auto 0;color:#ccd7ef;font-size:clamp(16px,1.2vw,20px);line-height:1.65}.portal-auth-trust{color:#adc0e6;font-size:12px;text-align:center}
  .portal-auth-access{min-height:calc(100vh - 32px);display:grid;place-items:center;padding:40px clamp(28px,6vw,100px);background:var(--auth-page)}.portal-login{width:min(430px,100%);padding:36px 32px 30px;border:1px solid #fff;border-radius:28px;background:#fff;box-shadow:0 20px 55px #10265312;color:#101a33}
  .portal-login .auth-eyebrow{display:block;margin-bottom:14px;color:#244da7;font-size:12px;font-weight:800}.portal-login h2{margin:0 0 9px;color:#101a33;font-size:31px;letter-spacing:-.025em}.portal-login p{margin:0 0 26px;color:var(--auth-muted);font-size:13px;line-height:1.55}.portal-login label{display:grid;gap:8px;margin:17px 0;color:#101a33;font-weight:800;font-size:12px}.auth-password{position:relative}.auth-password input{padding-right:48px}.auth-password-toggle{position:absolute;right:7px;bottom:6px;width:36px;height:36px;display:grid;place-items:center;border:0;border-radius:8px;background:transparent;color:#607193;cursor:pointer}.auth-password-toggle:hover{background:#eef3fb}.auth-password-toggle svg{width:20px;height:20px;fill:none;stroke:currentColor;stroke-width:1.8}
  .portal-login input{width:100%;min-height:48px;border:1px solid var(--auth-line);border-radius:13px;padding:11px 13px;background:#fff;color:#101a33;font:inherit;outline:none;transition:border-color .16s,box-shadow .16s}.portal-login input:focus{border-color:var(--auth-blue);box-shadow:0 0 0 3px #3459aa1c}.portal-login button[type="submit"]{width:100%;min-height:48px;margin-top:8px;border:0;border-radius:13px;background:var(--auth-blue);color:#fff;font-weight:900;cursor:pointer;transition:transform .16s,background .16s}.portal-login button[type="submit"]:hover,.portal-login button[type="submit"]:focus-visible{transform:translateY(-1px);background:var(--auth-blue-hover);outline:3px solid #aabbe1;outline-offset:2px}
  .portal-login .auth-link{display:block;margin:14px auto 0;border:0;background:transparent;color:#244da7;font-weight:800;cursor:pointer}.portal-login .captcha-slot{display:grid;place-items:center;min-height:8px;margin:13px 0}.portal-login[hidden]{display:none}.portal-login .auth-error{min-height:20px;margin-top:7px;color:#b9323b;font-weight:700;font-size:12px}.portal-login .auth-signature{display:block;margin-top:22px;padding-top:18px;border-top:1px solid var(--auth-line);color:#7786a1;font-size:11px;text-align:center}
  .portal-user{display:flex;align-items:center;gap:12px;color:#fff;font-size:12px}.portal-user button{border:1px solid #ffffff80;border-radius:16px;padding:8px 14px;background:#ffffff14;color:#fff;font-weight:800;cursor:pointer}
  .system-card[hidden]{display:none!important}.systems-grid.filtered .system-card:nth-child(n){grid-column:auto}.systems-grid.filtered{grid-template-columns:repeat(auto-fit,minmax(250px,1fr))}
  .card-access-summary{display:flex;flex-wrap:wrap;gap:5px;margin-top:9px}.card-access-chip{padding:3px 7px;border:1px solid #d8e1f1;border-radius:999px;background:#f4f7fc;color:#526481;font-size:9px;font-weight:800}.card-access-expiry{width:100%;margin-top:2px;color:#9a5b17;font-size:9px;font-weight:800}
  @media(min-width:761px) and (max-width:1050px){.portal-auth{grid-template-columns:minmax(420px,1fr) minmax(380px,.82fr)}.portal-auth-brand{padding:36px 28px}.portal-auth-intro h1{font-size:clamp(38px,5vw,50px)}.portal-auth-intro p{font-size:15px}.portal-auth-access{padding:28px}.portal-login{padding:30px 26px}}
  @media(max-width:760px){.portal-auth{display:block;padding:0}.portal-auth-brand{min-height:390px;border-radius:0 0 28px 28px;padding:28px 24px 38px}.portal-auth-brand-head{align-self:flex-start}.portal-auth-intro{margin:auto}.portal-auth-kicker{margin-bottom:14px}.portal-auth-intro h1{font-size:clamp(31px,8vw,42px)}.portal-auth-intro p{margin-top:16px;font-size:14px}.portal-auth-trust{display:none}.portal-auth-access{min-height:0;padding:32px 18px 50px}.portal-login{padding:28px 23px;border-radius:22px}}
  @media(max-height:720px) and (min-width:901px){.portal-auth-brand{padding-top:28px;padding-bottom:26px}.portal-auth-intro h1{font-size:43px}.portal-auth-intro p{margin-top:14px;font-size:15px}.portal-login{padding:26px 28px}.portal-login label{margin:11px 0}.portal-login p{margin-bottom:16px}.portal-login .auth-signature{margin-top:14px;padding-top:13px}}
`;
document.head.append(style);
document.body.classList.add("portal-auth-pending");

const overlay = document.createElement("section");
overlay.hidden = true;
overlay.className = "portal-auth";
overlay.innerHTML = `
  <section class="portal-auth-brand" aria-label="Identidade da Secretaria Municipal de Educação">
    <div class="portal-auth-logo" role="img" aria-label="SEMED Integra — Portal de Sistemas para Gestão"></div>
    <div class="portal-auth-intro"><span class="portal-auth-kicker">Conecte. Acompanhe. Resolva.</span><h1>Gestão educacional integrada, segura e <em>eficiente.</em></h1><p>Informações, serviços e decisões da Secretaria Municipal de Educação em um único ambiente protegido.</p></div>
    <small class="portal-auth-trust">Dados protegidos por controle de acesso e rastreabilidade.</small>
  </section>
  <section class="portal-auth-access" aria-label="Autenticação do portal">
    <form class="portal-login" data-auth-view="login">
      <span class="auth-eyebrow">SEMED Integrado</span><h2>Acesse sua conta</h2><p>Use seu e-mail institucional e sua senha.</p>
      <label>E-mail<input name="email" type="email" autocomplete="username" required></label>
      <label class="auth-password">Senha<input name="password" type="password" autocomplete="current-password" required><button class="auth-password-toggle" type="button" data-toggle-password aria-label="Mostrar senha" aria-pressed="false"><svg viewBox="0 0 24 24"><path d="M2.5 12s3.5-6 9.5-6 9.5 6 9.5 6-3.5 6-9.5 6-9.5-6-9.5-6Z"/><circle cx="12" cy="12" r="2.5"/></svg></button></label>
      <div class="captcha-slot" data-captcha="login"></div><div class="auth-error" role="alert"></div>
      <button type="submit">Entrar</button><button class="auth-link" type="button" data-forgot>Esqueceu sua senha?</button>
      <small class="auth-signature">Prefeitura Municipal de Uberaba · Secretaria de Educação</small>
    </form>
    <form class="portal-login" data-auth-view="recovery" hidden>
      <span class="auth-eyebrow">Segurança da conta</span><h2>Recuperar senha</h2><p>Enviaremos um link seguro para o e-mail cadastrado.</p>
      <label>E-mail<input name="email" type="email" autocomplete="email" required></label>
      <div class="captcha-slot" data-captcha="recovery"></div><div class="auth-error" role="alert"></div>
      <button type="submit">Enviar link</button><button class="auth-link" type="button" data-back-login>Voltar ao login</button>
      <small class="auth-signature">Prefeitura Municipal de Uberaba · Secretaria de Educação</small>
    </form>
    <form class="portal-login" data-auth-view="update" hidden>
      <span class="auth-eyebrow">Segurança da conta</span><h2>Definir nova senha</h2><p>Use pelo menos 8 caracteres, com letras, número e símbolo.</p>
      <label class="auth-password">Nova senha<input name="password" type="password" autocomplete="new-password" minlength="8" required><button class="auth-password-toggle" type="button" data-toggle-password aria-label="Mostrar senha" aria-pressed="false"><svg viewBox="0 0 24 24"><path d="M2.5 12s3.5-6 9.5-6 9.5 6 9.5 6-3.5 6-9.5 6-9.5-6-9.5-6Z"/><circle cx="12" cy="12" r="2.5"/></svg></button></label>
      <label class="auth-password">Confirmar senha<input name="confirmation" type="password" autocomplete="new-password" minlength="8" required><button class="auth-password-toggle" type="button" data-toggle-password aria-label="Mostrar senha" aria-pressed="false"><svg viewBox="0 0 24 24"><path d="M2.5 12s3.5-6 9.5-6 9.5 6 9.5 6-3.5 6-9.5 6-9.5-6-9.5-6Z"/><circle cx="12" cy="12" r="2.5"/></svg></button></label>
      <div class="auth-error" role="alert"></div><button type="submit">Atualizar senha</button>
      <small class="auth-signature">Prefeitura Municipal de Uberaba · Secretaria de Educação</small>
    </form>
  </section>`;
document.body.append(overlay);

overlay.querySelectorAll("[data-toggle-password]").forEach((button) => {
  button.addEventListener("click", () => {
    const input = button.parentElement.querySelector("input");
    const reveal = input.type === "password";
    input.type = reveal ? "text" : "password";
    button.setAttribute("aria-pressed", String(reveal));
    button.setAttribute("aria-label", reveal ? "Ocultar senha" : "Mostrar senha");
  });
});

const loginForm = overlay.querySelector('[data-auth-view="login"]');
const recoveryForm = overlay.querySelector('[data-auth-view="recovery"]');
const updateForm = overlay.querySelector('[data-auth-view="update"]');
const mfaFlow = createPortalMfaFlow(supabase);
const mfaForm = document.createElement('form');
mfaForm.className = 'portal-login';
mfaForm.dataset.authView = 'mfa';
mfaForm.hidden = true;
mfaForm.innerHTML = `<span class="auth-eyebrow">Segurança da conta</span><h2>Verificação em duas etapas</h2><p data-mfa-help></p><label data-mfa-factor hidden>Autenticador<select name="factor" style="max-width:100%;padding:12px"></select></label><button type="button" data-mfa-enroll>Configurar aplicativo autenticador</button><div data-mfa-setup hidden><img data-mfa-qr alt="QR code de configuração do seu autenticador" width="200" height="200" style="display:block;max-width:100%;margin:auto"><label>Chave para configuração manual<input name="secret" readonly autocomplete="off"></label><small>Não compartilhe nem envie o QR code ou a chave. Cadastre no seu aplicativo autenticador.</small></div><label>Código do aplicativo<input name="code" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6}" maxlength="6" required></label><div class="auth-error" role="alert"></div><button type="submit">Verificar e continuar</button><p>Perdeu o autenticador? Solicite recuperação à equipe responsável, que deverá conferir sua identidade. Recuperar a senha não remove o segundo fator.</p><button type="button" class="auth-link" data-mfa-exit>Sair da conta</button>`;
overlay.querySelector('.portal-auth-access').append(mfaForm);
let mfaIdentity;
let afterMfa = session => recoverPortalAccess(session);
function clearMfaSetup() {
  mfaFlow.clear();
  mfaForm.elements.code.value = '';
  mfaForm.elements.secret.value = '';
  mfaForm.querySelector('[data-mfa-qr]').removeAttribute('src');
  mfaForm.querySelector('[data-mfa-setup]').hidden = true;
}
async function requestMfa(session, continuation = session => recoverPortalAccess(session)) {
  if (!PORTAL_MFA_REQUIRED) return false;
  const current = await mfaFlow.state(session.user.id);
  if (current.verified) { clearMfaSetup(); return false; }
  mfaIdentity = session.user.id;
  afterMfa = continuation;
  clearMfaSetup();
  const select = mfaForm.elements.factor;
  select.replaceChildren();
  current.factors.forEach(factor => {
    const option = document.createElement('option');
    option.value = factor.id;
    option.textContent = factor.friendly_name || 'Aplicativo autenticador';
    select.append(option);
  });
  mfaForm.querySelector('[data-mfa-factor]').hidden = current.factors.length < 2;
  mfaForm.querySelector('[data-mfa-enroll]').hidden = current.factors.length > 0 || current.pending.length > 0;
  restartMfa.hidden = !current.pending.length || current.factors.length > 0;
  mfaForm.querySelector('[data-mfa-help]').textContent = current.factors.length
    ? 'Digite o código de 6 números gerado no seu aplicativo autenticador.'
    : 'Antes de acessar os sistemas, configure a verificação em duas etapas com um aplicativo autenticador.';
  mfaForm.querySelector('.auth-error').textContent = '';
  showAuthView('mfa');
  return true;
}
mfaForm.querySelector('[data-mfa-enroll]').addEventListener('click', async event => {
  const button = event.currentTarget;
  button.disabled = true;
  try {
    const factor = await mfaFlow.enroll(mfaIdentity);
    const qr = factor.totp.qr_code;
    if (!qr.startsWith('data:image/svg+xml;') && !qr.trimStart().startsWith('<svg')) throw new Error('Invalid QR');
    mfaForm.querySelector('[data-mfa-qr]').src = qr.startsWith('data:') ? qr : `data:image/svg+xml;charset=utf-8,${encodeURIComponent(qr)}`;
    mfaForm.elements.secret.value = factor.totp.secret;
    const option = document.createElement('option'); option.value = factor.id; option.textContent = 'Novo autenticador';
    mfaForm.elements.factor.replaceChildren(option);
    mfaForm.querySelector('[data-mfa-setup]').hidden = false;
    button.hidden = true;
    mfaForm.elements.code.focus();
  } catch { mfaForm.querySelector('.auth-error').textContent = 'Não foi possível configurar o autenticador. Tente novamente ou contate o suporte.'; }
  finally { button.disabled = false; }
});
mfaForm.addEventListener('submit', async event => {
  event.preventDefault();
  const button = mfaForm.querySelector('[type="submit"]');
  if (button.disabled) return;
  button.disabled = true;
  mfaForm.querySelector('.auth-error').textContent = '';
  try {
    const session = await mfaFlow.verify(mfaIdentity, mfaForm.elements.factor.value, mfaForm.elements.code.value.trim());
    clearMfaSetup(); invalidateAccessContext();
    await afterMfa(session);
  } catch { mfaForm.querySelector('.auth-error').textContent = 'Código inválido, expirado ou serviço indisponível. Confira o aplicativo e tente novamente.'; }
  finally { mfaForm.elements.code.value = ''; button.disabled = false; }
});
mfaForm.querySelector('[data-mfa-exit]').addEventListener('click', async () => { clearMfaSetup(); await signOutPortal(); location.replace('/'); });
const restartMfa = document.createElement('button');
restartMfa.type = 'button'; restartMfa.className = 'auth-link'; restartMfa.hidden = true;
restartMfa.textContent = 'Reiniciar configuração não concluída';
mfaForm.querySelector('[data-mfa-enroll]').after(restartMfa);
restartMfa.addEventListener('click', async () => {
  if (!window.confirm('Reiniciar apenas a configuração não confirmada deste portal? Nenhum autenticador já confirmado será removido.')) return;
  restartMfa.disabled = true;
  try {
    await mfaFlow.discardPending(mfaIdentity);
    const { data, error } = await supabase.auth.getSession();
    if (error || !data.session) throw new Error('Session expired');
    await requestMfa(data.session, afterMfa);
  } catch { mfaForm.querySelector('.auth-error').textContent = 'Não foi possível reiniciar. Atualize a página ou contate o suporte.'; }
  finally { restartMfa.disabled = false; }
});
const emptyCaptcha = { enabled: false, token: () => undefined, reset() {} };
let loginCaptcha = emptyCaptcha;
let recoveryCaptcha = emptyCaptcha;
let captchaPromise;
let captchaLoadError = false;

function ensureCaptchas() {
  if (!captchaPromise) captchaPromise = import("./captcha.js").then(async ({ createCaptcha }) => {
    [loginCaptcha, recoveryCaptcha] = await Promise.all([
      createCaptcha(overlay.querySelector('[data-captcha="login"]')),
      createCaptcha(overlay.querySelector('[data-captcha="recovery"]')),
    ]);
  }).catch(() => { captchaLoadError = true; });
  return captchaPromise;
}

function showAuthView(name) {
  document.getElementById("portalAuthBoot")?.remove();
  overlay.hidden = false;
  overlay.querySelectorAll("[data-auth-view]").forEach((form) => { form.hidden = form.dataset.authView !== name; });
}

function cleanRecoveryUrl() {
  const url = new URL(location.href);
  ["code", "token", "token_hash", "type", "recovery"].forEach((key) => url.searchParams.delete(key));
  url.hash = "";
  history.replaceState({}, "", `${url.pathname}${url.search}`);
}

async function establishRecoverySession() {
  let result = await supabase.auth.getSession();
  if (result.data.session) return result.data.session;

  const url = new URL(location.href);
  const code = url.searchParams.get("code");
  if (code) {
    const exchanged = await supabase.auth.exchangeCodeForSession(code);
    if (!exchanged.error && exchanged.data.session) {
      cleanRecoveryUrl();
      return exchanged.data.session;
    }
  }

  const hash = new URLSearchParams(url.hash.replace(/^#/, ""));
  const accessToken = hash.get("access_token");
  const refreshToken = hash.get("refresh_token");
  if (accessToken && refreshToken) {
    const restored = await supabase.auth.setSession({ access_token: accessToken, refresh_token: refreshToken });
    if (!restored.error && restored.data.session) {
      cleanRecoveryUrl();
      return restored.data.session;
    }
  }

  result = await supabase.auth.getSession();
  return result.data.session || null;
}

async function accessContext(session, forceRefresh = false) {
  return getAccessContext(session, { force: forceRefresh });
}

function preferredName(context, session) {
  const fullName = String(context?.user?.full_name || context?.user?.name || "").trim();
  if (fullName) return fullName.split(/\s+/).slice(0, 2).join(" ");
  return String(session?.user?.email || "usuário").split("@")[0];
}

function renderUser(session, context) {
  document.querySelector(".portal-user")?.remove();
  const area = document.createElement("div");
  area.className = "portal-user";
  const avatar = document.createElement("span");
  avatar.className = "portal-avatar";
  avatar.setAttribute("aria-hidden", "true");
  avatar.textContent = preferredName(context, session).split(/\s+/).map((word) => word[0]).slice(0,2).join("").toUpperCase();
  const emailLabel = document.createElement("span");
  emailLabel.textContent = session.user.email;
  const exitButton = document.createElement("button");
  exitButton.type = "button";
  exitButton.textContent = "Sair";
  area.append(avatar, emailLabel, exitButton);
  area.querySelector("button").addEventListener("click", async (event) => {
    const button = event.currentTarget;
    if (button.disabled) return;
    button.disabled = true;
    button.textContent = "Saindo…";
    try { await signOutPortal(); }
    finally { location.replace(new URL("/", location.origin)); }
  });
  document.querySelector(".topbar")?.append(area);

  const now = new Date();
  const hour = now.getHours();
  const greeting = hour < 12 ? "Bom dia" : hour < 18 ? "Boa tarde" : "Boa noite";
  const name = preferredName(context, session);
  const profile = context?.user?.area || context?.user?.profile_name || "Perfil institucional autenticado";
  const greetingNode = document.querySelector("#portalGreeting");
  const welcomeNode = document.querySelector("#portalWelcome");
  const profileNode = document.querySelector("#portalProfile");
  if (greetingNode) greetingNode.textContent = `${greeting}, ${name}`;
  if (welcomeNode) welcomeNode.textContent = "Secretaria Municipal de Educação de Uberaba";
  if (profileNode) profileNode.textContent = `${profile} · somente os aplicativos autorizados para seu perfil são exibidos.`;
}

function renderAccessSummary(card, moduleAccess) {
  card.querySelector(".card-access-summary")?.remove();
  const permissions = moduleAccess?.permissions || {};
  const labels = [["create", "Criar"], ["edit", "Editar"], ["delete", "Excluir"], ["approve", "Aprovar/publicar"], ["assign", "Direcionar"], ["export", "Exportar"], ["view_sensitive", "Dados sensíveis"], ["admin", "Administrar"]]
    .filter(([key]) => permissions[key]).map(([, label]) => label);
  const summary = document.createElement("div");
  summary.className = "card-access-summary";
  summary.setAttribute("aria-label", "Permissões disponíveis neste aplicativo");
  summary.title = labels.length ? labels.join(", ") : "Consulta";
  const text = document.createElement("span");
  text.className = "card-access-chip";
  text.textContent = labels.length === 8 ? "Acesso total · 8 permissões" : labels.length ? `Acesso autorizado · ${labels.length} permissões` : "Consulta";
  summary.append(text);
  if (moduleAccess?.expires_at) {
    const expires = new Date(`${String(moduleAccess.expires_at).slice(0, 10)}T12:00:00`).toLocaleDateString("pt-BR");
    summary.insertAdjacentHTML("beforeend", `<span class="card-access-expiry">Acesso válido até ${expires}</span>`);
  }
  card.querySelector(".card-copy")?.append(summary);
}

function initPortalInteractions() {
  const cards = [...document.querySelectorAll(".system-card")];
  const search = document.querySelector("#systemSearch");
  const empty = document.querySelector("#systemsEmpty");
  let countBadge = document.querySelector("#portalSystemCount");
  if (!countBadge) {
    countBadge = document.createElement("span");
    countBadge.id = "portalSystemCount";
    countBadge.className = "portal-system-count";
    document.querySelector(".section-title")?.after(countBadge);
  }
  const shortcutHint = document.createElement("kbd");
  shortcutHint.textContent = "Ctrl + K";
  shortcutHint.className = "portal-search-shortcut";
  if (!document.querySelector(".portal-search-shortcut")) document.querySelector(".system-search")?.append(shortcutHint);
  document.addEventListener("keydown", (event) => {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") { event.preventDefault(); search?.focus(); }
  });

  const openCard = (card) => {
    const href = card.dataset.href || card.querySelector(".access")?.getAttribute("href");
    if (href) location.assign(href);
  };

  cards.forEach((card) => {
    if (card.dataset.portalInteractive === "1") return;
    card.dataset.portalInteractive = "1";
    card.addEventListener("click", (event) => {
      if (event.target.closest("a,button,input")) return;
      openCard(card);
    });
    card.addEventListener("keydown", (event) => {
      if (event.key !== "Enter" && event.key !== " ") return;
      event.preventDefault();
      openCard(card);
    });
  });

  const filterCards = () => {
    const term = String(search?.value || "").trim().toLocaleLowerCase("pt-BR");
    let visible = 0;
    cards.forEach((card) => {
      const authorized = card.dataset.authorized === "true";
      const content = `${card.dataset.systemName || ""} ${card.textContent || ""}`.toLocaleLowerCase("pt-BR");
      card.hidden = !authorized || (term && !content.includes(term));
      if (!card.hidden) visible += 1;
    });
    if (empty) empty.hidden = visible > 0;
    if (countBadge) countBadge.textContent = `${visible} ${visible === 1 ? "sistema" : "sistemas"}`;
  };

  search?.addEventListener("input", filterCards);
  filterCards();
}

async function revealPortal(session, forceRefresh = false) {
  if (await requestMfa(session)) return;
  const context = await accessContext(session, forceRefresh);
  if (context.user?.must_change_password) {
    updateForm.querySelector("h2").textContent = "Troca obrigatória de senha";
    updateForm.querySelector("p").textContent = "Por segurança, substitua a senha temporária antes de acessar os sistemas.";
    showAuthView("update");
    return;
  }
  const availableModules = new Map((context.modules || []).filter((item) => item.permissions?.view && moduleAccess(context, item.code)).map((item) => [item.code, item]));
  const codes = new Set(availableModules.keys());
  document.querySelectorAll(".system-card").forEach((card) => {
    const href = card.querySelector(".access")?.getAttribute("href");
    const creiSae = card.dataset.systemCode === "crei-sae";
    const communicationAccess = availableModules.get("comunicacao");
    const incidentAccess = availableModules.get("incidentes");
    const moduleAccess = creiSae
      ? context.portal_admin || communicationAccess?.permissions?.view_sensitive || incidentAccess?.permissions?.view || context.profiles?.some(p=>["SAE_CONSULTA","SAE_REGISTRO","SAE_RELATORIOS","BUSCA_ATIVA_REGISTRO","BUSCA_ATIVA_ACOMPANHAMENTO","COMUNICACAO_PROTEGIDA_GESTOR"].includes(p.code))
        ? incidentAccess || communicationAccess || {permissions:{view:true}}
        : null
      : availableModules.get(moduleByHref[href] || moduleCodeFromHref(href));
    card.dataset.authorized = String(Boolean(moduleAccess));
    card.hidden = card.dataset.authorized !== "true";
    if (moduleAccess) renderAccessSummary(card, moduleAccess);
  });
  document.querySelector(".systems-grid")?.classList.add("filtered");
  if (!codes.size) throw new Error("Seu perfil não possui módulos autorizados.");
  renderUser(session, context);
  initPortalInteractions();
  window.SEMED_ACCESS_CONTEXT = context;
  if (context.portal_admin) {
    import("./portal-admin.js?v=20261020-performance-1")
      .then(({ initPortalAdmin }) => initPortalAdmin({ supabase, context }))
      .catch(() => {});
  }
  if (context.portal_admin || availableModules.get("cadastros")?.permissions?.view) {
    import("./portal-catalog-admin.js?v=20261103-1")
      .then(({ initSharedCatalogAdmin }) => initSharedCatalogAdmin({ supabase, context }))
      .catch(() => {});
  }
  overlay.hidden = true;
  document.getElementById("portalAuthBoot")?.remove();
  document.body.classList.remove("portal-auth-pending");

  const parameters = new URLSearchParams(location.search);
  const selectionRequested = parameters.get("select") === "1";
  const target = selectionRequested ? "" : parameters.get("return");
  if (target) {
    const decoded = safePortalReturn(target, location.origin);
    const moduleCode = moduleCodeFromHref(decoded) || Object.entries(moduleByHref).find(([href]) => decoded.includes(href.replace("./", "/")))?.[1];
    if (moduleCode && codes.has(moduleCode)) location.assign(decoded);
  }
  if (selectionRequested) {
    const cleanUrl = new URL(location.href);
    cleanUrl.searchParams.delete("select");
    cleanUrl.searchParams.delete("return");
    history.replaceState({}, "", cleanUrl);
  }
}

const retryAccessButton = document.createElement("button");
retryAccessButton.type = "button";
retryAccessButton.textContent = "Tentar carregar meu acesso novamente";
retryAccessButton.hidden = true;
loginForm.append(retryAccessButton);
async function recoverPortalAccess(session) {
  try {
    await revealPortal(session, true);
    retryAccessButton.hidden = true;
  } catch (error) {
    showAccessFailure(error);
  }
}
function showAccessFailure(error) {
    // A failed permissions request is not a logout. Do not ask for the password again.
    loginForm.querySelector("h2").textContent = "Não foi possível carregar seu acesso";
    loginForm.querySelector("p").textContent = "Sua sessão foi preservada. Tente carregar as permissões novamente.";
    loginForm.querySelectorAll('label, [data-forgot], button[type="submit"], .captcha-slot').forEach(element => { element.hidden = true; element.style.display = 'none'; });
    loginForm.querySelector(".auth-error").textContent = error.message || "Acesso indisponível.";
    retryAccessButton.hidden = false;
    showAuthView("login");
}
retryAccessButton.addEventListener("click", async () => {
  retryAccessButton.disabled = true;
  try {
    const { data, error } = await supabase.auth.getSession();
    if (error || !data.session) {
      location.reload();
      return;
    }
    await recoverPortalAccess(data.session);
  } catch {
    loginForm.querySelector(".auth-error").textContent = "Não foi possível consultar a sessão. Tente novamente.";
  } finally { retryAccessButton.disabled = false; }
});

loginForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  const errorBox = form.querySelector(".auth-error");
  errorBox.textContent = "";
  await ensureCaptchas();
  if (captchaLoadError) { errorBox.textContent = "A confirmação de segurança não carregou. Atualize a página e tente novamente."; return; }
  const values = new FormData(form);
  if (loginCaptcha.enabled && !loginCaptcha.token()) { errorBox.textContent = "Confirme que você não é um robô."; return; }
  const { data, error } = await supabase.auth.signInWithPassword({
    email: String(values.get("email") || "").trim().toLowerCase(),
    password: String(values.get("password") || ""),
    options: { captchaToken: loginCaptcha.token() },
  });
  loginCaptcha.reset();
  if (error || !data.session) { errorBox.textContent = "Não foi possível entrar. Confira suas credenciais e a confirmação de segurança."; return; }
  await recoverPortalAccess(data.session);
});

loginForm.querySelector("[data-forgot]").addEventListener("click", () => {
  recoveryForm.elements.email.value = loginForm.elements.email.value;
  showAuthView("recovery");
  ensureCaptchas();
});
recoveryForm.querySelector("[data-back-login]").addEventListener("click", () => showAuthView("login"));

recoveryForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const errorBox = recoveryForm.querySelector(".auth-error");
  errorBox.textContent = "";
  await ensureCaptchas();
  if (captchaLoadError) { errorBox.textContent = "A confirmação de segurança não carregou. Atualize a página e tente novamente."; return; }
  if (recoveryCaptcha.enabled && !recoveryCaptcha.token()) { errorBox.textContent = "Confirme que você não é um robô."; return; }
  const email = String(new FormData(recoveryForm).get("email") || "").trim().toLowerCase();
  const redirectTo = new URL("/", location.origin);
  redirectTo.searchParams.set("recovery", "1");
  const { error } = await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: redirectTo.toString(),
    captchaToken: recoveryCaptcha.token(),
  });
  recoveryCaptcha.reset();
  errorBox.textContent = error ? "Não foi possível enviar o link. Tente novamente." : "Se o e-mail estiver cadastrado, o link de recuperação será enviado.";
});

updateForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const values = new FormData(updateForm);
  const password = String(values.get("password") || "");
  const confirmation = String(values.get("confirmation") || "");
  const errorBox = updateForm.querySelector(".auth-error");
  errorBox.textContent = "";
  if (password !== confirmation) { errorBox.textContent = "As senhas informadas são diferentes."; return; }
  if (!/(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{8,}/.test(password)) {
    errorBox.textContent = "Use 8 caracteres com maiúscula, minúscula, número e símbolo.";
    return;
  }
  const recoverySession = await establishRecoverySession();
  if (!recoverySession) {
    errorBox.textContent = "O link de recuperação é inválido ou expirou. Volte ao login e solicite um novo link.";
    return;
  }
  const { error } = await supabase.auth.updateUser({ password });
  if (error) {
    errorBox.textContent = /session missing|invalid.*session|expired/i.test(error.message || "")
      ? "O link de recuperação é inválido ou expirou. Volte ao login e solicite um novo link."
      : passwordSecurityMessage(error);
    return;
  }
  const { error: confirmationError } = await supabase.rpc("confirm_my_password_change");
  if (confirmationError) { errorBox.textContent = "A senha foi alterada, mas não foi possível concluir a confirmação do primeiro acesso."; return; }
  await supabase.auth.signOut();
  loginForm.reset();
  loginForm.querySelector(".auth-error").textContent = "Senha atualizada. Entre novamente.";
  showAuthView("login");
});

let observedUserId;
supabase.auth.onAuthStateChange((event, authSession) => {
  const userId = authSession?.user?.id || null;
  if (event === "SIGNED_OUT" || (observedUserId !== undefined && observedUserId !== userId)) invalidateAccessContext();
  observedUserId = userId;
  // Do not call Auth again within its state-change lock. Initialization below
  // routes recovery through MFA before presenting the password-change form.
});

const parameters = new URLSearchParams(location.search);
const hashParameters = new URLSearchParams(location.hash.replace(/^#/, ""));
const recoveryRequested = parameters.get("recovery") === "1" || parameters.has("code") || hashParameters.get("type") === "recovery";
await initializePortalEntry({
  recoveryRequested, establishRecoverySession,
  readSession: () => supabase.auth.getSession(), reveal: recoverPortalAccess,
  showUpdate: async () => {
    const session = await establishRecoverySession();
    if (!session) throw new Error('A sessão de recuperação expirou. Solicite um novo link.');
    if (!(await requestMfa(session, async () => showAuthView('update')))) showAuthView('update');
  },
  showRecovery: () => {
    recoveryForm.querySelector(".auth-error").textContent = "O link de recuperação é inválido ou expirou. Informe seu e-mail para receber um novo link.";
    showAuthView("recovery");
  },
  showLogin: () => {
    showAuthView("login");
    if ("requestIdleCallback" in window) window.requestIdleCallback(() => ensureCaptchas(), { timeout: 1200 });
    else setTimeout(() => ensureCaptchas(), 300);
  },
  showFailure: showAccessFailure,
});
