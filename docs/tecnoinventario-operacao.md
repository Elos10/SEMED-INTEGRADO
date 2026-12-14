# TecnoInventário no SEMED Integra

Rota: `/modules/tecnoinventario/`. Entrada pelo cartão TecnoInventário do portal.

## Identidade e acesso

O sistema utiliza a sessão central e o bloqueio por inatividade do SEMED Integra. Não há senha compartilhada, login paralelo ou chave privilegiada no navegador. A conta deve estar ativa, com período de acesso válido, senha inicial já alterada e permissão no módulo.

Em Usuários e acessos, os perfis disponíveis são:

| Perfil | Acesso |
|---|---|
| Administrador Geral / TecnoInventário — Administração | Gestão global, códigos DETIC, catálogo, transferências e arquivamento. |
| TecnoInventário — Unidade | Cadastro, edição e conferência no alcance expressamente configurado; sem exclusão, transferência ou administração de catálogo. |
| TecnoInventário — Consulta | Leitura e relatórios no alcance expressamente configurado. |

Para usuários da unidade, selecionar alcance **Somente a unidade** e informar o nome canônico exato ou UUID da unidade compartilhada. Sem alcance não há liberação automática de dados. `ALL` libera a rede apenas quando explicitamente configurado. `READ_ONLY` exige referência da unidade e impede alterações mesmo se houver permissões de escrita. Os demais modos não concedem alcance patrimonial. Os ajustes individuais de permissões e expiração do portal são respeitados a cada requisição. Perfis de Avaliações não concedem acesso patrimonial automaticamente.

Nenhum usuário foi automaticamente associado aos novos perfis. O perfil já existente Administrador Geral recebeu a entrada do novo módulo.

## Unidades e etiquetas

As unidades são as mesmas de `avalia_educational_units`, mantidas pelo cadastro compartilhado do portal. Não é possível criar, renomear ou excluir escolas dentro do inventário.

O inventário utiliza o **código compartilhado de três dígitos** cadastrado pelo administrador em Tabelas Compartilhadas do portal. Não existe mais atribuição paralela pelo TecnoInventário. O código deve ter de `001` a `999`, não é gerado automaticamente e, após atribuído, não pode ser alterado nem reutilizado. Referências anteriores são preservadas como aliases; o UUID da unidade não muda.

As sequências são reservadas transacionalmente no banco e protegidas por unicidade. O servidor ignora números, sequências, autor e data propostos pelo navegador. O QR abre a rota autenticada do módulo; não contém ficha completa pública. Uma conferência registra o observado e a divergência, sem transferir ou mudar a situação cadastrada automaticamente. Transferências exigem permissão de direcionamento nas duas unidades.

## Persistência e histórico

Tabelas patrimoniais: `tecno_equipment`, `tecno_labels`, `tecno_checks`, `tecno_movements` e `tecno_catalog`. `tecno_unit_settings` permanece apenas para compatibilidade histórica, sem atribuição de código por esse caminho. Chaves de unidade e usuário referenciam cadastros centrais. Alterações passam por RPCs com checagem de permissão e alcance; a API de tabelas não permite escrita direta. As leituras diretas também têm RLS.

Exclusão de equipamento é arquivamento lógico e não apaga etiquetas, conferências ou histórico. As operações são auditadas em `semed_audit`, e alterações/transferências preservam antes/depois em `tecno_movements`.

O catálogo inicial preserva 177 modelos técnicos. Importação CSV do catálogo permanece disponível à administração. Restauração integral de JSON foi desativada por substituir dados de todos os usuários e conflitar com as unidades compartilhadas. Importação de equipamentos legados exige etapa própria de correspondência de unidades e aprovação, sem sobrescrever dados centrais. Os dados originais em `C:/EDER/CODEX/TECNOINVENTARIO/dados` permanecem intactos e não foram importados.

## Verificação e limites

`node --test scripts/*.test.mjs`: inclui regressão do portal e testes do adaptador. `supabase/tests/tecnoinventario-integration.sql`: executar em transação e reverter. Usa contas fictícias transacionais, não credenciais reais.

Foram validados anonimato, perfil sem acesso, isolamento por unidade na RPC e no SELECT direto, proibição de escrita direta, revogação, catálogo restrito, concorrência otimista, numeração de etiquetas pelo servidor e integridade da conferência. As contas e equipamentos de teste não permanecem no banco.

A primeira versão carrega o conjunto autorizado do inventário para manter os filtros e relatórios existentes. A revisão global impede gravação sobre consulta desatualizada; em conflito, recarregar antes de repetir. Para acervos muito grandes, a próxima otimização é paginação e agregação no servidor, sem mudar o alcance autorizado.

O aviso de senhas vazadas desabilitado do Supabase já existia antes desta integração; não foi desativada nenhuma proteção nesta fase.

## Rollback

Se necessário, reverter apenas o commit de aplicação para retirar o cartão e a rota publicada; desativar o módulo em `semed_modules` impede novos acessos de perfis comuns. Não apagar as tabelas após início de uso. Para suspensão inclusive do administrador central, revogar EXECUTE dos RPCs e funções privadas específicas do inventário. Não alterar funções de autenticação do portal nem dados de outros sistemas. Qualquer rollback operacional deve preservar histórico e ser validado pelo responsável.
