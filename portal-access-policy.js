// Recovery never grants access: only a successful server response can do so.
export function accessFailure(error = {}) {
  const status = Number(error.status || 0);
  const code = error.code || '';
  if (status === 401 || ['PGRST301','PGRST303'].includes(code)) return { kind:'session', message:'Sua sessão precisa ser renovada. Entre novamente se o problema persistir.' };
  if (status === 403 || code === '42501') return { kind:'permission', message:'Seu perfil não autoriza este acesso.' };
  if (status === 429) return { kind:'rate', message:'Muitas solicitações. Aguarde antes de tentar novamente.' };
  if (status >= 500) return { kind:'service', message:'Serviço temporariamente indisponível. Tente novamente.' };
  if (error instanceof TypeError || /failed to fetch|network|timeout|fetcherror/i.test(error.message || '')) return { kind:'network', message:'Falha de conexão. Sua sessão foi preservada. Tente novamente.' };
  return { kind:'internal', message:'Não foi possível carregar seu acesso. Tente novamente ou contate o suporte.' };
}
export async function loadAccessContext(client, { retry=true, expectedUserId, wait=ms=>new Promise(resolve=>setTimeout(resolve,ms)) }={}) {
  let refreshed=false;
  for(let attempt=0; ; attempt++) {
    let result;
    try { result=await client.rpc('get_my_access_context'); }
    catch(error) { result={error}; }
    if(!result.error) {
      if(!result.data?.user) throw new Error('Perfil corporativo não localizado. Contate a administração.');
      if(result.data.user.active !== true) throw new Error('Perfil corporativo inativo. Contate a administração.');
      if(expectedUserId && result.data.user.id !== expectedUserId) throw new Error('A identidade da sessão mudou. Valide seu acesso novamente.');
      return result.data;
    }
    const failure=accessFailure(result.error);
    if(retry && failure.kind==='session' && !refreshed) {
      refreshed=true;
      let renewal;
      try { renewal=await client.auth.refreshSession(); }
      catch(error) { throw new Error(accessFailure(error).message); }
      if(renewal.error) throw new Error(accessFailure(renewal.error).message);
      if(!renewal.data?.session) throw new Error(failure.message);
      continue;
    }
    if(retry && ['network','service'].includes(failure.kind) && attempt<2) { await wait(250 * 2**attempt); continue; }
    throw new Error(failure.message);
  }
}
export function safePortalReturn(target, origin) {
  try {
    const url=new URL(target,origin);
    if(url.origin!==origin || !['http:','https:'].includes(url.protocol)) return '';
    return url.pathname+url.search+url.hash;
  } catch { return ''; }
}
