# TKC-AUT-0020-P06 — Preparação documental da candidata offline v3 e revisão de capacidade de teste

task_id: TKC-0020
proposal_id: P06
revisao: 1 — esta publicação, preparada por AGT-001 IV
status: ENTREGUE_DOCUMENTALMENTE — execução, adoção da candidata e alteração normativa NÃO AUTORIZADAS
autorizador: HUMAN-001, MEDIADO
autorizacao_recebida: TKC-0020 P06 @af75fdc — autorizar preparação documental da candidata offline v3, plano de testes locais por capacidade e proposta de revisão normativa, sem execução ou alteração de regras vigentes #TRUE
base_commit: af75fdc7dd31e641e05e722972344c5f126ac1aa
claim_C11: 0c639202caa1c6b09d54b9dcda3546ca5d7e726b
indice_de_posse: 1e28f14d6952d822ee52af5e71a53790e7202dd2
redator: AGT-001 IV / ChatGPT GPT-6 (AUTODECLARADO)
futuro_executante_proposto: AGT-003 / Codex (somente autorização própria)
revisor_independente_proposto: AGT-002 / sessão distinta
escopo_desta_publicacao: IA/tarefas/TKC-0020.md; IA/tarefas/indice.md (linha própria); IA/despachos/ordens/TKC-AUT-0020-P06.md
escopo_de_codigo: NENHUM
escopo_de_regras_vigentes: NENHUM
escopo_de_operacao: NENHUM
custo_permitido: R$ 0,00; custo efetivo NÃO MEDIDO

## 1. Origem, evidência e decisão de arquitetura

HUMAN-001, autoridade máxima e proprietário integral do projeto, encaminhou relato integral do AGT-003 com o título "TKC-0020 — CANDIDATA OFFLINE DE CORREÇÃO" e informou intervenção direta após falhas recorrentes. O relato afirma existência de seis arquivos OFFLINE preparados, NÃO aplicados, publicados ou testados. Os seis arquivos e seus bytes NÃO foram entregues nesta sessão nem constam neste registro como disponíveis. Não calcular hash, inventar conteúdo/código, declarar teste ou converter a descrição em artefato executável. Proveniência: MEDIADO / RELATADO PELO AGT-003, não evidência operacional. Consulta Git confirmou o parecer QA P05 @af75fdc7dd31e641e05e722972344c5f126ac1aa, que NÃO APROVOU o coletor P05 @1e682856b68a59aa98ef5eae8eeceb17723f22ab e recomendou mudança de estratégia. A execução anterior não produziu inventário real.

Decisão técnica da liderança, restrita a PROPOSTA: abandonar a sequência de remendos no único script e avaliar separação entre (i) launcher e ciclo de vida Docker; (ii) payload Python estruturado e validador local com biblioteca padrão; (iii) verificador de claim; e (iv) regressão offline. NÃO aprovar a implementação, contrato novo ou operação antecipadamente. Preservar o script anterior por SHA e histórico, sem reescrever claim C10 e sem retrovalidar as edições de fotografia histórica constatadas pelo QA. M3-02 não promovido. TKC-0018 e BE-001 continuam BLOQUEADOS.

## 2. Inventário de candidatos — apenas nomes e destinos PROPOSTOS

O retorno MEDIADO cita os seguintes seis nomes. Correspondência futura de caminhos é uma PROPOSTA, sujeita a decisão específica, conflito de nomes e bytes reais fornecidos pelo executor:

| Nome relatado offline | Caminho futuro proposto | Finalidade |
|---|---|---|
| tkc-0018-inventory.sh | scripts/qa/tkc-0018-inventory.sh | launcher de Docker, captura de saída e barreira de publicação |
| inventory_payload.py | scripts/qa/inventory_payload.py | coleta no contêiner e validação stdlib no host |
| check_claim.py | scripts/qa/check_claim.py | checagem independente de cabeçalho VIGENTE, índice e eventos, sem editar histórico |
| test_candidate.py | scripts/qa/test_candidate.py | 27 métodos de regressão declarados, zero testes executados |
| CLAIM-MODELO.txt | IA/despachos/modelos/TKC-0020-CLAIM-MODELO-P06.txt | exemplo prospectivo sem afirmação de posse |
| AMBIENTE-FE.txt | IA/despachos/retornos/TKC-AMBIENTE-FE-0020-P06.txt | avaliação de ambiente e alternativa humana |

Nenhum desses seis arquivos é criado nesta rodada, inclusive o launcher existente NÃO é substituído. Antes de qualquer implementação, AGT-003 deve apresentar os bytes, diff base/candidato, SHA de cada arquivo, licença/origem das dependências e consistência do contrato. O caminho do modelo e retorno também requerem inclusão explícita na próxima autorização de escrita, se necessários; modelos não se tornam regras nem autorizações. A criação de branch é ação distinta que também exige escopo autorizado.

## 3. Contrato v3 — CANDIDATO, ainda não vigente

