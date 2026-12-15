# Testes locais de segurança PostgreSQL

Este pacote é somente de teste, não é dependência do portal em produção.

Instalar com pnpm install --frozen-lockfile e executar pnpm test neste diretório.

PGlite 0.6.3 executa PostgreSQL local em memória. O contexto corporativo e tabelas são fixtures mínimas; as funções/políticas são carregadas das migrações reais do projeto. Não há URL, credencial ou conexão de produção.

- test-priority.mjs: campos corporativos, confirmação de senha, permissões, alcance e financeiro do Monitoramento.
- test-assessments.mjs: alunos, turmas, folhas, resultados, rede, movimentação indevida, somente leitura e preservação do papel técnico de backend.

A complementação real é supabase/tests/security-priority-live.sql, cuja transação deve terminar em rollback. Nunca substituir rollback por commit.
