# TKC-AUT-0031-P04 — Correção de versões candidatas e regra mínima de versionamento normativo

order_id: TKC-AUT-0031-P04
task_id: TKC-0031
request_type: PROPOSTA DE AUTORIZACAO NORMATIVA — FLUXO SEPARADO
status: EM_REVISAO — C03 entregue, P04 consumida; aguardam QA independente e ratificação de vigência
recipient: HUMAN-001 (decisão); AGT-001 IV (redação após autorização); AGT-002 (revisão independente)
sender: AGT-001 IV — liderança técnica
authorization_state: TRUE P04 CONSUMIDA (MEDIADO) — execução candidata entregue; vigência pendente
repository: edinhogrubert/TeamKitCollection
branch: main
base_da_proposta: 8db59515d5df5520a2cf1f43d4b32a6c7e542eca
source_reviews: TKC-0031 P02 AGT-002 @e736c827aae7c1ec610b4daa46f0dc420253f9af (Git); relatório complementar de inventário normativo AGT-002 encaminhado em conversa por HUMAN-001 em 2026-11-30, RELATADO/MEDIADO, auditoria apenas de leitura, NÃO publicado como parecer Git
supersedes: TKC-AUT-0031-P03 @795538b741aa4d21df9ff1243916719b4973bcc8, proposta PENDENTE sem autorização, com versões 0.3.1/0.5.1. Não usar P03 para autorizar execução.
historical_acceptance: TKC-0019 C12 @db5d451, revisão @2114e70, aplicável somente aos blobs AGENTS efaae741c10cc9ea6a0bb81c48bd4c5f04c46ada e COM-001 773043eb1c2511ab89ce8f3a41cdffb909020f24
executor: AGT-001 IV; revisor: AGT-002 distinto
scope_write_after_TRUE: AGENTS.md; IA/regras/comunicacao.md; IA/tarefas/TKC-0031.md; IA/tarefas/indice.md (somente linha TKC-0031); IA/despachos/ordens/TKC-AUT-0031-P04.md (eventos); IA/despachos/logs/TKC-EXE-0031-P04.md; IA/despachos/retornos/TKC-RET-0031-P04.md
forbidden: mudanças em GOV/SEC/COM-002/CTX/PROJETO/ATRIBUICOES, regras de segurança, dados, produto, permissões, VM, host, rootless, Docker, CI, qualquer tarefa de produto, outras linhas do índice
cost_limit: R$ 0,00; sem execução operacional
stop_condition: falta de autorização, conflito de claim/HEAD, divergência normativa material ou necessidade de alterar outros caminhos

## Contexto e decisão solicitada

O AGT-002 aprovou COM RESSALVAS o mérito das obrigações de encerramento do AGT-001 na TKC-0031 P02. Em relatório complementar RELATADO/MEDIADO por HUMAN-001, identificou que conteúdos novos estão ainda rotulados AGENTS 0.3.0 e COM-001 0.5.0, versões previamente aceitas no escopo TKC-0019 C12; recomendou candidatas **0.4.0** e **0.6.0**, em vez das candidatas 0.3.1/0.5.1 propostas anteriormente por AGT-001 IV, e sinalizou referências históricas em GOV/SEC/CTX/COM-002. Consulta Git direta da liderança verificou cabeçalhos antigos e blobs aceitos; histórico completo das outras normas permanece para reconciliação seletiva, sem reclassificá-las agora.