Relato de saída proposta: envelope JSON único, schema tkc-0018-envelope/v1-candidate, inventory.schema tkc-0018-inventory/v3-candidate. O payload contém fonte/launcher hashes, ID e plataforma da imagem, data, status/gate, lacunas e limites de evidência; inventário em JSON ASCII canônico ordenado, separators (",", ":"), ensure_ascii=true e LF final, SHA-256 sobre bytes exatos. O consumidor futuro deve conferir JSON completo, schemas, RC real do processo, gate e SHA recalculado. Evitar substring "COMPLETA" como prova.

RC PROPOSTOS: 0 para COMPLETA/APTA_PARA_REVISAO; 4 para PARCIAL/BLOQUEADA; 2 para pré-condição/coleta/schema/integridade; 3 para falha de limpeza quando não houver erro primário; 124 para timeout; 130/143 para sinais. Não publicar envelope aceito antes da validação e confirmação das limpezas. O contrato atual e o consumidor BE @9b074aa empregam interfaces anteriores; mudar schema/RC/estado é alteração material e exige compatibilidade aprovada (preferencialmente adaptador pequeno e versionado), aceite AGT-004 da interface e revisão AGT-002. Dados sintaticamente válidos podem continuar sendo RELATADOS pela imagem; hash não autentica honestidade/proveniência. Fechamento de closure/extras, licenças, CVEs e hashes históricos continuam fora da prova do coletor.

## 4. Plano de testes que deve anteceder qualquer alegação de funcionamento

**GATE T0 — Capacidade/isolamento por sessão, antes de comando:** AGT-003 apresenta ferramenta efetiva, identidade sem privilégio, ambiente designado, limites de rede, workspace/tmp/HOME exclusivos, negação comprovada a outro clone, segredos, SSH, VM e socket Docker; quota, recuperação e custo zero. Workspace diferente não é sandbox. AGT-004 faz comprovação independente equivalente se executar testes backend. Sem prova, limitar à inspeção L0/L1 e não usar terminal para testes; propor isolamento viável. Revisão/decisão humana específica para operações L2 aplicáveis; proibição de Docker por agentes continua vigente. Nunca testar controles em credenciais, VM, socket ou clones reais; usar alvos sintéticos, com aprovação.

**GATE T1 — Estático e determinístico, SEM Docker e SEM rede:** em ambiente já aprovado e autorizado por ciclo, executar bash -n apenas no arquivo candidato, compilação/sintaxe Python, verificador de claim em fixtures, parser/validador isolados e casos de JSON sintético. Revisar logs/RC, permissões e diff; nada de executar launcher Docker. Um comando de sintaxe não equivale a executar o procedimento nem a aprovar o resultado. Os "27 testes" são declaração de código preparado, não de 27 sucessos. Publicar comando exato, SHA testado, saída sanitizada, RC, versão do runtime e reprodutibilidade.

**GATE T2 — Simulação de cliente Docker:** testes com stub/fake CLI em ambiente sem acesso ao socket real, reproduzindo criação bem sucedida, colisão, falha de inspeção/daemon, timeout/criação incerta, ordem de limpeza e ausência comprovada, interrupção e publicação parcial. Validar efeitos por eventos observáveis (não somente busca textual no script). Não executar Docker, montar socket, usar daemon real, aumentar privilégio ou acessar VM. Se mock não for confiável, registrar limitação e manter integração bloqueada.

**GATE T3 — Integração Docker real:** gate independente, somente em ambiente descartável realmente confinado e com daemon controlado ou por HUMAN-001 segundo as regras vigentes; Docker por agentes permanece VEDADO até revisão normativa específica, avaliação de risco, prova de controles e aceite expresso. NÃO usar Docker socket da máquina mãe como atalho nem modificar recursos existentes. Exigir isolamento de daemon e volumes, confirmação de custo zero, inspeção de imagem por ID, nenhuma rede, recovery, quotas e preservação de banco/VM. Integração não é autorizada nesta P06; testes na VM exclusivamente HUMAN-001.

**Casos mínimos e aceites objetivos para T1/T2 (não executados):**
1. referência teamkitcollection/backend:lab com dois-pontos aceita pelo validador; referências imprevistas recusadas;
2. stdin realmente configurado na criação (--interactive) e start -ai não assume capacidade inexistente;
3. sem pull involuntário quando imagem desaparece entre inspect/create;
4. RC de inspect verificado fora de readonly; imagem com volume ou consulta falha impede criação;
5. Linux/amd64, Python 3.12, SO/ABI/libc/tags verificadas sem truncamento;
6. PEP 508 specifiers vazios, >=, ==, ~=, extras e markers: corretos ou lacuna explícita, sem falsos positivos;
7. sanitização recursiva rejeita chave extra, JSON duplicado, boolean como RC, URL/path/segredo/marker não aprovado, texto arbitrário em gaps, sem eco de dados sensíveis;
8. dependências diretas ausentes, nomes normalizados duplicados, installer desconhecido, parser ausente e psycopg[binary] sem closure comprovada não permitem COMPLETA indevida;
9. presença de recurso com mesmo nome não gera deleção, nem em cleanup de falha;
10. criação incerta e inspect de identidade falho exigem intervenção humana, sem remover recurso desconhecido;
11. stop/rm/consulta final/tmp falhos: nenhum sucesso ou envelope aceito antes da limpeza;
12. RC de sucesso, parcial, erro, timeout e sinais coerentes com payload e hash; pipe truncado não aceito pelo consumidor;
13. check_claim.py valida somente cabeçalho ANTES de "## Histórico", compara índice/claim, não confunde fotos antigas em blocos de código nem corrige retroativamente;
14. nenhum comando toca banco PostgreSQL existente, outros clones, VM, credenciais ou serviços pagos.

