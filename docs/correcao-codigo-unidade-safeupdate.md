# Correção do salvamento de código — 14/12/2026

A mensagem `UPDATE requires a WHERE clause` não indicava falta de acesso do administrador. A rotina de auditoria do código atualizava o contador singleton `private.tecno_revision` sem uma condição `WHERE`. A operação do inventário tinha a mesma instrução. O papel `authenticator` da API carrega `safeupdate` e rejeita esse padrão, inclusive em rotinas SECURITY DEFINER.

As duas instruções foram alteradas para `UPDATE private.tecno_revision SET revision=revision+1 WHERE id=true`. A chave primária booleana identifica o único contador permitido. Nenhuma proteção, RLS, autenticação ou autorização foi removida.

Os testes anteriores, executados pela conexão SQL administrativa, não reproduziam a biblioteca carregada pelo papel da API. A tentativa de carregar essa biblioteca diretamente na conexão de testes foi recusada pelo ambiente gerenciado; não foi contornada essa restrição. A regressão agora verifica explicitamente o filtro das duas rotinas. Também foram repetidos os testes transacionais de código compartilhado e do inventário, sempre com rollback. A conferência autenticada final pela interface depende da sessão do usuário; nenhum código real foi atribuído durante o teste.