HUMAN-001 decide se autoriza exatamente:
1. **AGENTS.md**: alterar unicamente as duas linhas operacionais do cabeçalho `**Projeto:** ... **Versão:**` e `**Vigência:**` para reconhecer vigente anterior 0.3.0 por TKC-0019 C12 e marcar **0.4.0 CANDIDATA TKC-0031 (NÃO VIGENTE)**.
2. **COM-001**: alterar unicamente as duas linhas operacionais do cabeçalho `**Versão:**` e `**Vigência:**` para reconhecer vigente anterior 0.5.0 por TKC-0019 C12 e marcar **0.6.0 CANDIDATA TKC-0031 (NÃO VIGENTE)**; acrescentar a seção curta **7.4 — Versionamento e vigência das normas** proposta abaixo, sem modificar o restante do corpo, inclusive a regra de encerramento P01 já auditada.
3. **Ressalva R-0031-02**: aceitar como **exceção documental expressa e não precedente** o rito integrado anterior da TKC-0031 P01/P02, sem simular cumprimento formal do fluxo separado nem homologar retroativamente ações. Nesta P04 usar proposta AUT separada, claim e entrega/retorno; revisão independente e ratificação humana final continuam exigidas.
4. **Referências históricas fora destes dois arquivos**: apenas manter registro de pendência para correção gradual, caso a caso e sob autorização própria, evitando renumeração automática, mudança de segurança ou atraso da TKC-0029.

**Esta aprovação P04, se concedida, autoriza somente a preparação da candidata corrigida, não sua vigência.** A decisão de vigência dos novos blobs será posterior à revisão AGT-002. Nenhuma regra atual é substituída pelo simples `#TRUE` desta ordem.

## Texto-alvo exato — AGENTS.md

Substituir a linha de versão por:

`**Projeto:** TeamKitCollection | **Versão:** 0.4.0 — TKC-0031, CANDIDATA (NÃO VIGENTE até aceite específico)`

Substituir a linha de vigência por:

`**Vigência:** a revisão 0.3.0 anterior (blob efaae741c10cc9ea6a0bb81c48bd4c5f04c46ada, commit ece0a22) foi aceita em TKC-0019 C12 (db5d451); esse aceite não abrange as alterações da TKC-0031. A presente 0.4.0 é CANDIDATA e só entrará em vigor após revisão independente dos blobs finais e ratificação específica de HUMAN-001 registrada em TKC-0031. Até lá, prevalece o conteúdo 0.3.0 aceito; GOV/SEC/COM-002 e autorizações anteriores preservados. Publicação da candidata não autoriza operação.`

Preservar o restante; referências a antigas candidatas no histórico são fatos de sua época e não constituem declaração de vigência atual.

## Texto-alvo exato — IA/regras/comunicacao.md (COM-001)

Substituir a linha de versão por:

`**Versão:** 0.6.0 — TKC-0031, CANDIDATA (NÃO VIGENTE até aceite específico)  `

Substituir a linha de vigência por:

`**Vigência:** a revisão 0.5.0 anterior (blob 773043eb1c2511ab89ce8f3a41cdffb909020f24, commit 8b09080) foi aceita em TKC-0019 C12 (db5d451); esse aceite não abrange as alterações da TKC-0031. A presente 0.6.0 é CANDIDATA e só entrará em vigor após revisão independente dos blobs finais e ratificação específica de HUMAN-001 registrada em TKC-0031. Até lá, prevalece o conteúdo 0.5.0 aceito; GOV/SEC/COM-002 e autorizações anteriores preservados. Publicação da candidata não autoriza operação.`

Inserir somente a seção a seguir, imediatamente antes de `## 8. Autoria, registro e publicação`:

### 7.4 Versionamento e vigência das normas

- Cada alteração material de conteúdo normativo gera **identificação de versão própria, não reutilizada** dentro daquele documento, desde sua publicação como candidata. A escolha de incremento deve considerar a natureza e o alcance da mudança; não há exigência de números iguais entre normas diferentes.
- O cabeçalho de cada nova candidata deve distinguir versão candidata, versão vigente anterior e decisão/commit ou blob que sustenta essa vigência; a tarefa ou ordem aponta a revisão Git exata e os pareceres/aceites. **Publicação não significa vigência**, e um aceite antigo não se estende automaticamente a novo blob.
- Para nova vigência são exigidas revisão independente e decisão humana específica, sob o rito aplicável. Documentos históricos com versão repetida ou cabeçalho obsoleto são reconciliados seletivamente, com trilha Git, sem reescrever aceites anteriores nem criar índice paralelo, formulário, rotina de auditoria periódica ou bloquear o desenvolvimento apenas para regularizar referências.

## Execução e revisão

