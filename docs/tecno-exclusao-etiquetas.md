# Exclusão administrativa de etiquetas em estoque

- Botão Excluir Etiqueta somente com permissão administrativa do TecnoInventário, conferida novamente pelo servidor com o contexto corporativo atual.
- Apenas etiquetas sem equipamento associado e sem número utilizado em qualquer equipamento (inclusive arquivado).
- Confirmação explícita avisa para descartar cópias impressas antes de liberar o número.
- Exclusão remove a etiqueta disponível, preservando seu conteúdo original, autor e data na auditoria central.
- Número liberado entra em uma reserva privada por UUID de unidade e ano. Emissões priorizam o menor número liberado disponível. Etiquetas existentes não são renumeradas.
- Número, autor e sequência não são aceitos do cliente; o banco continua definindo os valores finais.
- O bloqueio transacional da revisão do inventário e as restrições únicas protegem contra duplicidade. Consulta desatualizada falha antes da exclusão.
- Reserva privada com RLS, sem acesso direto para anon/authenticated. Não há nova permissão de DELETE nas tabelas públicas.

## Verificação

120 testes Node aprovados. Teste SQL executado em transação com rollback, usando contas e registros fictícios: administrador exclui, operador e anônimo não excluem, escrita direta bloqueada, auditoria preservada, reaproveitamento de lacuna e fim da sequência, ausência de renumeração, etiqueta vinculada protegida, revisão desatualizada rejeitada e isolamento por ano.

Não foi excluída nenhuma etiqueta real. Validação de clique com uma sessão real do administrador não realizada; teste de interface executado com estado simulado.

Auditoria de segurança do Supabase: apenas o aviso preexistente de proteção contra senhas vazadas desabilitada; não foi alterado nesta tarefa.

## Reversão

É possível ocultar/remover o botão sem desfazer dados. Não restaurar cegamente a função antiga de alocação depois de exclusões: ela ignora números liberados. Não apagar a reserva nem a auditoria. Qualquer reversão do banco exige conferir as etiquetas reemitidas.
