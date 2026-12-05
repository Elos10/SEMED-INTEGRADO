# Atualização de Inteligência Gerencial

## Entregas locais

- Identidade visual de CREI/SAE: fundo institucional, menu azul, cartões brancos, navegação superior e exclusão do fundo na impressão.
- Fontes centrais paginadas, com carga por contexto, reutilização em memória no mesmo ano, controle de respostas concorrentes e disponibilidade explícita.
- Resultados de Avaliações limitados às avaliações do ano e da unidade; último resultado por folha, estado CLOSED, cobertura de correção e alunos distintos com resultado.
- Financeiro separado em previsto, empenhado, liquidado e pago, com saldos próprios. Sem classificação automática de qualidade por percentual gasto.
- Objetos e financeiro identificados como institucionais quando não existe vínculo escolar validado. Comparações escolares não alteram essa abrangência.
- Comunicação e Prazos com contagens agregadas de ciência, resposta, validação, pendências, correção e lotes.
- Busca Ativa com fluxo, recebimento, primeira atuação, vínculos SAE, ações, encaminhamentos e conclusões. Não se somam esses conceitos como pessoas únicas.
- SAE distingue solucionado de encerrado sem solução e mostra coorte por abertura, não estoque histórico completo.
- Qualidade e Fontes apresenta disponibilidade, volume retornado e tempo de consulta central. Fontes externas exibem disponibilidade própria.

## Segurança e significado

Não há alteração de schema, grants ou políticas RLS. Os dados da origem continuam sujeitos à sessão individual e às autorizações central e de origem. O serviço retorna agregados sem nomes de pessoas, protocolos ou narrativas. Campos de classificação não reconhecidos são agrupados como Outro/não mapeado.

A referência de 30 dias sem atualização é informativa, não prazo legal. Retorno à frequência escolar não é presumido. Comparações entre avaliações são descritivas, não estudos pareados de evolução individual.

## Validação e implantação

Executar `node --test scripts/*.test.mjs` e `node scripts/build-portal.mjs`. O serviço `crei-decision-metrics` precisa receber os três arquivos de sua pasta, antes do frontend. Sua configuração existente usa verify_jwt=false, com validação explícita por auth.getUser(token) e verificação de permissões no código.

Em 04/12/2026, a revisão automática inicialmente bloqueou a substituição desse serviço por requerer autorização específica para manter essa configuração. Após autorização expressa do usuário, a função foi implantada na versão 3 e o frontend e580163 foi publicado. Confirmado: POST sem sessão e com token inválido retorna 401; GET retorna 405. A cópia da função anterior está preservada em tmp/crei-decision-metrics-rollback-v2.json. Permanecem necessárias conferências autenticadas por perfil e unidade em produção.

Não concluir homologação de produção apenas com testes locais: a validação visual realizada até aqui usou dados fictícios.
