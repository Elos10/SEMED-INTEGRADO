# TecnoInventário — três níveis de acesso

| Nível | Funcionalidades |
|---|---|
| Administrador | Acesso total ao inventário, edição/exclusão, catálogo e etiquetas |
| Operador | Dashboard, cadastro de equipamentos, presença/conferência, criação/atribuição de etiquetas e Relatórios |
| Inventarista | Somente Dashboard e Relatórios, inclusive impressão/exportação autorizada |

“Presença” corresponde à opção existente Conferência de equipamentos. Operador não edita/exclui equipamentos, exclui etiquetas, transfere unidades ou administra o catálogo.

## Compatibilidade e segurança

- Perfis técnicos TECNO_ADMIN, TECNO_UNIDADE e TECNO_CONSULTA conservam seus IDs e vínculos; nomes passam a Administrador, Operador e Inventarista.
- Papéis antigos OPERADOR DE UNIDADE e CONSULTA são convertidos para OPERADOR e INVENTARISTA apenas no TecnoInventário. Unidades/alcances, vigências e demais sistemas não são ampliados.
- Três modelos de acesso em Usuários e acessos, sincronização do papel com o perfil e bloqueio de ajustes acima do nível.
- O serviço de gestão valida perfil, papel e permissões antes de escrever no Auth. Autenticação JWT e exclusividade administrativa do gestor de usuários preservadas.
- Cada RPC do inventário limita o acesso conforme perfis ativos atuais, mesmo diante de um ajuste individual indevidamente elevado. Ajustes ainda podem reduzir permissões.
- Operador pode atribuir uma etiqueta de estoque a equipamento da unidade autorizada, sem ganhar permissão geral de edição.
- Navegação e botões obedecem às permissões; acesso a telas não autorizadas é recusado também ao trocar a visão por código. Autorização de dados permanece no servidor com RLS e checagens explícitas.

## Verificação

Testes Node de matriz de telas, modelos, validação do gestor e sincronização; testes SQL com dados fictícios e rollback para criação, conferência, etiquetas, bloqueio de edição/exclusão/administração, isolamento entre unidades, proteção contra elevação por override e Inventarista somente leitura.

Não foram cadastrados usuários reais nem atribuídos novos acessos a pessoas. Verificação com sessão humana por nível não realizada.

A advertência preexistente do Supabase sobre proteção contra senhas vazadas desabilitada continua fora deste escopo.
