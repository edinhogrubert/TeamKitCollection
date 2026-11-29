# TKC-AUT-0020-P04 — Fechamento do coletor e preparação da coleta humana

task_id: TKC-0020
proposal_id: P04
revisao: 1 — SHA desta publicação
decisao: PENDENTE
executor: AGT-003 — Codex / DevOps
revisor: AGT-002 — independente
base_commit: fb6084c2a65bfe4225ddf39f73bfb5f65aef952e
entrada: fonte P03 @dea4c9c51578e8c67cb9f49ff4dd03417c0d7f8c (blob 9a46eaf33c05fe7c17347fea614add5c718daf07); TKC-0023 P03 @7395ca6; ordem P03 @0433cf0; VAL @894a157; QA P04 @9b19c8618af64534834a1f4b038df2c824712658
fluxo: separado; correção de fonte e preparação documental; execução humana posterior exige decisão operacional própria.
escopo_exato: scripts/qa/tkc-0018-inventory.sh; IA/tarefas/TKC-0020.md; IA/tarefas/indice.md (somente linha TKC-0020); IA/despachos/logs/TKC-EXE-0020-P04.md; IA/despachos/retornos/TKC-RET-0020-P04.md
escopo_operacional: NENHUM — somente edição de fonte e leitura/diff Git. Não executar bash -n, script, Docker, Python ou sondagem de host/VM.

## Objetivo e decisão

P03 não liberada para execução. Corrigir bloqueadores concretos sem reconstruir coletor ou repetir planejamento. Trabalhar sobre SHA fixado; QA P04 pode revisar P03 concomitantemente. Se parecer novo chegar antes da entrega, incorporar achados dentro do escopo, referenciar SHA; fora do escopo, bloquear só a ação dependente. Não aguardar nova rodada geral para corrigir defeitos já demonstrados. Não presumir que QA aprovou P04.

1. Fechar DEV-11/12 e regressões DEV-04–10: conferir identidade e propriedade de temporário e coletor, timeout e limpeza verificável, ausência antes/depois no daemon local correto; não mascarar falha de cleanup. Não usar caminhos arbitrários ou remover recurso alheio. Reaproveitar controles VAL por referência.
2. Classificação fail-closed: pip check com RC não zero, indisponível, timeout, campos essenciais ausentes, duplicatas, inconsistências de plataforma/Python/ABI/tags, dependência direta ausente ou metadado necessário redigido não permitem COLLECTED/completo. Separar coleta parcial útil de sucesso e bloqueio BE-001; RC explícito, hash SHA-256 real não vazio verificado antes de emissão e sucesso. Não inferir wheel histórico/digest base. Validar estrutura e campos essenciais sem eco de dados sensíveis; tratar tags via fonte disponível sem instalação, registrar lacunas. Corrigir contagem de conflitos de pip check sem reproduzir saída bruta.
3. Sanitização por allowlist/estrutura, inclusive referências diretas, campos anômalos, stderr e segredos; manter dependências PEP 508 válidas quando possível; registrar redigidos sem revelar valores. Confirmar controles daemon local, imagem ID exato, plataforma, volumes, entrypoint/ambiente limpos, rede none, limites, read-only, cap-drop, UID, healthcheck/log e nenhuma alteração de recursos existentes. Não pull, build, install ou acesso ao banco.
4. Completar RET com matriz de viabilidade DEV-02/Q07 por Codex, Antigravity e AI Studio: tecnologia disponível ou DESCONHECIDA, workspace/tmp e HOME, identidade sem privilégio, negação a outros clones/SSH/VM/socket/segredos por alvos sintéticos, credencial Git/publicação pontual, destinos HTTPS permitidos para aquisição, build/teste sem egress, CPU/memória/disco/duração, responsáveis, evidências e recuperação. Não configurar nem testar controles nesta ordem. Isolamento de workspace é gate de execução local, não requisito artificial para leitura Git nem prova da segurança da coleta humana.
5. Entregar procedimento humano proposto com SHA completo da fonte, SHA-256 esperado do conteúdo (se calculável por leitura sem execução; caso contrário indicar lacuna e não liberar), inspeção, bash -n exclusivamente pelo humano, critérios de parada, destino e preservação. Sem curl|bash, sem instrução de execução vigente; revisão independente do SHA final e decisão humana operacional própria necessárias.

## Aceite e evidências

Diff mínimo rastreável a achados, referência das linhas/funções, EXE-P04 de NÃO_EXECUTADO, RET-P04 com lacunas explícitas, histórico P03 intacto. Registrar origem do hash e diferença de blob Git/hash de conteúdo/hash do inventário. Caso não seja possível sanar requisito, retornar BLOQUEADA apenas quanto ao gate correspondente. Não afirmar teste, inventário, isolamento, custo efetivo ou ambiente homologado. Não reabrir TKC-0018. Revisor AGT-002 revisa delta e pendências, não repetir auditoria integral. Custo absoluto R$ 0,00; dúvida parar; VM exclusivamente HUMAN-001, Docker vedado aos agentes.

Despacho: TKC-AUT-0020-P04 @SHA #TRUE, dirigido a AGT-003, somente após confirmação humana. Resolver SHA completo; verificar HEAD, normas, capacidade, escopo e conflitos; novo claim próprio coerente na tarefa e índice, confirmar ambos antes de modificar; registrar EXE/RET separados nos caminhos acima, preservar registros anteriores, verificar diff e reconciliar índice sem sobrescrever outras linhas. Não executar nenhuma operação local/VM, instalação, teste, credencial, configuração, CI ou infraestrutura por esta ordem. Retorno ENTREGUE/BLOQUEADA @SHA com próxima ação.
