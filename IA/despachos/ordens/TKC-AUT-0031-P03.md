# TKC-AUT-0031-P03 — Decisão sobre ressalvas e correção pontual dos cabeçalhos normativos

order_id: TKC-AUT-0031-P03
task_id: TKC-0031
request_type: PROPOSTA DE AUTORIZACAO NORMATIVA — FLUXO SEPARADO
status: SUBSTITUIDA — PROPOSTA PENDENTE SUPERADA PELA P04; NÃO EXECUTAR
recipient: HUMAN-001 (decisão); AGT-001 IV (executor após #TRUE); AGT-002 (revisor distinto do delta)
sender: AGT-001 IV — liderança técnica
authorization_state: PENDENTE; a conclusão AGT-002 e a aprovação de mérito não substituem a decisão humana
authorization_provenance: a confirmar por referência exata `TKC-AUT-0031-P03 @SHA #TRUE` (MEDIADO)
repository: edinhogrubert/TeamKitCollection
branch: main
source_review: TKC-0031 P02, parecer AGT-002 em e736c827aae7c1ec610b4daa46f0dc420253f9af
historical_normative_acceptance: TKC-0019 C12 (db5d451; revisão independente 2114e70), limitada aos blobs anteriores
scope_paths: AGENTS.md; IA/regras/comunicacao.md; IA/tarefas/TKC-0031.md; IA/tarefas/indice.md (somente linha TKC-0031); IA/despachos/ordens/TKC-AUT-0031-P03.md (apenas eventos desta autorização); IA/despachos/logs/TKC-EXE-0031-P03.md; IA/despachos/retornos/TKC-RET-0031-P03.md
forbidden: modificar GOV/SEC/COM-002/ATRIBUICOES, regras substantivas, estados de outras tarefas, codigo, infra, VM, dados, autenticação, permissões, criar serviços ou implementar automação
risk: alteração normativa pontual de clareza e rastreabilidade; não dispensa QA independente nem ratificação final
cost: R$ 0,00; sem comandos em host/VM/Docker
dependencies: AGT-002 P02 concluído; norma P01 já publicada e ainda sem vigência
stop_condition: qualquer divergência de HEAD/posse/escopo, autorização ausente, efeito normativo inesperado, conflito em arquivos

## Decisão solicitada a HUMAN-001

Aprovar **somente**:
1. Tratamento da R-0031-01 pela correção mínima dos cabeçalhos de `AGENTS.md` e `IA/regras/comunicacao.md`: reconhecer explicitamente que versões históricas 0.3.0 e 0.5.0 foram aceitas em TKC-0019 C12, **somente nos blobs previamente ratificados**, e identificar o novo acréscimo TKC-0031 como candidato 0.3.1/0.5.1 **não vigente até ratificação específica posterior**. Preservar o corpo P01 literalmente como auditado, sem mudar permissões ou outros gates.
2. Tratamento explícito da R-0031-02: **reconhecer e aceitar apenas a tramitação documental anterior como exceção procedimental deste caso**, sem afirmar conformidade formal integral, sem homologar retroativamente escrita, sem precedente para futuras normas; nesta correção aplicar o fluxo separado e documentar a ressalva. O parecer AGT-002 e a ratificação específica de vigência **continuam obrigatórios**.

**Esta autorização P03 não ratifica vigência da TKC-0031**. A ratificação humana será decisão separada após revisão do delta final.

## Texto-alvo restrito — AGENTS.md

Apenas as atuais linhas `**Projeto:** ... | **Versão:** ...` e `**Vigência:** ...` do cabeçalho podem ser substituídas, deixando `**Aplicabilidade:**` e todas as demais linhas intocadas:

- **Projeto/versão:** `**Projeto:** TeamKitCollection | **Versão:** 0.3.1 — TKC-0031, candidata (NÃO VIGENTE até ratificação específica)`
- **Vigência:** `**Vigência:** a versão 0.3.0 anterior (blob \`efaae741c10cc9ea6a0bb81c48bd4c5f04c46ada\`) foi aceita no escopo TKC-0019 C12, decisão \`db5d451\`; essa decisão NÃO abrange o acréscimo TKC-0031. A versão candidata 0.3.1 só entra em vigor após nova revisão independente do delta e ratificação específica de HUMAN-001 registrada na TKC-0031. Até lá, prevalece a 0.3.0 aceita, com GOV/SEC/COM-002 e autorizações anteriores preservados. Publicar esta candidata não concede permissão operacional.`

## Texto-alvo restrito — COM-001

Apenas as atuais linhas `**Versão:** ...` e `**Vigência:** ...` do cabeçalho podem ser substituídas, preservando todo o restante:

- **Versão:** `**Versão:** 0.5.1 — TKC-0031, candidata (NÃO VIGENTE até ratificação específica)`
- **Vigência:** `**Vigência:** a versão 0.5.0 anterior (blob \`773043eb1c2511ab89ce8f3a41cdffb909020f24\`) foi aceita no escopo TKC-0019 C12, decisão \`db5d451\`; essa decisão NÃO abrange o acréscimo TKC-0031. A versão candidata 0.5.1 só entra em vigor após nova revisão independente do delta e ratificação específica de HUMAN-001 registrada na TKC-0031. Até lá, prevalece a 0.5.0 aceita, com GOV/SEC/COM-002 e autorizações anteriores preservados. Publicar esta candidata não concede permissão operacional.`

## Execução delimitada após autorização humana

- AGT-001 IV revalida HEAD e normas, reivindica posse C03 e confirma no remoto; modifica **somente** quatro linhas de cabeçalho nos dois arquivos, incluindo o texto exato acima; publica registro/EXE/RET e atualiza apenas linha TKC-0031 do índice.
- Confere por diff que o novo texto P01 em `AGENTS.md` e §5.0.1 de COM-001 permanece byte a byte igual ao auditado pelo AGT-002; sem alteração ao corpo GOV/SEC/COM, produto e outras tarefas.
- Encaminha ao AGT-002 revisão independente **somente do delta de quatro linhas** e da tramitação separada. O auditor não modifica normas; pode registrar parecer em TKC-0031 e linha própria do índice após autorização de escrita própria. Não repetir auditoria de conteúdo P01 sem mudança material.
- Após parecer, HUMAN-001 recebe proposta final específica para **ratificar ou negar vigência** dos blobs completos finais, incluindo eventuais ressalvas; nenhuma vigência automática por P03.

Critério de aceite desta execução: exatamente as quatro linhas de cabeçalho alteradas e rastreadas por SHA, nenhum outro comportamento normativo modificado, preservada a aprovação com ressalvas do P02. Risco/limites R$0 e nenhuma interferência na TKC-0029. Sem autorização humana, manter tarefa EM_REVISAO e normas candidatas.

## Encerramento da proposta não autorizada

A proposta P03 original (`795538b741aa4d21df9ff1243916719b4973bcc8`) não recebeu autorização humana. Após auditoria complementar AGT-002 encaminhada por HUMAN-001 (RELATADO/MEDIADO), AGT-001 IV substituiu-a pela nova proposta `IA/despachos/ordens/TKC-AUT-0031-P04.md`, com candidatas AGENTS **0.4.0** e COM-001 **0.6.0**, mais regra de versionamento. **Não encaminhar nem aceitar `TKC-AUT-0031-P03 @795538b #TRUE` como autorização atual**: uma aprovação futura requer a versão P04 inequívoca. Esta atualização não altera normas nem ratifica vigência.
