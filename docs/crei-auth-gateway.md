# Acesso ao CREI/SAE — resposta HTML na autenticação

Em 14/12/2026, uma sondagem sem credenciais de `/integrations/crei-backend/auth/v1/verify` retornou HTTP 526 (texto), enquanto a chamada direta ao mesmo serviço retornou HTTP 400 em JSON, conforme esperado para um corpo vazio. A rota voltou a retornar JSON em outra tentativa: falha intermitente de encaminhamento, não evidência de senha incorreta ou falta de perfil. O projeto Supabase apresentou estado `ACTIVE_HEALTHY`.

As chamadas de Auth do CREI/SAE e do portal, além da troca de sessão, agora passam por funções restritas no portal. Os destinos são fixos nos mesmos dois projetos Supabase existentes. O encaminhamento mantém API key, autorização e corpo; não encaminha cookies do portal, não usa chave privilegiada e não concede permissões. As rotas de dados e suas políticas RLS permanecem inalteradas.

O gateway não segue redirecionamentos com a sessão, não repete automaticamente verificações OTP nem renovações e retorna erro JSON controlado se o serviço responder HTML, conteúdo inválido ou erro de infraestrutura. TLS permanece validado normalmente. Indisponibilidade real do fornecedor não é convertida em acesso autorizado nem em dados vazios.

Testes de regressão em `scripts/auth-gateway.test.mjs`: encaminhamento limitado, credenciais preservadas apenas no destino correto, cookies excluídos, recusas 401/403 preservadas, proteção contra destino arbitrário, ausência de repetição e erro não JSON. A confirmação completa da entrada autenticada depende da sessão do usuário, sem leitura de tokens do navegador ou acesso aos registros pessoais durante o diagnóstico.
