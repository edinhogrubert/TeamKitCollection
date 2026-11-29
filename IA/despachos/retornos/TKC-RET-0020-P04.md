# TKC-RET-0020-P04 — Fechamento do coletor e preparação da coleta humana

status: ENTREGUE — fonte corrigida; execução NÃO AUTORIZADA/NÃO EXECUTADA
task_id: TKC-0020
ordem: TKC-AUT-0020-P04 @29f50fba6dd00831ec7d840802646dac90ed67ab
base: 4a129b59ba4555f203a06093b0dc2f254456f672
fonte: scripts/qa/tkc-0018-inventory.sh
fonte_blob: 71b35d79d18b5f719a0c8cb7dd2fec0dfd8229b5
fonte_sha256: c9c5c3d95c0381ae74268afb500f8868ee7058d8eebf9820cf7cdff43c16a759

## Correções P04

- temporário criado com `umask 077`/`mktemp`, sem `OUT_DIR` externo, `chmod` ou limpeza de caminho fornecido;
- container próprio identificado por nome/label, ausência verificada antes, `--rm`, timeout global, `--stop-timeout`, limites, log desativado e limpeza posterior verificada sem remover recurso alheio;
- daemon fixado no socket Unix local com ambiente/configuração Docker limpos; imagem, ID, plataforma e volumes declarados conferidos;
- ambiente do coletor limpo com entrypoint `env -i`; sem mount, volume, porta ou rede;
- coleta estruturada de OS, arquitetura, Python, SOABI, libc, tags de wheel, pip, distribuições, requisitos, extras, instalador e `pip check`, sem eco de saída bruta;
- status fail-closed: `COMPLETA` somente sem lacunas; `PARCIAL` mantém `gate_be001=BLOQUEADA`; RC e hash SHA-256 não vazio são verificados antes da emissão;
- matriz de isolamento e procedimento humano abaixo complementam a fonte.

## Matriz de viabilidade de isolamento

| Ambiente | Estado atual | Evidência futura sanitizada | Gate/parada | Responsável |
|---|---|---|---|---|
| Codex | tecnologia e confinamento efetivo DESCONHECIDOS; leitura Git disponível | identidade normal, workspace/tmp/HOME próprios, sem socket/SSH/segredo, limites CPU/RAM/disco/tempo | bloquear execução local ampliada se qualquer fronteira ou egress for incerto | AGT-003 propõe; HUMAN-001 decide |
| Antigravity | tecnologia/configuração efetiva DESCONHECIDAS | mesma matriz, apenas alvos sintéticos e publicação Git pontual | não extrapolar evidência do Codex; parar por acesso cruzado | AGT-004/HUMAN-001 |
| AI Studio | sandbox nativo relatado, não confinado por esta sessão | fonte/preview separados, sem segredos ou serviço Gemini em produção | não usar como prova de isolamento ou portabilidade | AGT-005 |
| VM | execução exclusiva HUMAN-001; não sondada | comando/commit/blob/SHA-256, identidade, saída sanitizada, recurso antes/depois | sem ordem operacional própria, não executar; parar por custo, rede ou segredo | HUMAN-001 |

Build/teste futuro deve usar rede deny-by-default, aquisição HTTPS somente allowlisted, credenciais pontuais, sem Docker para agentes, sem sudo automático e sem acesso ao outro clone, VM, banco ou socket. Valores concretos de quotas dependem do ambiente humano e permanecem DESCONHECIDOS.

## Procedimento humano proposto

1. Revisar `scripts/qa/tkc-0018-inventory.sh` pelo commit publicado, conferir blob Git `71b35d79d18b5f719a0c8cb7dd2fec0dfd8229b5` e SHA-256 `c9c5c3d95c0381ae74268afb500f8868ee7058d8eebf9820cf7cdff43c16a759`.
2. AGT-002 revisar o delta e os gates; HUMAN-001 inspecionar o arquivo baixado por HTTPS fixado no SHA completo, sem `curl | bash`.
3. Somente sob ordem operacional própria, HUMAN-001 pode executar `bash -n` e decidir a coleta; esta P04 não contém comando vigente de execução.
4. Antes da coleta, confirmar imagem/ID exato, daemon Unix local, custo zero, usuário, volumes/contêineres existentes e saída esperada. Divergência implica parada.
5. Preservar EXE/RET, saída sanitizada e hash do inventário; distinguir blob Git, SHA-256 da fonte e SHA-256 do inventário. `PARCIAL` bloqueia BE-001; ausência de inventário não é sucesso.
