// Never render credential controls while the existing session is unresolved.
export async function initializePortalEntry({ recoveryRequested, establishRecoverySession, readSession, reveal, showUpdate, showRecovery, showLogin, showFailure }) {
  try {
    const recoverySession = recoveryRequested ? await establishRecoverySession() : null;
    const result = recoverySession ? { data: { session: recoverySession } } : await readSession();
    if (result.error) throw result.error;
    const session = result.data?.session;
    if (session) {
      if (recoveryRequested) showUpdate();
      else await reveal(session);
    } else if (recoveryRequested) showRecovery();
    else showLogin();
  } catch (error) { showFailure(error); }
}