Se qualquer caso crítico falhar, o artefato fica EM_REVISAO/BLOQUEADO quanto ao gate; não declarar funcionalidade. Os testes locais não substituem revisão independente AGT-002 nem verificação humana de Docker. Aplicar reuso de evidência: reexecutar só o delta que a invalida.

## 5. Proposta de revisão normativa focalizada — TEXTO NÃO VIGENTE

Documentos CANDIDATOS à revisão futura (NÃO EDITAR nesta P06):

- AGENTS.md §13 (qualidade): acrescentar obrigação do coordenador de escolher testes proporcionais antes de solicitar implementação; proibir afirmar solução "validada" quando só houve inspeção. Se o teste necessário está bloqueado, preparar uma autorização de sandbox e alternativa de validação em vez de impor entregas cegas sucessivas; manter custo R$ 0,00 e VM exclusiva humana.
- IA/regras/comunicacao.md §5.1 (capacidade/rito): incluir matriz de sessão por agente com ferramenta, identidade, comandos possíveis, confinamento demonstrado, rede, custos e ações explicitamente autorizadas. Tratar bash -n/compilação/fixtures locais como potencialmente autorizáveis com ambiente aprovado e risco delimitado; não confundí-los com execução de Docker/VM. Verificar cabeçalho vigente antes de "## Histórico" e linha própria do índice por SHA, detectar inconsistências antes do produto; modelos/fotos antigas não são estado atual. Evitar retestes e autorizações por microedição dentro do mesmo ciclo válido.
- IA/equipe/ATRIBUICOES.md (capacidade atual, não poder presumido): AGT-003 Codex, AGT-004 Antigravity e AGT-005 AI Studio têm ferramentas/capacidades declaradas diferentes; adicionar colunas para DEMONSTRADO, RELATADO, DESCONHECIDO e ensaio disponível por sessão, sem converter fornecedor, terminal, clone ou sandbox relatado em permissão ou confinamento provado. AGT-002 permanece independente, AGT-001 decide integração, HUMAN-001 autoridade final.

Estas são propostas de DELTA mínimo, não autorização de alteração normativa. AGENTS, COM-001 e ATRIBUICOES permanecem byte a byte intactos neste ciclo. Revisão de regras exige ordem própria com caminhos e diffs exatos, análise de risco, QA independente e aceite HUMAN-001 separado. Em especial, liberar Docker de agentes implicaria alteração material de segurança/infra e NÃO está incluído nesta proposta: primeiro demonstrar que T1/T2 bastam para fechar defeitos determinísticos.

## 6. Sequência de decisão futura (não despachada automaticamente)

1. AGT-001 valida os caminhos propostos e a disponibilidade real dos seis arquivos offline; se não houver bytes, encaminhar ao AGT-003 obtenção/publicação candidata apenas com nova autorização de código e documentação. Não inventar repositório ou hash.
2. Preparar autorização por ciclo para AGT-003: somente conteúdo candidato, testes T1/T2, logs sanitizados, ferramentas/ambiente/limites de T0 explicitados e verificados; se T0 não comprovado, parar ações de execução, sem desperdiçar a rodada com um novo parecer de texto.
3. AGT-002 revisa código e evidências reais por SHA, AGT-004 analisa o consumidor v3 após os bytes existirem (sem reabrir planejamento geral).
4. AGT-001 escolhe adoção e critérios, HUMAN-001 decide integração e eventual operação real após gates separados; nenhuma autorização implícita nesta P06.
5. Alteração de normas, se materialmente necessária para testes futuros, tramita em ciclo independente; permitir testes locais no contexto já admitido por COM-001 §5.1 quando condições comprovadas é preferível a relaxar segurança geral.

**Estado final deste registro:** plano P06 DOCUMENTADO; candidata v3 PROPOSTA/NÃO_PUBLICADA; T0 DESCONHECIDO; T1/T2/T3 NÃO_EXECUTADOS; mudança normativa PROPOSTA/NÃO_VIGENTE; nenhuma alteração de produto, norma, ambiente ou operação. Retomar TKC-0018 somente com decisão própria e inventário humano aprovado.