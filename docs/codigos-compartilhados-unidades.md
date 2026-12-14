# Código compartilhado das unidades

O administrador cadastra o código em **Tabelas Compartilhadas → Unidade educacional → Editar cadastro mestre**. O campo é texto numérico com exatamente três dígitos, de `001` a `999`, preservando zeros à esquerda. `000` é reservado. Não há atribuição automática nem numeração pela ordem da lista.

Unidades existentes sem código novo continuam com UUID, nome, vínculos e código legado intactos. O formulário apresenta o campo novo vazio, com a referência anterior preservada. Após o primeiro cadastro, o código torna-se permanente: a tela e o banco impedem alteração e reutilização, inclusive quando a unidade é inativada. Correções extraordinárias exigem procedimento de migração revisado, não edição comum.

O UUID continua sendo a chave interna. O código anterior fica em `avalia_educational_units.legacy_codes` e nos metadados dos catálogos compartilhados. A atualização dos espelhos ocorre pelo identificador estável, mantendo o ID de `semed_shared_options` e evitando duplicidade. O registro privado de códigos reserva a numeração, e a atribuição gera auditoria com usuário e data. Nome, situação e vínculo superior são salvos em uma única transação pela RPC `save_semed_shared_unit`.

Somente a administração do portal/cadastros pode atribuir o código. Gestores de outros sistemas, inclusive administradores do TecnoInventário, não recebem esse privilégio automaticamente. Os demais cadastros (diretorias, cargos, setores) mantêm seus formatos existentes.

O TecnoInventário consome o código central para emitir etiquetas. A configuração DETIC paralela não é mais utilizada, e a opção antiga de atribuição pelo inventário é bloqueada no banco. As tabelas legadas não são apagadas. A migração interrompe caso encontre código DETIC divergente para permitir conferência manual antes de alterar qualquer correspondência.

Na verificação inicial havia 78 unidades e nenhum código de três dígitos ou etiqueta DETIC emitida. Nenhum código foi escolhido para essas unidades durante a implantação. Cabe ao administrador preencher cada uma.

Testes: `node --test scripts/*.test.mjs`; SQL transacional em `supabase/tests/shared-unit-codes.sql` e regressão em `supabase/tests/tecnoinventario-integration.sql`. Sempre executar os testes SQL com rollback, sem deixar usuários, códigos ou equipamentos fictícios na produção.

Rollback: reverter a interface isoladamente não exige apagar códigos, aliases, etiquetas ou histórico. Se houver necessidade de suspensão, bloquear a RPC de gravação e revisar a migração preservando os identificadores. Não restaurar códigos antigos por atualização em massa, nem remover as proteções de unicidade durante uso normal.
