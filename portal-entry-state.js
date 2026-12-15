// MFA is optional during the approved password-only rollout. Server permissions remain authoritative.
export const PORTAL_MFA_REQUIRED = false;

// Never render credential controls while the existing session is unresolved.
export async function initializePortalEntry({ recoveryRequested, establishRecoverySession, readSession, reveal, showUpdate, showRecovery, showLogin, showFailure }) {
  try {
    const recoverySession = recoveryRequested ? await establishRecoverySession() : null;
    const result = recoverySession ? { data: { session: recoverySession } } : await readSession();
    if (result.error) throw result.error;
    const session = result.data?.session;
    if (session) {
      if (recoveryRequested) await showUpdate();
      else await reveal(session);
    } else if (recoveryRequested) showRecovery();
    else showLogin();
  } catch (error) { showFailure(error); }
}

// Only Supabase Auth can upgrade a session. No local MFA approval/cache is used.
export function createPortalMfaFlow(client) {
  let pendingFactor = null;
  async function identity(expectedId) {
    const result = await client.auth.getUser();
    if (result.error || !result.data?.user?.id || (expectedId && result.data.user.id !== expectedId)) {
      throw new Error('Sua sessão mudou ou expirou. Entre novamente.');
    }
    return result.data.user.id;
  }
  async function state(expectedId) {
    await identity(expectedId);
    const result = await client.auth.mfa.getAuthenticatorAssuranceLevel();
    if (result.error) throw result.error;
    if (!['aal1', 'aal2'].includes(result.data?.currentLevel)) throw new Error('Não foi possível confirmar a segurança da sessão.');
    if (result.data.currentLevel === 'aal2') return { verified: true, factors: [] };
    const factors = await client.auth.mfa.listFactors();
    if (factors.error) throw factors.error;
    const all = factors.data?.all || factors.data?.totp || [];
    return { verified: false, factors: all.filter(f => f.status === 'verified' && f.factor_type === 'totp'),
      pending: all.filter(f => f.status === 'unverified' && f.factor_type === 'totp' && String(f.friendly_name || '').startsWith('Autenticador SEMED Integra')) };
  }
  return {
    state,
    async enroll(expectedId) {
      const current = await state(expectedId);
      if (current.verified || current.factors.length) throw new Error('Use o autenticador já cadastrado.');
      // Do not remove existing/unverified factors automatically. Never persist the secret.
      if (pendingFactor) return pendingFactor;
      if (current.pending.length) throw new Error('Reinicie a configuração não concluída antes de tentar novamente.');
      const result = await client.auth.mfa.enroll({ factorType: 'totp', issuer: 'SEMED Integra', friendlyName: 'Autenticador SEMED Integra' });
      if (result.error) throw result.error;
      if (!result.data?.id || !result.data.totp?.qr_code || !result.data.totp?.secret) throw new Error('Não foi possível preparar o autenticador.');
      pendingFactor = result.data;
      return pendingFactor;
    },
    async verify(expectedId, factorId, code) {
      if (!/^\d{6}$/.test(code)) throw new Error('Digite os 6 números do aplicativo autenticador.');
      const current = await state(expectedId);
      if (!current.factors.some(f => f.id === factorId) && pendingFactor?.id !== factorId) throw new Error('Autenticador não disponível para esta conta.');
      const result = await client.auth.mfa.challengeAndVerify({ factorId, code });
      if (result.error) throw result.error;
      await identity(expectedId);
      const assurance = await client.auth.mfa.getAuthenticatorAssuranceLevel();
      if (assurance.error || assurance.data?.currentLevel !== 'aal2') throw new Error('A segunda verificação não foi concluída.');
      const session = await client.auth.getSession();
      if (session.error || session.data?.session?.user?.id !== expectedId) throw new Error('Sua sessão mudou. Entre novamente.');
      pendingFactor = null;
      return session.data.session;
    },
    clear() { pendingFactor = null; },
    async discardPending(expectedId) {
      const current = await state(expectedId);
      if (current.verified || current.factors.length) throw new Error('Um autenticador confirmado não pode ser removido neste fluxo.');
      for (const factor of current.pending) {
        const result = await client.auth.mfa.unenroll({ factorId: factor.id });
        if (result.error) throw result.error;
      }
      pendingFactor = null;
    },
  };
}

export function passwordSecurityMessage(error = {}) {
  if (error.code === 'weak_password' || error.name === 'AuthWeakPasswordError') {
    return 'Esta senha é fraca ou consta em vazamentos conhecidos. Escolha outra senha, forte e exclusiva.';
  }
  return 'Não foi possível atualizar a senha. Verifique os requisitos e tente novamente.';
}
