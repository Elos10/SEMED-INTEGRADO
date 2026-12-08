// A privacy lock, not a replacement for server authorization/RLS.
export const IDLE_MS = 120_000;
export const WARNING_MS = 105_000;
export function idleStage(lastActivity, now = Date.now()) {
  return now - lastActivity >= IDLE_MS ? 'locked' : now - lastActivity >= WARNING_MS ? 'warning' : 'active';
}
export function isApplicationRequest(input, base = location.origin) {
  const url = new URL(typeof input === 'string' || input instanceof URL ? String(input) : input.url, base);
  return /^\/(api(?:\/|$)|rest\/v1|storage\/v1|functions\/v1|integrations\/)/.test(url.pathname)
    && !url.pathname.includes('/auth/v1/');
}
export function installIdleLock({ client, url, key, fetcher = globalThis.fetch.bind(globalThis) }) {
  if (globalThis.SEMED_IDLE_LOCK) return globalThis.SEMED_IDLE_LOCK;
  let user, state, panel, warning, previousFocus, busy = false, attempts = 0, retryAfter = 0;
  const hidden = new Map();
  const storageKey = 'semed.privacy-lock.v1';
  const verificationUrl = location.hostname === 'semed-integrado.vercel.app' ? `${location.origin}/integrations/portal-backend` : url;
  const read = () => { try { return JSON.parse(localStorage.getItem(storageKey)); } catch { return null; } };
  const write = () => { try { localStorage.setItem(storageKey, JSON.stringify(state)); } catch {} };
  const api = {
    get locked() { return !!user && !!state?.locked; },
    assertActive() {
      if (user && idleStage(state.lastActivity) === 'locked' && !state.locked) lock();
      if (api.locked) throw new Error('Tela bloqueada por inatividade. Digite sua senha para continuar.');
    },
  };
  globalThis.SEMED_IDLE_LOCK = api;
  const nativeFetch = globalThis.fetch.bind(globalThis);
  globalThis.fetch = (input, init) => {
    try { if (isApplicationRequest(input)) api.assertActive(); }
    catch (error) { return Promise.reject(error); }
    return nativeFetch(input, init);
  };
  function shield() {
    for (const child of document.body.children) {
      if (child === panel || child === warning || child.tagName === 'SCRIPT' || hidden.has(child)) continue;
      hidden.set(child, { inert: child.inert, visibility: child.style.visibility, aria: child.getAttribute('aria-hidden') });
      child.inert = true; child.style.visibility = 'hidden'; child.setAttribute('aria-hidden', 'true');
    }
  }
  function restore() {
    for (const [child, old] of hidden) {
      child.inert = old.inert; child.style.visibility = old.visibility;
      if (old.aria === null) child.removeAttribute('aria-hidden'); else child.setAttribute('aria-hidden', old.aria);
    }
    hidden.clear(); panel?.remove(); panel = null; warning?.remove(); warning = null;
    previousFocus?.isConnected && previousFocus.focus();
  }
  function lock(persist = true) {
    if (!user) return;
    state.locked = true; if (persist) write();
    warning?.remove(); warning = null;
    if (panel) return;
    previousFocus = document.activeElement;
    panel = document.createElement('section');
    panel.setAttribute('role', 'dialog'); panel.setAttribute('aria-modal', 'true'); panel.setAttribute('aria-labelledby', 'privacy-title');
    panel.style.cssText = 'position:fixed;inset:0;z-index:2147483647;background:#edf3fc;display:grid;place-items:center;padding:20px;color:#142754;font:16px system-ui;overflow:auto';
    panel.innerHTML = `<form style="width:min(400px,100%);box-sizing:border-box;background:white;padding:28px;border-radius:20px;box-shadow:0 14px 50px #10265322"><h2 id="privacy-title">Tela bloqueada</h2><p>Por segurança, houve 2 minutos sem atividade.</p><p>Digite sua senha para continuar de onde parou.</p><label>Senha<input name="password" type="password" autocomplete="current-password" required style="display:block;box-sizing:border-box;width:100%;padding:12px;margin:8px 0;border:1px solid #acb9d5;border-radius:8px"></label><div data-captcha></div><p role="alert" data-error></p><button type="submit" style="padding:12px 20px;background:#234a9c;border:0;border-radius:8px;color:white;font-weight:700">Desbloquear</button><p><a href="/?select=1">Voltar ao Portal</a></p><small>Nenhum formulário é enviado automaticamente.</small></form>`;
    document.body.append(panel); shield();
    const exit = document.createElement('button'); exit.type = 'button'; exit.textContent = 'Sair da conta e entrar novamente';
    exit.style.cssText = 'display:block;margin-top:16px;background:white;color:#234a9c;border:0;text-decoration:underline;cursor:pointer';
    exit.addEventListener('click', async () => {
      if (busy) return;
      busy = true;
      exit.disabled = true;
      try {
        const result = await client.auth.signOut({ scope: 'local' });
        if (result.error) throw result.error;
        location.replace('/?select=1');
      } catch { busy = false; exit.disabled = false; panel.querySelector('[data-error]').textContent = 'Não foi possível encerrar a sessão. Tente novamente.'; }
    });
    panel.querySelector('form').append(exit);
    for(const control of panel.querySelectorAll('input,button')){control.style.font='inherit';control.style.minHeight='44px';}
    document.dispatchEvent(new CustomEvent('semed:privacy-lock'));
    const form = panel.querySelector('form');
    let captcha;
    let captchaError;
    const captchaReady = import('./captcha.js').then(async ({ createCaptcha }) => {
      captcha = await createCaptcha(form.querySelector('[data-captcha]'));
    }).catch(error => { captchaError = error; });
    form.addEventListener('submit', async event => {
      event.preventDefault(); if (busy) return;
      const errorBox = form.querySelector('[data-error]'), input = form.elements.password;
      if (Date.now() < retryAfter) { errorBox.textContent = 'Aguarde alguns segundos antes de tentar novamente.'; return; }
      const expectedId = user.id;
      busy = true; form.querySelector('button').disabled = true; errorBox.textContent = 'Validando…';
      let credential, adopted = false;
      try {
        await captchaReady;
        if (captchaError) throw new Error('A verificação de segurança não carregou. Atualize a página e tente novamente.');
        if (captcha.enabled && !captcha.token()) throw new Error('Confirme a verificação de segurança.');
        // Verify in isolation first; only adopt credentials for this same account.
        const response = await fetcher(`${verificationUrl}/auth/v1/token?grant_type=password`, {
          method: 'POST', headers: { apikey: key, 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: user.email, password: input.value, gotrue_meta_security: { captcha_token: captcha.token() } }),
        });
        input.value = '';
        credential = await response.json();
        if (!response.ok || credential.user?.id !== expectedId) throw new Error('Não foi possível validar a senha. Confira e tente novamente.');
        const current = await client.auth.getSession();
        if (current.error || current.data.session?.user?.id !== expectedId || user?.id !== expectedId) throw new Error('Sua sessão mudou ou expirou. Entre novamente no Portal.');
        const verified = await client.auth.getUser(credential.access_token);
        if (verified.error || verified.data.user?.id !== expectedId || user?.id !== expectedId) throw new Error('Não foi possível confirmar sua identidade. Tente novamente.');
        // Renew rather than revoke the verified session: supports single-session policies.
        const renewed = await client.auth.setSession({ access_token: credential.access_token, refresh_token: credential.refresh_token });
        if (renewed.error || renewed.data.session?.user?.id !== expectedId || user?.id !== expectedId) throw new Error('Não foi possível renovar sua sessão. Entre novamente no Portal.');
        adopted = true;
        state = { userId: expectedId, lastActivity: Date.now(), locked: false }; write();
        attempts = 0; restore();
        document.dispatchEvent(new CustomEvent('semed:privacy-unlock'));
      } catch (error) {
        attempts++; retryAfter = Date.now() + Math.min(30_000, attempts * 2000);
        errorBox.textContent = error.message || 'Não foi possível validar. Tente novamente.';
      } finally {
        input.value = ''; captcha?.reset(); busy = false; form.querySelector('button').disabled = false;
        if (!adopted && credential?.access_token) {
          void fetcher(`${verificationUrl}/auth/v1/logout?scope=local`, { method: 'POST', headers: { apikey: key, Authorization: `Bearer ${credential.access_token}` } }).catch(() => {});
        }
        credential = null;
      }
    });
    panel.addEventListener('keydown', event => {
      if (event.key !== 'Tab') return;
      const elements = [...panel.querySelectorAll('input,button,a')].filter(element => !element.disabled);
      const first = elements[0], last = elements.at(-1);
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    });
    form.elements.password.focus();
  }
  new MutationObserver(() => { if (api.locked) shield(); }).observe(document.body, { childList: true });
  function activity(event) {
    const shared = read();
    if (shared?.userId === user?.id && shared.locked) state = shared;
    if (!event.isTrusted || !user || state.locked || idleStage(state.lastActivity) === 'locked') { tick(); return; }
    const now = Date.now();
    if (now - state.lastActivity < 1000) return;
    state.lastActivity = now; write(); warning?.remove(); warning = null;
  }
  for (const name of ['pointerdown', 'keydown', 'scroll', 'touchstart']) document.addEventListener(name, activity, { capture: true, passive: true });
  function tick() {
    if (!user) return;
    if (state.lastActivity > Date.now()) { lock(); return; }
    const shared = read();
    if (shared?.userId === user.id && Number.isFinite(shared.lastActivity) && shared.lastActivity <= Date.now() && (shared.locked || (!state.locked && shared.lastActivity > state.lastActivity))) state = shared;
    if (state.locked || idleStage(state.lastActivity) === 'locked') { lock(!state.locked); return; }
    if (idleStage(state.lastActivity) !== 'warning') return;
    if (!warning) {
      warning = document.createElement('aside'); warning.setAttribute('role', 'alert');
      warning.style.cssText = 'position:fixed;right:20px;bottom:20px;z-index:2147483646;background:#fff4d8;color:#342b0b;border:1px solid #d3b461;border-radius:12px;padding:18px;font:15px system-ui;box-shadow:0 4px 24px #0002';
      warning.innerHTML = '<span></span> <button type="button">Continuar trabalhando</button>';
      warning.querySelector('button').onclick = () => {
        if (idleStage(state.lastActivity) === 'locked') { lock(); return; }
        state.lastActivity = Date.now(); write(); warning.remove(); warning = null;
      };
      document.body.append(warning);
    }
    warning.querySelector('span').textContent = `A tela bloqueará em ${Math.max(1, Math.ceil((IDLE_MS - Date.now() + state.lastActivity) / 1000))} segundos.`;
  }
  window.addEventListener('storage', event => {
    if (event.key !== storageKey || !user) return;
    const next = read();
    if (next?.userId !== user.id || !Number.isFinite(next.lastActivity) || next.lastActivity > Date.now()) return;
    state = next; if (!next.locked) restore(); tick();
  });
  function observeSession(session) {
    const nextUser = session?.user;
    if (nextUser?.id === user?.id) return;
    if (user && nextUser) { lock(); location.replace('/?select=1'); return; }
    if (!nextUser && user) {
      try { if (read()?.userId === user.id) localStorage.removeItem(storageKey); } catch {}
      user = null; restore(); location.replace('/?select=1'); return;
    }
    user = nextUser; if (!user) return;
    const saved = read();
    state = saved?.userId === user.id && Number.isFinite(saved.lastActivity) ? saved : { userId: user.id, lastActivity: Date.now(), locked: false };
    write(); tick();
  }
  let revision = 0;
  client.auth.onAuthStateChange((_event, session) => { revision++; queueMicrotask(() => observeSession(session)); });
  const initialRevision = revision;
  void client.auth.getSession().then(({ data }) => { if (revision === initialRevision) observeSession(data.session); });
  setInterval(tick, 1000);
  document.addEventListener('visibilitychange', tick); window.addEventListener('pageshow', tick);
  return api;
}
