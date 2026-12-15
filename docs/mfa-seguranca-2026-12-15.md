# MFA do SEMED Integra — 15/12/2026

## Atualização: exigência suspensa por solicitação do usuário

Em 15/12/2026, o usuário solicitou o retorno ao acesso por e-mail, senha e cadastro corporativo autorizado, pois ainda não possui autenticador. `PORTAL_MFA_REQUIRED=false` na interface e `private.portal_security_settings.mfa_required=false` nos dois projetos. Nenhum fator existente foi excluído. As políticas originais por perfil, operação e unidade, assim como o bloqueio por inatividade, permanecem. A suspensão reduz a proteção de entrada e deve ser reavaliada após disponibilização dos autenticadores.

Validação desta alteração: 146 testes Node, 26 verificações PostgreSQL de MFA/RLS e build estático. As duas novas regressões verificam consulta das permissões corporativas sem MFA e recusa de autorização mesmo com MFA opcional.

Histórico anterior: MFA ativado nos dois projetos, depois da conferência dos artefatos públicos. Publicação da interface principal confirmada no Vercel, revisão cbd42b4, implantação 4E1QHYaamTHxkkREemiBH8zgHuXx. Comunicação: revisão 5a7fc37, protocolo v2 conferido no JavaScript público. API Avaliações: revisão 0599867 com publicação confirmada. A exigência descrita abaixo foi substituída pela configuração acima.

## Controle entregue

TOTP (aplicativo autenticador) no acesso ao portal, com configuração individual explícita, escolha entre fatores verificados e confirmação de código. QR/chave não são enviados a geradores externos, gravados em arquivos nem mantidos no armazenamento do navegador. Senha e código nunca devem ser informados ao suporte.

AAL2 não concede novos perfis/unidades: as autorizações corporativas e os escopos continuam obrigatórios. Recuperar a senha não dispensa o segundo fator. A conta entra no fluxo de configuração se ainda não tiver autenticador; não há botão para ignorar MFA.

O servidor central confere AAL2, fator TOTP verificado e sessão Auth existente/vigente. Contexto corporativo, auxiliares de autorização, políticas restritivas adicionais em tabelas públicas/Storage e uma função pre-request do PostgREST fazem a verificação. Políticas anteriores não foram substituídas. A API Avaliações confere o contexto atual antes de qualquer consulta acadêmica. A gestão corporativa com service-role também exige esse contexto.

No CREI/SAE e Comunicação, a ponte valida o token e o contexto central. A sessão de origem é verificada no servidor e vinculada por session_id a uma prova privada, não editável por clientes. A prova vale no máximo cinco minutos e é revalidada pelo cliente a cada dois minutos. Expiração/falha de renovação nega acesso; não há fallback para senha simples. Revogação central pode levar até cinco minutos para encerrar o acesso de uma sessão de origem já vinculada; essa janela é explícita, não revogação instantânea entre bancos.

A função pre-request protege também RPCs SECURITY DEFINER da origem. RLS adicional cobre tabelas, Realtime e Storage. O protocolo antigo da ponte só funciona durante a implantação desativada e é recusado após ativação. Endpoints históricos de gestão de usuários de Comunicação permanecem encerrados conforme o código versionado; a gestão deve ocorrer no portal corporativo.

Desbloqueio por inatividade e confirmação de senha para abertura da Comunicação Protegida verificam a senha em sessão isolada, preservando o token MFA original. A sessão isolada é encerrada ao terminar. Não são criadas cópias locais de aprovação MFA.

## Testes antes da ativação

- 144 testes Node do portal, incluindo reinício explícito de configuração abandonada sem remover autenticador confirmado.
- 100 testes Vitest de Avaliações e build de produção.
- 98 testes Node da Comunicação/CREI, incluindo a ponte em execução simulada; build Next de produção.
- 61 verificações PostgreSQL local: 35 da etapa anterior e 26 de MFA, sessão, prova de origem, RLS, Storage, RPC e resolução do gate pelo cliente técnico.
- 11 verificações no Supabase Auth real, com conta fictícia sem perfis/módulos: entrada AAL1, configuração TOTP, código incorreto/expirado recusado, elevação AAL2, nova entrada só com senha novamente AAL1 e remoção do fator de ensaio.
- Depois da ativação, 16 verificações reais aprovadas: AAL1 recusado no contexto, tabela corporativa e API Avaliações; AAL2 aceito para o próprio cadastro fictício, sem consulta a dados escolares.
- Dois testes transacionais nos bancos reais, com ativação apenas dentro da transação e ROLLBACK: bloqueios AAL1, contexto AAL2, metadados editáveis ignorados, remoção do fator, prova de origem exclusiva do servidor e expiração.
- Conferência de carregamento anônimo no navegador local. Não equivale a teste manual autenticado de cada conta/tela. Nenhuma conta real recebeu autenticador cadastrado pelo agente.

