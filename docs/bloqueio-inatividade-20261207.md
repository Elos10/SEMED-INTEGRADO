# Bloqueio por inatividade e navegação

## Comportamento

Dentro do portal, a sessão central coordena um bloqueio de privacidade aos 120 segundos sem interação. Aos 105 segundos aparece um aviso. Clique, teclado, toque e rolagem são atividade; consultas automáticas não são. O estado é compartilhado entre abas da mesma origem e continua após navegar para outro sistema.

O bloqueio torna o conteúdo invisível e inerte e impede novas requisições de dados pelos clientes HTTP integrados. Não salva nem envia formulários. Requisições já recebidas pelo servidor não podem ser desfeitas pelo bloqueio. A autorização e o isolamento entre unidades continuam sendo aplicados no servidor/RLS: este recurso não substitui esses controles nem protege contra comprometimento do navegador.

A senha da conta central é validada sem armazenamento da senha. A identidade corrente e a identidade autenticada são confirmadas novamente antes de liberar a tela. Somente para a mesma conta, os tokens são renovados pelo SDK, mantendo a página e os formulários e respeitando políticas de sessão única. Uma sessão de verificação não adotada é encerrada com escopo local. CAPTCHA segue a configuração existente. Erros não liberam a tela. Há uma opção explícita de sair e autenticar novamente quando necessário.

Comunicação Protegida limpa os dados desmascarados ao bloquear. O desbloqueio não os revela novamente. As aplicações acessadas diretamente fora do domínio do portal mantêm seu fluxo independente.

## Correção do retorno ao portal

Os links usam `/?select=1`, sem logout e sem retorno automático para um módulo. Falha transitória na consulta de permissões não apaga mais a sessão e apresenta tentativa de recarga de acesso, não uma nova solicitação de senha. Cache de permissões é vinculado à identidade, descartado em mudança de conta e não substitui validação pelo servidor.

A inicialização HTML mostra somente uma mensagem neutra de carregamento. O formulário real começa oculto e só aparece após confirmar ausência de sessão, ou por solicitação explícita de recuperação de senha. Isso elimina a passagem visual pelo login em retornos autenticados, sem exibir os aplicativos antes da validação de acesso.

## Validação

Testes de relógio, atividade real/sintética, bloqueio persistido, requisições HTTP, concorrência entre abas, verificação de senha e identidade. Testes existentes das três aplicações e builds locais. Conferência autenticada em produção depende da conta de teste disponível e deve ser reportada separadamente.

## Rollback

Reverter conjuntamente os commits desta entrega nos três repositórios. Não há alteração de esquema, política RLS ou migração de dados. Não remover correções anteriores de autenticação ao reverter apenas o bloqueio.
