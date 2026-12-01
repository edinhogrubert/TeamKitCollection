# Atribuições vigentes — TeamKitCollection

**Regra vigente para instalações e operações:** aplicar a diretriz de HUMAN-001 em [AGENTS.md](../../AGENTS.md). Docker, instalações, aquisição e testes funcionais não são proibidos por categoria: dependem de solicitação pelo canal oficial ao AGT-001 e aprovação de HUMAN-001, seguida de liberação delimitada pelo coordenador. Autorizações podem abranger o ciclo inteiro; sem autorização aplicável, solicitar complemento. Registros históricos não são alterados, nem há ampliação automática de escopo.

**Formalização documental:** TKC-0019 C09, decisão HUMAN-001 MEDIADO, após P01–P04 (auditoria @fb0a315). [Registro da decisão e evidências](../tarefas/TKC-0019.md). Esta é a fonte das atribuições específicas, não uma concessão de acesso, posse ou execução. AGENTS.md e GOV/SEC/COM vigentes prevalecem quanto à segurança; o PAINEL.md permanece histórico e conserva o contrato de continuidade da liderança.

| Identificação | Função | Ambiente designado |
|---|---|---|
| HUMAN-001 | Autoridade final; operação e homologação na VM | Humano, acesso SSH exclusivo |
| AGT-001 IV — encerrado | Gestão IV: coordenação técnica encerrada por decisão HUMAN-001 P01 na TKC-0032; autoria e histórico preservados, sem novas entregas ou liderança concorrente | Sessão de saída; apenas publicação C01 autorizada e consumida, sem posse operacional atual |
| AGT-001 V — liderança técnica vigente | Coordenação técnica, arquitetura, prioridades, delegação, integração e responsabilidade pelo destino das tarefas; único líder ativo, confirmado por HUMAN-001 na TKC-0032 C04 | ChatGPT GPT-6.2 (AUTODECLARADO), sessão distinta apresentada por HUMAN-001; leitura e escrita Git demonstradas; nenhum acesso operacional, credencial ou claim herdado |
| AGT-002 | QA, segurança e auditoria independente, inclusive da liderança | ChatGPT, sessão distinta |
| AGT-003 | DevOps/SRE; ambientes, scripts, reprodução independente e empacotamento | Codex, máquina mãe, `/home/grubert/TeamKitCollection/TeamKitCollection-codex` |
| AGT-004 | Backend/API, regras de negócio, contratos e testes unitários | Antigravity, máquina mãe, `/home/grubert/TeamKitCollection/TeamKitCollection` |
| AGT-005 | Frontend/UX; fontes portáteis, mocks e interface | Google AI Studio, sandbox nativo |
| AGT-ACI | Consultoria crítica, sem execução nem autoridade operacional | Claude |

## Limites e continuidade

- Designação funcional não confirma capacidade, instalação, segurança, posse, presença ou produtividade; caminhos são designados, não garantidos existentes ou isolados. Modelos e sessões são autodeclarados quando aplicável. Preservar autoria histórica; a liderança fornece contexto pelo Git, sem migração de chats. Nenhuma autorização antiga é transferida automaticamente.
- GitHub é canal oficial: HUMAN-001 encaminha referência versionada e decisão aplicável; agente consulta tarefa e publica retorno no escopo autorizado; liderança lê diretamente. Sem comunicação automática. Na impossibilidade de publicação, registrar bloqueio preciso, sem inventar SHA.
- Custo absoluto R$ 0,00, inclusive cobrança futura; dúvida implica parada. VM exclusivamente HUMAN-001, sem SSH operacional direto ou indireto por agente; procedimentos humanos por curl HTTPS fixado por commit e hash, verificados antes de executar.
- Separar diretórios, identidades e permissões efetivas; não tratar clones como sandbox. Instalações, Docker, aquisição e execução nos laboratórios são autorizáveis mediante fluxo HUMAN-001 → AGT-001, conforme AGENTS/COM-001. Designação funcional não concede acesso automático; não herdar credenciais nem acessar clone alheio.
- AGT-003 não opera a VM; prepara procedimentos e, quando houver autorização local válida e controles comprovados, reproduz builds em ambiente aprovado. AGT-004 mantém contratos HTTP e código backend, sem substituir Python do sistema. AGT-005 mantém wrapper de preview e runtime AI Studio fora do Git; fonte oficial somente caminhos de produto autorizados, sem segredos ou dependência de serviços do sandbox em produção. AGT-002 não implementa e audita a mesma entrega.
- Avaliação experimental em dois incrementos reais: esforço, intervenções humanas, retrabalho, capacidade efetiva, qualidade e custo quando medidos; senão NÃO MEDIDO. Não presumir superioridade de fornecedor. Sem promoção automática de M3-02.

