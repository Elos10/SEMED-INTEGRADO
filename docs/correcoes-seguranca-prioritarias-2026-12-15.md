# Correções prioritárias de segurança — 15/12/2026

## Entregue nesta fase

### Cadastro corporativo

UPDATE/INSERT/DELETE e privilégios de estrutura de semed_people retirados de anon/authenticated. Usuário comum não altera o próprio e-mail, situação, vigência ou exigência de troca de senha.

O fluxo existente de troca de senha é preservado: um trigger privado observa a atualização real de encrypted_password pelo Auth e conclui a exigência. A função confirm_my_password_change apenas confirma esse estado; não atualiza o cadastro por solicitação do navegador. A definição de senha temporária pelo gestor de usuários continua marcando must_change_password=true na etapa administrativa posterior.

### Monitoramento

Autorização atual por operação e alcance no banco. Conta suspensa/expirada ou com troca de senha pendente não mantém acesso. Objetos e eventos obedecem a alcance global explicitamente atribuído, área/diretoria/unidade, autoria ou direcionamento. Filhos herdam o contexto do objeto, sem confiar em área enviada no próprio evento. Financeiro aplica o alcance do objeto; suas restrições administrativas anteriores permanecem.

Autoria/data/identificação originais preservadas. Exclusão lógica exige permissão de excluir. O adaptador grava objetos antes dos registros dependentes, evitando que uma corrida de requisições viole a validação de parentesco.

### Avaliações

API publicada em Elos10/Gest-o-de-Avalia-es, commits 60f91c7 e c0d0936. Portal encaminha /avaliacoes e /api a esse serviço. A API consulta a autorização corporativa atual em cada requisição e não usa cache de permissões por token. Metadados editáveis do usuário não concedem perfil.

Escopos de unidade limitam alunos, turmas, folhas, processamentos, resultados, contagens e relações aninhadas usadas em relatórios/PDF/CSV. Avaliações de rede mantêm seus metadados, sem trazer folhas de alunos de outras unidades. Escrita e exportação exigem permissões específicas; READ_ONLY impede escrita. Contexto assíncrono separado por requisição, com teste concorrente.

O banco recebeu 31 políticas restritivas adicionais para chamadas Data API autenticadas. Políticas do usuário técnico da API limitadas à organização foram preservadas: o escopo da requisição da API é conferido na aplicação.

Não foram atribuídas novas unidades nem ampliados acessos. A verificação de impacto mostrou configurações existentes ALL/AREA no Monitoramento e ALL em Avaliações; acessos globais explícitos permanecem globais. Para futuros usuários de unidade, o administrador precisa configurar UNIT ou vínculos válidos; não há fallback global.

## Validação e publicação

Antes de publicar:

- 126 testes Node do portal aprovados.
- 98 testes Vitest de Avaliações aprovados, incluindo autenticação, escopo e concorrência.
- 35 verificações em PostgreSQL local (PGlite) aprovadas, com modelo mínimo do contexto corporativo, sem conexão com produção (33 iniciais e duas adicionais de referência a objeto fora do alcance).
- Typecheck da API/entrada Vercel e builds de produção aprovados.

Depois da aplicação das migrações:

- supabase/tests/security-priority-live.sql executado no banco real com usuários, turmas, alunos e objetos fictícios, dentro de transação revertida.
- Confirmados bloqueio de autoalteração corporativa, confirmação de senha dependente do Auth, escrita autorizada e negação entre áreas, financeiro, consulta sem criação, leitura e transferência de aluno entre unidades e bloqueio de conta suspensa.
- Nenhum usuário fictício permaneceu no banco. Nenhum cadastro real foi editado, excluído ou transferido.
- Healthcheck público através do portal retorna authorization=unit-scope-v1.
- Consulta anônima às rotas protegidas é recusada.
- Verificador de segurança Supabase sem novas advertências; permanece a advertência anterior de proteção contra senhas vazadas desabilitada.

O teste local não substitui Supabase completo, razão pela qual houve verificação adicional transacional no banco real. Testes não equivalem a validação manual de todas as contas existentes. Não foram lidas credenciais, tokens ou arquivos .env.

## Reproduzir

Portal: node --test scripts/*.test.mjs

PostgreSQL local: instalar dependências fixadas em scripts/security-postgres com pnpm install --frozen-lockfile; nesse diretório executar pnpm test.

Avaliações: no repositório do serviço, pnpm test, pnpm typecheck e pnpm build. A cópia histórica modules/gestao-avaliacoes no portal não é o artefato servido pela rota /avaliacoes.

## Limites e próximos controles

Esta fase atende às três prioridades solicitadas. MFA, proteção contra senhas vazadas, imutabilidade adicional da auditoria de Comunicação, cabeçalhos/CSP, retenção e recuperação de backups continuam como próximas etapas. Não foram habilitados sem a preparação necessária.

Não reverter as permissões antigas para resolver um problema de tela: isso reabre a falha. Preservar as migrações corretivas; eventuais ajustes devem manter a negação por padrão e passar novamente nos testes negativos.
