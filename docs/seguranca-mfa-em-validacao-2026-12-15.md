# MFA e senhas vazadas — implementação em validação

Registro da preparação inicial. A continuação e as evidências atuais estão em [MFA do SEMED Integra](mfa-seguranca-2026-12-15.md). Não interpretar este checklist histórico como confirmação de que a proteção nativa contra senhas vazadas foi habilitada.

## Preparado

- Portal: configuração explícita TOTP via Supabase Auth, QR exibido como imagem, chave somente em memória/DOM durante configuração, código de seis dígitos, escolha entre fatores verificados, confirmação da identidade antes/depois da verificação e exigência de AAL2 antes de revelar os sistemas.
- Não se remove nem substitui automaticamente autenticador existente. Recuperação de senha não deve remover MFA.
- Desbloqueio por inatividade: verifica senha isoladamente e renova a sessão original, sem substituir o token AAL2 por uma sessão nova AAL1. Sessão temporária de verificação é encerrada.
- Mensagem específica para erro de senha fraca/vazada retornado pelo Auth, sem revelar conteúdo da senha ou erro interno.
- 141 testes Node aprovados e build estático aprovado. Testes MFA usam simuladores; NÃO comprovam integração real do serviço.

## Pendências bloqueantes antes da publicação

1. Entrar no Dashboard Supabase, verificar plano e configuração TOTP e habilitar a proteção nativa contra senhas vazadas se disponível. A documentação exige plano Pro ou superior. Não contratar plano pago automaticamente. O conector disponível não oferece atualização da configuração Auth.
2. Exigir AAL2 também no servidor: contexto corporativo, RLS, funções administrativas com service-role, API Avaliações e ponte Comunicação/CREI. Não basta esconder a interface. Conferir tokens e sessões independentes do projeto de origem para que a ponte não permita contornar MFA.
3. Preparar recuperação de autenticador com conferência de identidade, registro de auditoria e revogação de sessões; não criar dispensa baseada em e-mail/metadado editável.
4. Testar com conta de ensaio autorizada: configuração, código incorreto/expirado, entrada AAL1 negada via API/RLS, AAL2 permitida sem ampliar escopo/unidade, recuperação de senha, troca obrigatória de senha, retorno ao portal, bloqueio por inatividade, suspensão/revogação e perda de autenticador. Não cadastrar MFA na conta real do usuário pelo agente.
5. Validar rejeição de senha sintética conhecida como vazada pelo Auth, sem enviar senha de usuário a serviços externos pelo cliente; verificar novamente o advisor.
6. Somente então arquivar migrações canônicas, publicar e conferir produção. Não executar publicação parcial que imponha o MFA apenas na tela.

## Evidências consultadas

- https://supabase.com/docs/guides/auth/auth-mfa/totp
- https://supabase.com/docs/guides/auth/password-security
- Advisor central: advertência de proteção contra senhas vazadas desativada ainda presente.
- Consulta agregada: zero fatores TOTP verificados no projeto central no início desta etapa. Não foram lidos segredos de fatores, tokens ou senhas.

Alterações locais: portal-auth.js, portal-entry-state.js, portal-idle-lock.js, scripts/portal-mfa.test.mjs e scripts/portal-idle-lock.test.mjs. Preservar a alteração anterior do usuário em scripts/build-portal.mjs fora desta etapa.
