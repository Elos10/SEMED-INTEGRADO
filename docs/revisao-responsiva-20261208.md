# Revisão responsiva — 08/12/2026

## Escopo implementado

Portal inicial e os cinco sistemas: Gestão de Avaliações, Monitoramento, Comunicação, CREI/SAE e Inteligência Gerencial. A entrega altera apresentação e interação dos menus; não altera permissões, dados, cálculos ou operações de cadastro.

- Celular: campos em coluna, fonte de entrada de 16 px, alvos principais de toque de 44 px, títulos sem competição com a marca de fundo.
- Tablet: menus recolhíveis até 1023 px em Avaliações e Monitoramento; CREI/Comunicação preservam seu menu recolhível existente, agora invisível também para foco quando fechado, com botão de fechar e Escape. Inteligência recebe menu compacto expansível e rotulado.
- Tabelas extensas: rolagem horizontal dentro do quadro, sem esconder campos ou colunas. Formatos de impressão permanecem separados, sem aplicação das novas folhas de estilo de tela.
- Portal: cartões, busca, cabeçalho e rodapé reorganizados para larguras menores e página com rolagem vertical.
- Bloqueio por inatividade: campos e botões adequados ao toque, mantendo os mesmos dois minutos e validação da senha.

## Evidências e limites

Conferência no navegador com prévias locais de dados fictícios e folhas de estilo reais dos builds em 320, 390, 768, 1024 e 1440 px. Nas páginas representativas verificadas, não ocorreu transbordamento horizontal do documento, os campos ficaram dentro da largura disponível e as tabelas mantiveram suas colunas em contêineres roláveis. Menu gerencial: abertura, recolhimento e fechamento ao selecionar uma opção conferidos; menu de Avaliações abriu no tamanho de tablet.

Testes automatizados de inclusão dos arquivos, isolamento de impressão, configuração de menus, controles táteis, responsividade e regressões existentes. Builds das três aplicações concluídos. A prévia não equivale a testar todas as telas autenticadas, teclado virtual e leitores de tela em dispositivos físicos. Recomenda-se homologação final em Safari/iOS e Chrome/Android, incluindo formulários longos, anexos e impressão nativa. Não há certificação completa de acessibilidade nesta entrega.

## Reversão

Reverter os commits desta entrega nos três repositórios. Não há migração de banco ou alteração de políticas de acesso. As correções anteriores de autenticação e bloqueio continuam independentes.