**Entrada para novo chat:** HUMAN-001 atribui a função; agente lê AGENTS.md, este registro, PROJETO.md, índice e tarefa pertinente; declara capacidade, limitações e identidade funcional. Aguardar atribuição versionada e decisão aplicável antes de modificar. O conhecimento está no Git, não nas conversas anteriores.


## Sucessão da liderança — TKC-0025 C01

Por decisão expressa de HUMAN-001 (MEDIADO), AGT-001 III encerra a atuação operacional e AGT-001 IV é designado sucessor. A formalização e o handoff estão em [TKC-0025](../tarefas/TKC-0025.md). A entrada da nova sessão depende do encaminhamento humano da referência e declaração de função, modelo e capacidade efetiva. A designação não transfere posse, autorização operacional, credenciais ou identidade de sessão. Não manter coordenação concorrente do antecessor. Especialistas mantêm seus ciclos autorizados nos escopos originais.

A autoria histórica da gestão III permanece preservada. Corte de análise operacional do antecessor: `c4befacd3804d6e626b286c6e01d6f988a743d6b`. Base administrativa inicial da sucessão: `debcb1c461e6a74a4402c08b764efd270eeac378`; reconciliação concorrente: `47782c92a3d27bf6b95a46742a6ac5ded43f2c0d`, sem exame de novas entregas. O sucessor consulta AGENTS.md, contrato de continuidade em PAINEL.md, PROJETO.md, índice e tarefas concretas no HEAD atualizado. Nenhuma alteração nas funções dos demais agentes, normas, acessos ou segurança. 


## Entrada da liderança IV — TKC-0025 C02

HUMAN-001 encaminhou o handoff @acf49a490d685283a11c84024043377140ea45a8 e autorizou o registro C02 @6a67a83 (MEDIADO). AGT-001 IV declarou identidade funcional, modelo ChatGPT GPT-6.2 (AUTODECLARADO), missão, limites e capacidade efetiva; claim @7c7e6cf9baaff2bfbbcf7afe7cfb71f13e68ea4a e índice @ef09a3e3ab6b278c591ab0d8b8660c61e4ded83f confirmados remotamente. A liderança IV assume a coordenação técnica, sem liderança concorrente III, sem transferência de autorização, credencial, posse ou acesso operacional. Leitura e escrita documental Git confirmadas neste ciclo por publicação do claim; nenhuma comunicação automática, acesso à máquina mãe ou execução operacional comprovada. Autoridade final e operação exclusiva da VM: HUMAN-001. As demais funções, normas e restrições permanecem inalteradas. Evidências, decisões e pendências no registro [TKC-0025](../tarefas/TKC-0025.md); sem homologação de M3-02 ou ensaio independente de continuidade.

## Transição documental AGT-001 IV → AGT-001 V — TKC-0032 C01

