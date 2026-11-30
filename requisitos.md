# TeamKitCollection — Especificação de Requisitos de Software

**TKC-ERS-001 | versão 1.0 — proposta para avaliação | 30/11/2026 | AGT-ADS → AGT-001**

Repositório: edinhogrubert/TeamKitCollection; referência main. Custo adicional R$ 0,00. Publicação documental autorizada diretamente por HUMAN-001 (#TRUE); não constitui aprovação de implementação ou das propostas. Esta edição Markdown consolida a análise apresentada no chat, com diagramas e controles interativos convertidos em texto e critérios agrupados.

## 1. Finalidade
Permitir estimar a entrega completa, identificar trabalho existente e residual, distribuir especialidades, dependências, caminho crítico, riscos, esforço, prazo e critérios de conclusão. A metodologia de IA não integra o escopo funcional.

## 2. Visão e limites
Aplicação web para organizar, preservar, pesquisar e compartilhar coleções de camisetas esportivas, de pequenos acervos a centenas ou milhares de itens. Centraliza fotos e informações dispersas em planilhas, anotações e redes sociais. Não inclui comércio eletrônico, pagamentos, leilões, autenticação automática de peças, avaliação comercial automática, apps nativos, IA obrigatória em runtime, integrações comerciais obrigatórias ou serviços pagos.

## 3. Atores
Visitante: conteúdo público; colecionador: conta e acervo; administrador: usuários, permissões e ocorrências; operador: diagnóstico e recuperação; sistema: validação, persistência e autorização. Atualmente catálogo local sem autenticação.

## 4. Classificação
Concluído*: implementação identificada, não nova homologação; parcial: implementação incompleta; pendente: previsto; proposto: sujeito a aprovação; não verificado: evidência insuficiente. P0 essencial, P1 produto principal, P2 evolução, P3 opcional. Prioridades condicionais de moderação aplicam-se somente se social aprovado.

## 5. Arquitetura
Usuários → gateway/proxy HTTPS (a consolidar) → React/TypeScript/Vite → Python/FastAPI/Psycopg → PostgreSQL 16. Preservar arquitetura existente salvo justificativa. Distribuição e replicação são evolução independente.

## 6. Requisitos funcionais

### M01 — Catálogo

| ID | Requisito | Prioridade | Estado |
|---|---|---|---|
| RF-001 | Cadastrar camiseta | P0 | Concluído* |
| RF-002 | Listar camisetas | P0 | Concluído* |
| RF-003 | Editar camiseta | P0 | Concluído* |
| RF-004 | Excluir camiseta | P0 | Concluído* |
| RF-005 | Confirmar exclusão | P0 | Concluído* |
| RF-006 | Registrar equipe | P0 | Concluído* |
| RF-007 | Registrar temporada | P0 | Concluído* |
| RF-008 | Registrar modelo | P0 | Concluído* |
| RF-009 | Registrar conservação | P0 | Concluído* |
| RF-010 | Registrar modalidade esportiva | P1 | Pendente |
| RF-011 | Registrar país | P1 | Pendente |
| RF-012 | Registrar fabricante | P1 | Pendente |
| RF-013 | Classificar tipo de uniforme | P1 | Parcial |
| RF-014 | Registrar nome do jogador | P1 | Pendente |
| RF-015 | Registrar número do jogador | P1 | Pendente |
| RF-016 | Registrar descrição e observações | P1 | Pendente |
| RF-017 | Registrar data de aquisição | P1 | Pendente |
| RF-018 | Registrar tamanho | P1 | Proposto |
| RF-019 | Visualizar detalhes individuais | P1 | Proposto |
| RF-020 | Registrar valor de aquisição | P2 | Proposto |

**Regras e critérios de aceitação:** Equipe 1–120, temporada 1–24, modelo 1–80 e conservação nova/excelente/boa/regular são obrigatórios atualmente. Novos atributos opcionais, modalidade a definir; valor exige moeda, data de aquisição não futura. ID e data de cadastro automáticos. Aceite: CRUD válido, rejeição de inválidos, identidade preservada, cancelamento sem alteração, confirmação de exclusão, fotos removidas em cascata, exemplares semelhantes permitidos, migração compatível e autorização por proprietário.

### M02 — Fotografias

| ID | Requisito | Prioridade | Estado |
|---|---|---|---|
| RF-021 | Adicionar fotografia | P0 | Concluído* |
| RF-022 | Visualizar fotografia | P0 | Concluído* |
| RF-023 | Substituir fotografia | P0 | Concluído* |
| RF-024 | Remover fotografia | P0 | Concluído* |
| RF-025 | Validar formato e tamanho | P0 | Concluído* |
| RF-026 | Prévia antes do envio | P1 | Concluído* |
| RF-027 | Múltiplas fotografias | P1 | Proposto |
| RF-028 | Fotografia principal | P1 | Proposto |
| RF-029 | Classificar fotografias | P2 | Proposto |
| RF-080 | Visualização ampliada | P1 | Proposto |
| RF-081 | Representação sem foto | P1 | Concluído* |
| RF-082 | Miniaturas otimizadas | P1 | Proposto |
| RF-083 | Confirmar remoção | P0 | Concluído* |

**Regras e critérios de aceitação:** JPEG/PNG, máximo 2 MiB, uma foto por camiseta atualmente em PostgreSQL. Limite futuro a dimensionar. Aceite: recuperar imagens válidas, rejeitar inválidas no backend, preservar foto anterior em falha, remover foto sem excluir camiseta, persistir após reinício, manter proporções, evitar imagens grandes na listagem, não deixar órfãos, proteger fotos privadas e preservar imagens em migração.

### M03 — Pesquisa

| ID | Requisito | Prioridade | Estado |
|---|---|---|---|
| RF-030 | Pesquisar equipe | P0 | Concluído* |
| RF-031 | Pesquisar temporada | P0 | Concluído* |
| RF-032 | Pesquisar modelo | P0 | Concluído* |
| RF-033 | Filtrar conservação | P0 | Concluído* |
| RF-034 | Filtrar presença de foto | P0 | Concluído* |
| RF-035 | Ordenar recentes | P0 | Concluído* |
| RF-036 | Ordenar antigas | P0 | Concluído* |
| RF-037 | Ordenar equipe alfabeticamente | P0 | Concluído* |
| RF-038 | Combinar filtros | P0 | Concluído* |
| RF-039 | Filtrar modalidade | P1 | Pendente |
| RF-040 | Filtrar país | P1 | Proposto |
| RF-041 | Filtrar fabricante | P1 | Proposto |
| RF-042 | Paginar resultados | P1 | Proposto |
| RF-084 | Pesquisar jogador | P1 | Proposto |
| RF-085 | Pesquisar fabricante | P1 | Proposto |
| RF-086 | Pesquisar descrição | P2 | Proposto |
| RF-087 | Contar resultados | P1 | Proposto |
| RF-088 | Limpar filtros | P1 | Não verificado |
| RF-089 | Estado vazio | P1 | Não verificado |
| RF-090 | Filtrar coleção | P1 | Proposto |
| RF-091 | Busca sem distinção de acentos | P2 | Proposto |

**Regras e critérios de aceitação:** Aceite: busca sem distinção de caixa, filtros AND, ordenação consistente, paginação além dos 100 registros atuais, limpar filtros, estado vazio não é erro, respeitar permissões e contar total filtrado.

### M04 — Identidade

| ID | Requisito | Prioridade | Estado |
|---|---|---|---|
| RF-043 | Criar conta | P0 | Pendente |
| RF-044 | Autenticar | P0 | Pendente |
| RF-045 | Encerrar sessão | P0 | Pendente |
| RF-046 | Recuperar acesso | P0 | Pendente |
| RF-047 | Editar perfil | P1 | Pendente |
| RF-048 | Gerenciar permissões | P0 | Pendente |
| RF-049 | Excluir própria conta | P0 | Proposto |
| RF-050 | Isolar dados | P0 | Proposto |
| RF-092 | Proprietário da camiseta | P0 | Proposto |
| RF-093 | Proprietário da coleção | P0 | Proposto |
| RF-094 | Expiração de sessão | P0 | Proposto |
| RF-095 | Invalidar sessões | P0 | Proposto |
| RF-096 | Bloquear contas desativadas | P0 | Proposto |
| RF-097 | Alterar credenciais | P1 | Proposto |
| RF-098 | Exibir perfil | P1 | Proposto |

**Regras e critérios de aceitação:** Identidade interna, nome, identidade de autenticação, e-mail conforme mecanismo, estado, papel, data de criação. Tecnologia a decidir com custo zero. Aceite: cadastro/login, negar operações privadas anônimas e acesso cruzado inclusive por manipulação de ID, logout efetivo, credenciais protegidas, recuperação preserva dados, política de exclusão, migração segura e autorização no backend. Bloqueador de publicação.

### M05 — Coleções

| ID | Requisito | Prioridade | Estado |
|---|---|---|---|
| RF-051 | Criar coleção | P1 | Pendente |
| RF-052 | Associar camisetas | P1 | Pendente |
| RF-053 | Múltiplas coleções | P1 | Proposto |
| RF-054 | Editar coleção | P1 | Proposto |
| RF-055 | Excluir coleção | P1 | Proposto |
| RF-056 | Visibilidade pública/privada | P1 | Pendente |
| RF-099 | Remover associação | P1 | Proposto |
| RF-100 | Visualizar coleção | P1 | Proposto |
| RF-101 | Contar itens | P1 | Proposto |
| RF-102 | Imagem de apresentação | P2 | Proposto |
| RF-103 | Camisetas sem coleção | P1 | Proposto |

**Regras e critérios de aceitação:** Acervo é o conjunto de itens físicos; coleção é agrupamento. Proposta N:N sem duplicar camiseta. Aceite: CRUD de coleção inclusive vazia, associação sem duplicidade, remover associação ou coleção preserva camiseta, impedir associação de item alheio e respeitar privacidade.

### M06 — Compartilhamento

| ID | Requisito | Prioridade | Estado |
|---|---|---|---|
| RF-057 | Compartilhar por link | P1 | Pendente |
| RF-069 | Consultar coleções públicas | P1 | Proposto |
| RF-104 | Revogar compartilhamento | P0 | Proposto |
| RF-105 | Visualizar pública sem login | P1 | Proposto |
| RF-106 | Ocultar dados financeiros | P0 | Proposto |
| RF-107 | Perfil público | P2 | Proposto |
| RF-108 | Alterar visibilidade | P0 | Proposto |
| RF-109 | Prévia pública | P2 | Proposto |

**Regras e critérios de aceitação:** Privada por padrão, publicação explícita. Aceite: negar acesso privado, endereço público compartilhável, visitante somente leitura, revogação efetiva, fotos protegidas e resposta pública sem dados privados.

### M07 — Desejos

| ID | Requisito | Prioridade | Estado |
|---|---|---|---|
| RF-059 | Criar lista de desejos | P2 | Pendente |
| RF-110 | Cadastrar desejo | P2 | Proposto |
| RF-111 | Editar desejo | P2 | Proposto |
| RF-112 | Remover desejo | P2 | Proposto |
| RF-113 | Prioridade de aquisição | P3 | Proposto |
| RF-114 | Converter desejo em aquisição | P2 | Proposto |
| RF-115 | Consultar desejos | P2 | Proposto |

**Regras e critérios de aceitação:** Aceite: desejos não contam como adquiridos, CRUD, conversão reaproveita dados sem duplicação acidental, propriedade e privacidade.

### M08 — Estatísticas

| ID | Requisito | Prioridade | Estado |
|---|---|---|---|
| RF-062 | Estatísticas gerais | P2 | Pendente |
| RF-063 | Contar por equipe | P2 | Proposto |
| RF-064 | Contar por país | P2 | Proposto |
| RF-065 | Contar por temporada | P2 | Proposto |
| RF-066 | Evolução histórica | P2 | Proposto |
| RF-067 | Valores de aquisição | P2 | Proposto |
| RF-116 | Contar por modalidade | P2 | Proposto |
| RF-117 | Contar por fabricante | P2 | Proposto |
| RF-118 | Contar por conservação | P2 | Proposto |
| RF-119 | Contar coleções | P2 | Proposto |
| RF-120 | Total do acervo | P1 | Proposto |

**Regras e critérios de aceitação:** Aceite: dados persistidos, contar cada camiseta uma vez, tolerar atributos ausentes, não somar moedas diferentes diretamente, preservar privacidade e refletir alterações.

### M09 — Portabilidade

| ID | Requisito | Prioridade | Estado |
|---|---|---|---|
| RF-060 | Exportar acervo | P2 | Pendente |
| RF-061 | Importar coleção | P2 | Pendente |
| RF-121 | Exportar CSV | P2 | Proposto |
| RF-122 | Exportar fotos e dados | P2 | Proposto |
| RF-123 | Validar importação | P0 | Proposto |
| RF-124 | Relatório de importação | P1 | Proposto |
| RF-125 | Identificar duplicidades | P1 | Proposto |
| RF-126 | Modelo de importação | P2 | Proposto |

**Regras e critérios de aceitação:** Aceite: exportar apenas dados autorizados, rejeitar ou identificar inválidos, não sobrescrever silenciosamente, relatar aceitos/rejeitados/duplicados e respeitar limites. Exportação não substitui backup.

### M10 — Social

| ID | Requisito | Prioridade | Estado |
|---|---|---|---|
| RF-058 | Comparar coleções | P3 | Pendente |
| RF-068 | Interação entre colecionadores | P3 | Pendente |
| RF-070 | Seguir | P3 | Proposto |
| RF-071 | Curtir | P3 | Proposto |
| RF-072 | Comentar | P3 | Proposto |
| RF-127 | Notificações | P3 | Proposto |
| RF-128 | Denunciar | P0 | Proposto |
| RF-129 | Bloquear interações | P1 | Proposto |
| RF-130 | Moderar | P0 | Proposto |

**Regras e critérios de aceitação:** Opcional E3. Aceite: interação autorizada, privacidade, remover comentário próprio, denúncia e moderação antes de comentários públicos, notificações respeitam autorização.

### M11 — Administração

| ID | Requisito | Prioridade | Estado |
|---|---|---|---|
| RF-073 | Gerenciar usuários | P0 | Pendente |
| RF-074 | Gerenciar permissões | P0 | Pendente |
| RF-075 | Consultar registros operacionais | P1 | Pendente |
| RF-076 | Acompanhar problemas | P1 | Pendente |
| RF-131 | Pesquisar contas | P1 | Proposto |
| RF-132 | Desativar conta | P0 | Proposto |
| RF-133 | Reativar conta | P1 | Proposto |
| RF-134 | Auditar ações administrativas | P0 | Proposto |
| RF-135 | Indicadores da plataforma | P2 | Proposto |
| RF-136 | Ocorrências de conteúdo público | P0 | Proposto |

**Regras e critérios de aceitação:** Aceite: negar acesso administrativo a usuário comum, desativação efetiva, auditoria, não expor senhas/segredos, acesso pessoal mínimo e confirmação de ações destrutivas.

### M12 — Saúde e suporte

| ID | Requisito | Prioridade | Estado |
|---|---|---|---|
| RF-077 | Consultar API e banco | P0 | Concluído* |
| RF-078 | Verificação manual | P1 | Concluído* |
| RF-079 | Diferenciar erros | P0 | Concluído* |
| RF-137 | Cancelar verificação | P1 | Concluído* |
| RF-138 | Registrar ocorrências | P1 | Pendente |
| RF-139 | Indicadores de disponibilidade | P1 | Proposto |
| RF-140 | Versão implantada | P1 | Proposto |
| RF-141 | Mensagem de manutenção | P1 | Proposto |
| RF-142 | Canal de problemas | P2 | Proposto |

**Regras e critérios de aceitação:** Aceite: health verifica banco, falha controlada, distinguir timeout/HTTP/payload inválido, não expor segredos, mocks não representam saúde real, mensagem compreensível.

## 7. Regras de negócio
| ID | Regra | Estado |
|---|---|---|
| RN-001 | ID único | Implementada |
| RN-002 | Equipe, temporada, modelo e conservação obrigatórios atualmente | Implementada |
| RN-003 | Data de cadastro automática | Implementada |
| RN-004 | Preservar identidade na edição | Implementada |
| RN-005 | Excluir camiseta remove fotos | Implementada |
| RN-006 | Remover foto não exclui camiseta | Implementada |
| RN-007 | Uma foto atualmente | Implementada |
| RN-008 | JPEG ou PNG | Implementada |
| RN-009 | Limite atual 2 MiB | Implementada |
| RN-010 | Filtros AND | Implementada |
| RN-011 | Limite atual 100 registros | Implementada |
| RN-012 | Conservação conforme enum | Implementada |
| RN-013 | Proprietário por camiseta | Proposta |
| RN-014 | Proprietário por coleção | Proposta |
| RN-015 | Não modificar dados alheios sem autorização | Proposta |
| RN-016 | Exemplares semelhantes permitidos | Proposta |
| RN-017 | Associação múltipla a coleções | Proposta |
| RN-018 | Excluir coleção preserva camisetas | Proposta |
| RN-019 | Camiseta pode ficar sem coleção | Proposta |
| RN-020 | Privada por padrão | Proposta |
| RN-021 | Publicação explícita | Proposta |
| RN-022 | Dados financeiros privados | Proposta |
| RN-023 | Aquisição não futura | Proposta |
| RN-024 | Valor não negativo | Proposta |
| RN-025 | Desejos não contam como adquiridos | Proposta |
| RN-026 | Preservar foto anterior em falha | A verificar |
| RN-027 | Evitar alterações parciais indevidas | A verificar |
| RN-028 | Confirmar exclusões definitivas | Parcial |
| RN-029 | Autorização no backend | Pendente |
| RN-030 | Desativar conta não exclui acervo automaticamente | Proposta |
| RN-031 | Importação não sobrescreve silenciosamente | Proposta |
| RN-032 | Estatísticas sem duplicação | Proposta |
| RN-033 | Jogador opcional | Proposta |
| RN-034 | Ausência de opcionais não impede cadastro | Proposta |
| RN-035 | Política de retenção e exclusão de conta | Proposta |

## 8. Requisitos não funcionais

| ID | Requisito | Prioridade | Estado |
|---|---|---|---|
| RNF-001 | Persistência PostgreSQL | P0 | Concluído* |
| RNF-002 | Separar frontend/backend | P0 | Concluído* |
| RNF-003 | API HTTP | P0 | Concluído* |
| RNF-004 | Validação backend | P0 | Concluído* |
| RNF-005 | Erros controlados | P0 | Concluído* |
| RNF-006 | Evitar envios duplicados | P0 | Concluído* |
| RNF-007 | HTTPS produção | P0 | Pendente |
| RNF-008 | Controle de acesso | P0 | Pendente |
| RNF-009 | Proteger segredos | P0 | Parcial |
| RNF-010 | Responsividade | P1 | A verificar |
| RNF-011 | Acessibilidade | P1 | A verificar |
| RNF-012 | Backup automatizado | P0 | Pendente |
| RNF-013 | Restauração | P0 | Pendente |
| RNF-014 | Monitoramento | P1 | Parcial |
| RNF-015 | Balanceamento | P2 | Pendente |
| RNF-016 | Replicação | P2 | Pendente |
| RNF-017 | Recuperação de falhas | P0 | Pendente |
| RNF-018 | Escala horizontal | P2 | Pendente |
| RNF-019 | Portabilidade laboratório/nuvem | P1 | Parcial |
| RNF-020 | Custo adicional zero | P0 | Restrição permanente |
| RNF-021 | Testes automatizados | P0 | Parcial |
| RNF-022 | Privacidade conforme legislação | P0 | Proposto |
| RNF-023 | Auditoria | P0 | Pendente |
| RNF-024 | Integridade dos dados | P0 | Parcial |
| RNF-025 | Independência de IA em runtime | P0 | Compatível com código atual |
| RNF-026 | Proteção SQL injection | P0 | A verificar |
| RNF-027 | Proteção XSS | P0 | A verificar |
| RNF-028 | Proteger sessões e requisições | P0 | Pendente |
| RNF-029 | Limitar abuso de autenticação | P0 | Proposto |
| RNF-030 | Limitar abuso de requisições/uploads | P0 | Parcial |
| RNF-031 | Banco não exposto à internet | P0 | A verificar |
| RNF-032 | Erros sem detalhes sensíveis | P0 | Concluído* |
| RNF-033 | Impedir mocks em produção | P0 | A verificar |
| RNF-034 | Verificar dependências | P0 | A verificar |
| RNF-035 | Suportar crescimento do acervo | P1 | Parcial |
| RNF-036 | Filtros no backend | P0 | Concluído* |
| RNF-037 | Evitar carregar acervo integral | P1 | Parcial |
| RNF-038 | Otimizar fotos | P1 | Proposto |
| RNF-039 | Limitar recursos por requisição | P0 | Parcial |
| RNF-040 | Identificar degradação | P1 | Pendente |
| RNF-041 | Responsividade sob carga | P1 | A verificar |
| RNF-042 | Capacidade por ambiente | P1 | Pendente |
| RNF-043 | Persistência após reinício | P0 | A verificar |
| RNF-044 | Recuperar comunicação com banco | P0 | A verificar |
| RNF-045 | Rollback | P0 | Pendente |
| RNF-046 | Evitar perda silenciosa | P0 | A verificar |
| RNF-047 | Monitorar armazenamento | P0 | Pendente |
| RNF-048 | Objetivos de recuperação | P1 | Pendente |
| RNF-049 | Português brasileiro | P1 | Parcial |
| RNF-050 | Mensagens compreensíveis | P0 | Concluído* |
| RNF-051 | Estados de carregamento | P1 | Concluído* |
| RNF-052 | Estados vazios | P1 | A verificar |
| RNF-053 | Navegação por teclado | P1 | A verificar |
| RNF-054 | Não depender só de cores | P1 | A verificar |
| RNF-055 | Preservar formulário em erro recuperável | P1 | A verificar |
| RNF-056 | Evitar ações duplicadas | P0 | Concluído* |
| RNF-057 | Versionar API | P0 | Concluído* |
| RNF-058 | Versionar migrações | P0 | Concluído* |
| RNF-059 | Preservar dados em migração | P0 | A verificar |
| RNF-060 | Implantação reproduzível | P0 | Parcial |
| RNF-061 | Suportar amd64 | P0 | Parcial |
| RNF-062 | Suportar arm64 quando adotado | P1 | Pendente |
| RNF-063 | Documentar operação | P1 | Parcial |
| RNF-064 | Configuração por ambiente | P0 | Parcial |
| RNF-065 | Sem serviços obrigatoriamente pagos | P0 | Restrição permanente |
| RNF-066 | Respeitar cotas gratuitas | P0 | Pendente |
| RNF-067 | Não ativar cobrança desconhecida | P0 | Restrição permanente |

Metas propostas, não medidas: acervos de 100/500/1000 itens; pesquisa p95 até 1 s no laboratório; cadastro/edição p95 até 2 s sem upload; interface até 3 s em condições de referência; medir uploads separadamente, concorrência e CPU/memória/disco. Backup diário, retenção inicial 7 dias conforme capacidade, RPO 24 h, RTO 4 h; restauração testada antes da publicação e após mudanças relevantes. Não publicar com falhas críticas conhecidas. Interface desktop/tablet/celular, sem limite arbitrário de cliques.

## 9. Modelo conceitual
Camiseta e Fotografia existem; usuário, coleção, associação Coleção_Camiseta, item desejado, auditoria, compartilhamento e sessão são propostas/condicionais. Usuário 1:N camisetas e coleções; coleção N:N camisetas por tabela associativa; camiseta 1:1 foto hoje, evolução 1:N. Preservar BIGINT existente e integridade referencial. Não normalizar todos os atributos sem necessidade demonstrada.

## 10. Interfaces
- UI-001: Catálogo principal — existente
- UI-002: Cadastro camiseta — existente
- UI-003: Edição camiseta — existente
- UI-004: Confirmação exclusão — existente
- UI-005: Gerenciamento foto — existente
- UI-006: Detalhes camiseta — pendente
- UI-007: Login — pendente
- UI-008: Cadastro conta — pendente
- UI-009: Recuperação acesso — pendente
- UI-010: Perfil — pendente
- UI-011: Minhas coleções — pendente
- UI-012: Cadastro/edição coleção — pendente
- UI-013: Detalhes coleção — pendente
- UI-014: Coleção pública — pendente
- UI-015: Desejos — pendente
- UI-016: Estatísticas — pendente
- UI-017: Importação/exportação — pendente
- UI-018: Administração — pendente
- UI-019: Estado do sistema — existente
- UI-020: Privacidade e conta — pendente
- UI-021: Comunidade — opcional

Fluxo: visitante consulta coleções públicas; login/cadastro abre área do colecionador com acervo, coleções, estatísticas, perfil, desejos, privacidade e suporte. Interfaces podem ser páginas, modais ou componentes.

## 11. Contratos de integração
Manter [contratos-api.md](contratos-api.md). Existentes: GET /health; GET e POST /v1/camisas; PUT e DELETE /v1/camisas/{id}; GET, PUT e DELETE /v1/camisas/{id}/foto. Frontend usa prefixo /api de mesma origem. Novas capacidades: identidade, perfil, consulta individual, atributos, paginação, múltiplas fotos, coleções, associações, publicação/revogação, estatísticas, desejos, importação/exportação, administração e comunidade condicional. Nomes finais a definir pelo backend. Validar entradas, autorização, códigos HTTP e compatibilidade.

## 12. Casos de uso
- CU-001: Criar conta
- CU-002: Autenticar
- CU-003: Cadastrar camiseta
- CU-004: Encontrar camiseta
- CU-005: Editar camiseta
- CU-006: Excluir camiseta
- CU-007: Adicionar foto
- CU-008: Substituir foto
- CU-009: Criar coleção
- CU-010: Organizar coleção
- CU-011: Compartilhar coleção
- CU-012: Consultar coleção pública
- CU-013: Revogar compartilhamento
- CU-014: Consultar estatísticas
- CU-015: Gerenciar desejos
- CU-016: Exportar acervo
- CU-017: Importar acervo
- CU-018: Recuperar acesso
- CU-019: Excluir conta
- CU-020: Desativar usuário
- CU-021: Diagnosticar indisponibilidade
- CU-022: Recuperar sistema

Exceções: dados inválidos, sessão expirada, falta de permissão, registro inexistente, banco indisponível, timeout sem presumir resultado, envio duplicado, falha de upload preservando dados, importação com relatório e atualização com recuperação/rollback.

## 13. Testes e aceitação
Unitários, integração, contrato, funcionais, ponta a ponta, segurança, regressão, carga, recuperação, usabilidade e implantação.
- TA-001: Cadastro válido persistido
- TA-002: Cadastro inválido rejeitado
- TA-003: Edição atualizada
- TA-004: Cancelar preserva dados
- TA-005: Excluir remove fotos
- TA-006: JPEG válido
- TA-007: PNG válido
- TA-008: Formato inválido rejeitado
- TA-009: Arquivo acima do limite rejeitado
- TA-010: Falha de substituição preserva foto
- TA-011: Filtros combinados corretos
- TA-012: Busca além de 100 itens
- TA-013: Paginação completa
- TA-014: Login válido
- TA-015: Credenciais inválidas negadas
- TA-016: Acesso cruzado negado
- TA-017: Manipular ID não contorna autorização
- TA-018: Criar coleção
- TA-019: Associar a duas coleções sem duplicar
- TA-020: Excluir coleção preserva itens
- TA-021: Coleção privada inacessível
- TA-022: Coleção pública acessível
- TA-023: Revogar publicação
- TA-024: Foto privada protegida
- TA-025: Estatísticas corretas
- TA-026: Importação inválida identificada
- TA-027: Exportação autorizada
- TA-028: Reinício preserva dados
- TA-029: Banco indisponível tratado
- TA-030: Banco restabelecido
- TA-031: Restaurar backup
- TA-032: Atualização sem regressão
- TA-033: Rollback íntegro
- TA-034: Fluxos em celular
- TA-035: Capacidade medida
- TA-036: Excluir conta conforme política
- TA-037: Admin não autorizado negado
- TA-038: Saturação controlada
- TA-039: Mock indisponível em produção
- TA-040: Segredos não expostos

Conclusão definitiva: escopo aprovado, critérios satisfeitos, testes aplicáveis aprovados, sem regressão impeditiva, dependências atendidas, documentação atualizada e evidência vinculada à versão. Reutilizar evidências válidas.

## 14. Infraestrutura e operação
- INF-001: Linux laboratório — evidências existentes
- INF-002: Containerização — parcial
- INF-003: PostgreSQL persistente — implementação existente
- INF-004: Implantação integrada — a verificar
- INF-005: Proxy reverso — a consolidar
- INF-006: HTTPS — pendente
- INF-007: Backup — pendente
- INF-008: Restauração validada — pendente
- INF-009: Monitoramento serviços — parcial
- INF-010: Monitoramento recursos — pendente
- INF-011: Logs — a consolidar
- INF-012: Nuvem — pendente
- INF-013: Múltiplas instâncias — pendente
- INF-014: Balanceamento — pendente
- INF-015: Replicação — pendente
- INF-016: Separar leitura/escrita — pendente
- INF-017: Recuperação automatizada — pendente
- INF-018: Proteção adaptativa — proposta
- INF-019: Testes resiliência — pendente
- INF-020: Atualização/rollback — a consolidar

### Sentinela (E3, proposta sem implementação operacional confirmada)
- SEN-001: Monitorar CPU/memória/swap/disco/disponibilidade
- SEN-002: Identificar capacidade por componente
- SEN-003: Limites adaptáveis
- SEN-004: Reserva para recuperação
- SEN-005: Considerar atualizações
- SEN-006: Preparar recuperação antes da saturação
- SEN-007: Evitar interrupções desnecessárias
- SEN-008: Preservar informações de retomada
- SEN-009: Recuperar controladamente
- SEN-010: Registrar decisões e resultados
- SEN-011: Independência do serviço principal
- SEN-012: Evitar ciclos de reinício

N-1 é referência adaptativa, não teto fixo universal. Avaliar ordem de retomada conforme operações reais, sem complexidade artificial.

## 15. Entregas
- E1: MVP seguro — CRUD, atributos principais, foto básica, pesquisa/filtros/paginação, identidade, isolamento, coleções, administração mínima, HTTPS, backup, recuperação, desktop e celular.
- E2: produto completo proposto — E1 mais atributos aprovados, múltiplas fotos, compartilhamento, estatísticas, desejos, importação/exportação, administração consolidada e testes de segurança/capacidade/recuperação.
- E3: social, notificações, moderação, distribuição, replicação, Sentinela e resiliência. Estimativa independente; não bloqueia E2.

## 16. EAP
| Pacote | Trabalho | Dependência | Complexidade preliminar |
|---|---|---|---|
| PT-01 | Consolidar evidências catálogo | — | Baixa |
| PT-02 | Ampliar atributos | 01 | Média |
| PT-03 | Evoluir fotos | 01 | Média |
| PT-04 | Paginação e filtros | 01,02 | Média |
| PT-05 | Selecionar autenticação | — | Média |
| PT-06 | Identidade e sessões | 05 | Alta |
| PT-07 | Propriedade e isolamento | 06 | Alta |
| PT-08 | Migrar registros | 07 | Média |
| PT-09 | Coleções | 07 | Média |
| PT-10 | Compartilhamento | 09 | Alta |
| PT-11 | Desejos | 07 | Baixa |
| PT-12 | Estatísticas | 02,09 | Média |
| PT-13 | Exportação | 07,09 | Média |
| PT-14 | Importação | 13 | Alta |
| PT-15 | Administração | 06,07 | Alta |
| PT-16 | Interface responsiva | Módulos correspondentes | Média |
| PT-17 | Segurança | 06,07 | Alta |
| PT-18 | Implantação e HTTPS | Arquitetura definida | Média |
| PT-19 | Backup e recuperação | Persistência | Alta |
| PT-20 | Monitoramento e logs | 18 | Média |
| PT-21 | Testes integrados e regressão | Incrementos | Alta |
| PT-22 | Carga e capacidade | Ambiente integrado | Alta |
| PT-23 | Homologar E1 | Escopo E1 | Média |
| PT-24 | Homologar E2 | Escopo E2 | Média |
| PT-25 | Social | 10,15 | Alta |
| PT-26 | Infra distribuída | 18,20 | Alta |
| PT-27 | Replicação e resiliência | 19,26 | Muito alta |
| PT-28 | Sentinela | 20,22,26 | Muito alta |
| PT-29 | Homologar E3 | Escopo E3 | Alta |

## 17. Dependências e caminho crítico
Catálogo existente → identidade → propriedade/migração → coleções → segurança/operação → E1 → ampliação funcional → E2. Atributos, fotos, pesquisa e parte da infraestrutura podem avançar em paralelo quando compatíveis. Caminho crítico preliminar, não calculado por duração.

## 18. Estimativa
Estimar por pacote, não por contagem de requisitos. Considerar análise, arquitetura, backend, frontend, QA, segurança, DevOps/SRE, documentação e validação humana. PERT = (O + 4M + P)/6, em horas; duração depende de capacidade efetiva, precedências e limites das ferramentas. Exemplo ilustrativo O=8, M=16, P=30: 17 h; capacidade 10 h/semana: 1,7 semana. Não é estimativa oficial.

Para cada PT retornar requisitos associados, evidência reaproveitável, trabalho restante, responsável, dependências, O/M/P, esforço consolidado, capacidade semanal, prazo, riscos, custo zero e critério de conclusão. Consolidar E1, E2 incremental e cumulativo, E3 separado; explicitar riscos e premissas. Não confundir esforço com prazo.

## 19. Riscos
- RSK-001: Ausência de autenticação: bloquear publicação
- RSK-002: Registros sem proprietário: migração e isolamento
- RSK-003: Backup não validado: testar restauração
- RSK-004: Crescimento de fotos: limites e monitoramento
- RSK-005: Cotas gratuitas: verificar alternativas
- RSK-006: Escopo descontrolado: separar entregas
- RSK-007: amd64/arm64: testar portabilidade
- RSK-008: Regressões: reaproveitar testes
- RSK-009: Docs desatualizados: reconciliar
- RSK-010: Exposição privada: autorização backend
- RSK-011: Saturação: medir capacidade
- RSK-012: Infra prematura: evolução justificada
- RSK-013: Conteúdo inadequado: moderação
- RSK-014: Estimativas sem capacidade: dimensionar
- RSK-015: Perda em migração: backup e recuperação
- RSK-016: Confundir código com homologação: separar evidências

## 20. Decisões pendentes
- DEC-001: Adotar E2 como produto completo
- DEC-002: Estimar social em E3
- DEC-003: Escolher autenticação segura e gratuita
- DEC-004: Migrar registros existentes para proprietário definido
- DEC-005: Associação múltipla de coleções
- DEC-006: Excluir coleção preserva camisetas
- DEC-007: Privada por padrão
- DEC-008: Definir quantidade de fotos
- DEC-009: Preservar PostgreSQL inicialmente
- DEC-010: Não invalidar registros com novos campos obrigatórios
- DEC-011: Definir retenção/exclusão de conta
- DEC-012: Validar metas de desempenho
- DEC-013: Aprovar metas de recuperação
- DEC-014: Estimar distribuição separadamente
- DEC-015: Sentinela como evolução avançada
- DEC-016: Valores opcionais e privados
- DEC-017: Limites de importação/exportação

## 21. Critérios de entrega completa
E2: requisitos obrigatórios E1/E2 aceitos, acervos independentes, CRUD integral, fotos e coleções, pesquisa/paginação no volume de referência, privacidade, estatísticas corretas, portabilidade, administração e suporte. Completo tecnicamente: segurança, implantação, persistência, recuperação, desempenho e manutenção. Homologado: testes e aceite da versão, riscos residuais conhecidos. E3 e experimentos metodológicos não bloqueiam E2.

## 22. Referências
[README](../README.md), [arquitetura](arquitetura.md), [contratos](contratos-api.md), [infraestrutura](infraestrutura.md), [operação](operacao.md), [testes](testes.md), [backend](../src/backend), [frontend](../src/frontend), [testes versionados](../tests), [histórico de tarefas](../IA/tarefas).
Evidências específicas: src/backend/camisas.py, fotos.py, main.py; src/backend/migrations/001_camisas.sql e 002_camisa_fotos.sql; src/frontend/src/App.tsx e services/camisas.ts, fotos.ts, api.ts; testes de integração de camisetas, filtros, fotos e saúde. Documentação histórica não substitui código ou aceite.

## 23. Encaminhamento AGT-ADS → AGT-001
Reconciliar requisitos concluídos com main e evidências; identificar trabalho residual sem recriar; encaminhar propostas a HUMAN-001; dimensionar PT-01 a PT-29; identificar dependências e especialidades; estimar O/M/P e capacidade efetiva; apresentar E1/E2/E3 separadamente; explicitar riscos e bloqueios; preservar custo R$ 0,00. Solicitação de planejamento, não autorização de implementação ou operação.

## 24. Parecer e limitações
Inventário: 142 RF, 67 RNF, 35 RN, 12 módulos, 29 pacotes e 3 entregas. Não são 142 funcionalidades novas. A transformação principal é identidade, propriedade, segurança, coleções e operação confiável. E2 é recomendação, não escopo ratificado. Análise baseada em leitura anterior de partes do repositório e contratos; não houve auditoria integral, nova execução de testes ou homologação VM. HEAD da análise original não foi fixado. Estados concluídos* precisam reconciliação. Prioridades, metas, regras novas e divisão de entregas são propostas. Publicação deste arquivo não altera código nem governança.