O relógio do ambiente de teste apresentava diferença aproximada de 85 segundos; o ensaio automatizado TOTP usou a hora retornada pelo serviço. Nos dispositivos dos usuários, manter data/hora automáticas.

## Implantação coordenada

As migrações stage criam os controles com mfa_required=false. Depois de testes, atualização das funções, aplicações e confirmação das publicações, a ativação é feita por migração separada em cada projeto. Não ativar antes de ambas as aplicações e ponte estarem prontas. Testes fictícios não modificam registros de alunos/atendimentos.

Migração central: 20261215182457_stage_portal_mfa_enforcement.
Migração de origem: 20261215182503_stage_portal_mfa_session_binding. A cópia em supabase/security/source-project é arquivo de referência, NÃO migração do projeto central.

Ativação central: 20261215191028_activate_portal_mfa_requirement. Ativação da origem: 20261215191033_activate_portal_mfa_requirement. A publicação automática do portal não iniciou a partir do push; foi feita pelo painel Vercel com a referência exata do commit testado, sem mudar configurações ou plano.

Conferência final: exigência ativa nos dois projetos; 53 gates restritivos no central e 39 na origem. A migração central 20261215191500 preserva a resolução do pre-request pelo cliente técnico service_role, sem novos privilégios de tabela/EXECUTE. Sua execução foi verificada sob esse papel. A conta Auth fictícia e seus fatores foram removidos; a conta fictícia da origem existiu apenas em transação revertida. Logs de auditoria de infraestrutura são preservados conforme o serviço.

## Recuperação de autenticador

1. Usuário procura equipe responsável; não enviar senha, QR ou código ao suporte.
2. Operador autorizado confere identidade por canal institucional independente e registra chamado/justificativa. E-mail recebido sozinho não é prova suficiente.
3. Operador usa o Dashboard Auth sob sua própria conta administrativa protegida, confere o usuário exato, revoga sessões e remove apenas o fator perdido. Não abrir exceção permanente nem alterar metadados para contornar MFA.
4. Usuário entra novamente e cadastra o novo autenticador pessoal. Confirmar em chamado a recuperação, sem registrar segredo/códigos.
5. Revogar também sessões de origem vinculadas na resposta a incidente; sua expiração automática tem limite de cinco minutos. O operador pode obter os identificadores de sessão pelos registros privados, nunca pelos dados de alunos.

Essa recuperação administrativa não é oferecida como autoatendimento inseguro e não foi executada em nenhuma conta real.

## Limitação de plano — senhas vazadas

Painel autenticado confirmou organização Semed no plano Free e opção nativa “Prevent use of leaked passwords” disponível apenas no Pro ou superior. Não houve contratação nem ativação desse recurso. A mensagem de senha fraca/vazada está preparada para o erro oficial do Auth, mas NÃO substitui a proteção nativa ausente.

É necessário o responsável contratar/autorizar um plano compatível; depois habilitar e testar rejeição de senha sintética conhecida, sem alterar a senha de usuário real. Não foi criado um serviço paralelo que receba senhas para contornar a limitação de plano.

## Operação e rollback

Não restaurar políticas amplas da etapa anterior. Se houver falha de tela, preservar as políticas e o escopo e corrigir o cliente. Desativar a exigência MFA reduz uma proteção e requer autorização explícita do responsável, com justificativa, prazo, auditoria e plano de restauração; não fazer isso como tentativa automática de resolver login.

Persistem advertências preexistentes do advisor: proteção nativa de senhas vazadas ausente e funções SECURITY DEFINER históricas da origem. Essas funções passam também pelo gate MFA do PostgREST; a revisão individual de seu desenho permanece uma etapa própria.

Referências: https://supabase.com/docs/guides/auth/auth-mfa/totp ; https://supabase.com/docs/guides/api/securing-your-api ; https://supabase.com/docs/guides/auth/password-security