- Depois do encaminhamento exato de `TKC-AUT-0031-P04 @SHA #TRUE`, AGT-001 IV revalida HEAD, checa posse e autoridade, registra/confirmar reivindicação C03, edita apenas as quatro linhas indicadas e insere a seção 7.4. Sem outras mudanças. Publica diff, EXE/RET, evidência de correspondência, tarefa e linha própria do índice; encerra posse.
- AGT-002 revisa em sessão distinta **somente o novo delta** (quatro linhas e §7.4), as ressalvas R-0031-01/02, a identificação da versão candidata e se o texto P01 aprovado permaneceu intacto. Não repetir auditoria de todo o conteúdo; não declarar vigência. Publicação documental do parecer exige autorização do revisor no seu próprio escopo.
- HUMAN-001 decide depois, em ato **separado e inequívoco**, ratificação dos blobs finais 0.4.0 e 0.6.0, ou retorno para correção. Qualquer alteração material de texto após QA exige nova revisão do delta.
- Acompanhar GOV/SEC/COM-002/CTX e proposta histórica de autoria como pendências de reconciliação em futuras intervenções apropriadas; não alterar estes arquivos por esta autorização.
- Desenvolvimento TKC-0029, dados, foto, volumes e ambientes não são tocados.

Critérios de aceitação da candidata: apenas 4 linhas de cabeçalho alteradas, uma nova seção 7.4, P01 byte a byte preservada, duas versões inequívocas e não vigentes até ratificação, fluxo separado/parecer independente, nenhum efeito em produto/infra, custo R$0.

## C03 — Recebimento de autorização e início controlado

- HUMAN-001 encaminhou ao AGT-001 IV `TKC-AUT-0031-P04 @e88a12d #TRUE` (MEDIADO), referência resolvida: `e88a12d65961c5848e1a0a76b4071b71ca3774fa`. Autoriza **exclusivamente** redação candidata desta P04 nos caminhos previstos; não concede vigência, não altera segurança, operação, outros documentos ou dados.
- AGT-001 IV iniciou reivindicação cooperativa `TKC-0031-C03` para quatro linhas de cabeçalho e nova seção 7.4; base de conferência: `b9e7853b1e09ee638c87fdbf529f592ea94e0ce0`; HEAD antes da reivindicação `b9e7853b1e09ee638c87fdbf529f592ea94e0ce0`. Confirmar esta ordem, tarefa e índice remotamente antes de alterar normas. Uso de fluxo separado P04; R-0031-02 histórico permanece ressalva aceita como exceção documental neste caso, sem precedente ou homologação retroativa.

## C03 — Entrega documental e handoff

- AGT-001 IV confirmou claim cooperativo na ordem `825b8c947999ab88c5a6b2ec52dd0f4c4b07c394`, tarefa `e40a6f095b376e8ad58c0103e5c33a45b140138b` e índice `1ed7ac9da38a8379134c2702693d67b8ac765419` antes de alterar as normas.
- Entregas: `AGENTS.md` 0.4.0 **CANDIDATA** @`2a6ff36d3cf4ac4d9328bf454a1dc9611c3479ef` (blob `7b4f472db544b16e547ab7423537189274a3fb04`); `COM-001` 0.6.0 **CANDIDATA** @`e6bbd8aff9d2db161530b867b08a6b4c6fb126ae` (blob `5d121aefa53d2744781435de23f16763fcaedc28`). Diff de normas: somente quatro linhas de cabeçalho e nova seção 7.4 conforme P04; P01 de encerramento preservada.
- EXE: `IA/despachos/logs/TKC-EXE-0031-P04.md` @`940f07fefd38640d237b1cf35ab78b98ac4de1f0`. RET: `IA/despachos/retornos/TKC-RET-0031-P04.md` @`3bc6b5e3784466fd88d59168ea70828006c957b2`.
- **Posse C03 encerrada; execução autorizada consumida.** O uso anterior de rito integrado P01/P02 ficou registrado como exceção documental única, sem precedente; esta P04 seguiu o fluxo separado. AGT-002 deve revisar somente o delta em decisão documental própria; HUMAN-001 deve ratificar vigência posteriormente. Não houve ratificação de vigência nesta P04.