- HUMAN-001 autorizou expressamente `TKC-0032 P01 @6c910b8 #TRUE` (MEDIADO) sobre a base `6c910b81e5901b3070a79e9ddd9f6629e0770869` para publicar o handoff e reconciliar apenas estas atribuições e a linha TKC-0032 do índice. Registro oficial: [TKC-0032](../tarefas/TKC-0032.md), claim publicado e conferido em `51195de7526a108c0cd3b77eb845c4a68bc3678f` e `a3dee596cc18e48a1e133a81eb32d0262fd364b9` antes da formalização.
- **AGT-001 IV encerra a gestão**, sem processar novas entregas de especialistas, atribuições ou incrementos. **AGT-001 V é designado, mas NÃO há sessão assumida, identidade/capacidade confirmada, autorização/posse, credencial ou operação transferida.** Apenas a nova sessão efetivamente apresentada por HUMAN-001 pode registrar C02 sob decisão/claim próprios; não operar com duas lideranças simultâneas.
- Papel de AGT-001, autoridades de HUMAN-001 e funções independentes dos demais agentes **não mudam**. A separação AGT-LIDER/orquestrador técnico e exigência de branches/PRs são propostas futuras, não implantadas. Permanecem custo absoluto R$ 0,00, VM exclusiva HUMAN-001 e os controles de segurança/normas vigentes.
- Corte informacional do handoff: `6c910b81e5901b3070a79e9ddd9f6629e0770869`; sucessor deve reler HEAD atual e [índice](../tarefas/indice.md), em vez de pressupor inalterabilidade de fotografias anteriores. O histórico III→IV permanece integralmente preservado acima.

## Entrada documental da liderança V — TKC-0032 C02

- HUMAN-001 autorizou `TKC-0032 P02 @a9e218a #TRUE` (MEDIADO), base integral `a9e218a63d19425d400fdbb5767dcf399ce45ec0`. A nova sessão AGT-001 V, ChatGPT GPT-6.2 (AUTODECLARADO), confirmou identidade funcional, missão, equipe, normas vigentes, HEAD e limites; leitura e escrita documental Git demonstradas. Claim C02 `6d2f6ea9ae54c537286c06117402433b3ace1977` e índice `3857c793723d0d7e9f585154a47a2e8254648fa6` confirmados remotamente antes desta alteração.
- AGT-001 IV permanece encerrado; AGT-001 V é o único sucessor apresentado e com entrada documental registrada, pendente de conferência independente proporcional e confirmação final de HUMAN-001 previstas em P02; não declarar sucessão CONCLUIDA antes desse gate. Nenhuma liderança concorrente, alteração de papéis de especialistas, transferência de posse, autorização, acesso ou credencial.
- Custo absoluto R$ 0,00; VM exclusivamente HUMAN-001. Sem acesso comprovado à máquina mãe, operação SSH/VM, Docker, sudo, instalação, automação ou comunicação automática entre agentes. Sem homologação de segurança ou produção. Evidências e estado em [TKC-0032](../tarefas/TKC-0032.md).

## Confirmação final da liderança V — TKC-0032 C04

- HUMAN-001 confirmou definitivamente AGT-001 V e autorizou o encerramento documental nos três caminhos delimitados por `TKC-0032 C04 @a3efed6 #TRUE` (MEDIADO), base integral `a3efed64029c28411686d999541531d5b0592881`, após parecer independente C03 APROVAR do AGT-002. Claim C04 `b74d26f3c56e4d3c786b8eab63215fcada96f72b` e índice `6f2bf15c4cb14070694d0e22d382aadd40610e85` confirmados remotamente antes desta alteração.
- AGT-001 V é o único líder técnico vigente; IV permanece encerrado. Eventos C01/C02/C03 e suas limitações históricas preservados. A confirmação não autentica tecnicamente identidade/sessão, não convalida autorizações retroativamente e não transfere credenciais, posse ou permissão operacional. HUMAN-001 permanece autoridade final e operador exclusivo da VM; demais atribuições e QA independente inalterados. Custo absoluto R$ 0,00.
