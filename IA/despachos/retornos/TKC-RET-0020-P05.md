# TKC-RET-0020-P05 — Correção do coletor e proposta FE

status: ENTREGUE — edição documental publicada; execução NÃO AUTORIZADA/NÃO EXECUTADA
task_id: TKC-0020
ordem: TKC-AUT-0020-P05 @33ba149693acb962b7bc5d1522908cb583e9d3f0
base: 0fb2acd9a2128ffdeddd74ea8aa1282569fc1865
fonte: scripts/qa/tkc-0018-inventory.sh
fonte_blob: b46244ef3b2779f1dfd87b30beed4c2ac05fb55c
fonte_sha256: e54332820af104a3349db3cfb28906d5b67919c90f2f087ee091caae3bd99742

## Frente A — coletor TKC-0018

Aplicadas as correções A1–A5 da ordem, preservando o objetivo do coletor e sem execução:

- identidade por tentativa com timestamp/PID, nome exclusivo, labels e ID devolvido por `docker create`; consulta exata de ausência antes da criação;
- daemon fixado em `unix:///var/run/docker.sock`, ambiente Docker limpo e todas as consultas/ações limitadas por timeout;
- `docker create`/`start -ai` separados para que o cleanup controle o recurso por ID; traps de recurso só entram após posse confirmada; recurso não confirmado nunca é removido;
- `pip check` registra apenas status/RC, sem publicar stdout/stderr ou contagem enganosa de linhas;
- campos de inventário são estruturados e validados: nomes normalizados, versões, extras, requisitos PEP 508, ABI/libc, tags completas, `INSTALLER`, lacunas e cinco dependências diretas esperadas (`fastapi`, `uvicorn`, `psycopg[binary]`, `httpx`, `pytest`);
- referências diretas, URLs, caminhos e valores sensíveis não são emitidos; redacção/truncamento gera lacuna;
- validação host-side reescreve o JSON canônico com imagem, ID, plataforma, origem e timestamp, verifica schema/invariantes e só então calcula/verifica SHA-256;
- qualquer lacuna, inventário vazio, duplicidade, tag/ABI incompleta, dependência direta ausente ou `pip check` não-zero mantém `PARCIAL`/`BLOQUEADA`.

## Frente B — proposta concreta de ambiente FE independente

Proposta para futura decisão de HUMAN-001, sem instalar, configurar ou executar nesta rodada:

| Item | Proposta verificável | Situação nesta rodada |
|---|---|---|
| Plataforma | Linux/amd64, libc/glibc identificada e workspace dedicado do job | alvo proposto; ABI efetiva DESCONHECIDA |
| Runtime | Node.js `22.23.5` e npm `10.9.9`, com versão registrada antes do uso | proposta; disponibilidade não verificada |
| Isolamento | ambiente normal do executor, workspace/tmp/HOME próprios, sem mount do outro clone, VM, SSH, segredos, socket Docker ou banco | fronteiras efetivas DESCONHECIDAS; não executar até HUMAN-001 confirmar |
| Rede | deny-by-default; aquisição futura somente HTTPS allowlisted para `registry.npmjs.org`/`nodejs.org`; build/teste sem egress | não habilitado |
| Dependências | lockfile existente como autoridade; `npm ci --ignore-scripts` em fase de instalação; scripts nativos somente em fase separada e autorizada | nenhuma aquisição ou alteração de package/lock |
| Quotas provisórias | 2 CPU, 2 GiB RAM, 5 GiB disco/tmp e 10 min por job; identificador único e encerramento por timeout | valores sujeitos a confirmação humana |
| Recuperação | preservar log sanitizado e status; remover somente workspace/tmp do job; não apagar artefato alheio; parar por custo, egress ou fronteira incerta | não aplicado |
| Testes futuros | positivo: build/teste sintético sem egress; negativos: socket/SSH/segredo/outro clone/timeout e pacote nativo não autorizado | não executados |

Node/npm, pins, dependências nativas, libc e comportamento de scripts permanecem propostas técnicas; AGT-002 deve revisar metadados e HUMAN-001 deve autorizar qualquer aquisição/execução. A Frente B não condiciona a revisão da Frente A.

## Gate e próximo passo

P05 está entregue documentalmente e bloqueada para operação. AGT-002 deve revisar o delta pelo blob/SHA acima; HUMAN-001 permanece o único executor da VM. Custo permitido: R$ 0,00; custo efetivo, duração e isolamento não medidos.
