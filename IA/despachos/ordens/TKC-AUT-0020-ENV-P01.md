# TKC-AUT-0020-ENV-P01 — PRIORIDADE BLOQUEANTE: laboratório Docker real de AGT-003

task_id: TKC-0020
proposta: ENV-P01 — emergência de ambientes de testes
destinatario: AGT-003 / Codex, DevOps/SRE
origem_da_ordem: HUMAN-001 (proprietário integral), MEDIADO — "sim e isso é urgente, não vamos seguir o projeto sem os agt criar e testar seus ambientes de testes . isso é uma ordem inegociavel"
gestor: AGT-001 IV / ChatGPT GPT-6 (AUTODECLARADO)
revisor_independente: AGT-002 — QA
revisao: 1 — este commit
base: ce22602f8a4e640c278a88ebc5cc6814f9e49ba5
reivindicacao_coordenador: ea5f0d941fefa32ecfcec68fe1c6b1881c91739e
indice_posse_coordenador: d75888ac9c7b346b3c0efb60a48243260943a9a8
urgencia: BLOQUEANTE — congelar incrementos de produto e coleta/backend até comprovação de ambientes AGT-003 e AGT-004
decisao_tecnica: Docker real de testes em MÁQUINA DE DESENVOLVIMENTO distinta da VM. Preferir daemon rootless exclusivo por identidade de SO; dois contêineres/ambientes de trabalho isolados, um por agente. Sem Kubernetes.
autorizacao: ORDEM HUMANA DIRETA PARA OBTER AMBIENTE REAL DE TESTES; operações efetivas dependem dos gates técnicos abaixo e da confirmação da referência pelo destinatário. Não confundir a ordem com evidência de implementação.
regra_conflitante: AGENTS.md §2 e COM-001 §5.1 vedam Docker de agentes. HUMAN-001 ordenou EXPRESSAMENTE alterar essa situação para laboratório isolado. Exceção proposta restrita a laboratório descartável, rootless e verificável; alteração normativa definitiva requer parecer independente e aceite específico. Se a sessão não puder fundamentar que autorização humana explícita e controles efetivos satisfazem as regras vigentes, não contornar: realizar T0 L0/L1 e registrar bloqueio preciso para decisão normativa expedita.
custos: R$ 0,00 absoluto, inclusive cobranças futuras
VM: exclusivamente HUMAN-001; proibido SSH, Docker context remoto, socket da VM, rede da VM, dados ou operações diretas/indiretas na VM.

## Escopo por fase

**FASE 0 — IMEDIATA, segura e informativa (AGT-003):** reconhecer esta ordem na própria sessão, conferir HEAD, normas, tarefa/índice, capacidade real da sessão Codex, arquitetura do host de desenvolvimento, identidade UNIX efetiva, existência de Docker CLI/Engine rootless e daemon; inspecionar apenas dados técnicos indispensáveis, sem ler segredos ou usar socket root daemon. Não alterar instalações/credenciais/permissões/sistema por sondagem. Se a ferramenta Codex estiver confinada de modo que o host/daemon não seja acessível, registrar prova de limite e não simular sucesso. Informar versão/destino do daemon/OS e separação da VM e de AGT-004 (usuário/UID se não sensível).

**FASE 1 — implantação/teste rootless CONDICIONAL:** na própria máquina de desenvolvimento, sem usar sudo/root, `/var/run/docker.sock`, grupo docker, socket alheio, docker context remoto, modos --privileged, docker-in-docker privilegiado, host network/PID/IPC, volume do HOME inteiro/credenciais ou serviços externos: usar engine rootless dedicado ao laboratório, isolado do daemon principal; ou configurar rootless somente na identidade de usuário aprovada usando ferramentas LOCAIS disponíveis e sem instalação/provisionamento privilegiado. Não instalar packages de OS, modificar /etc, cgroups, AppArmor, firewall ou service global. Se rootless e limites não forem tecnicamente comprováveis ou precisarem de privilégios humanos, PARAR essa fase e fornecer exatamente a pré-condição para HUMAN-001, preservando FASE 0. Não baixar imagem/pacote sem origem HTTPS gratuita, digest fixado, licenças/segurança e autorização/controles de rede satisfeitos. Sem dados do projeto real em imagem de demonstração.

**Separação de agentes:** preferência por dois daemons rootless sob identidades de SO independentes; quando ambos compartilham o mesmo usuário/UID, não afirmar isolamento entre daemons. Alternativa mínima: um daemon ROOTLESS exclusivo do laboratório, administrado por AGT-003 sob comandos restritos, um contêiner descartável de testes por agente, mas NÃO expor socket/administração irrestrita a AGT-004; permitir que AGT-004 opere dentro de seu contêiner via runner limitado. Se não houver identidades separadas nem runner que limite operações, declarar BLOQUEADO (sem liberar daemon compartilhado irrestrito). Não criar serviços persistentes fora da identidade de teste nem auto-start na inicialização.

**Configuração mínima de testes (quando autorizada/viável):** `--network none`, usuário não privilegiado, `--read-only`, `--cap-drop ALL`, `--security-opt no-new-privileges`, limite de CPU 1, RAM 512 MiB por contêiner, pids 128, tmpfs próprio <=64 MiB, tempo máximo 10 minutos por ciclo; host/workspace isolados, volumes apenas sintéticos e explicitamente destinados ao próprio agente, sem montagem de socket Docker. Em rootless, VERIFICAR se limites de cgroup/recursos foram aplicados realmente; caso contrário reduzir escopo/parar, não declarar quotas. Docker stop/remove só recurso comprovadamente pertencente à tentativa por ID; nunca prune, rm -f indiscriminado, docker compose down de projetos existentes ou exclusão fora do sandbox.

## Evidências mínimas obrigatórias

- T0: terminal/ambiente/identidade, versão CLI/daemon, contexto DOCKER_HOST fixado, confirmação documentada `SecurityOptions` rootless, daemon data-root e socket próprios, nenhuma conexão à VM ou daemon alheio; isolamento de identidades/contêineres e quota verificados (ou DESCONHECIDO/BLOQUEADO).
- T1: sintaxe Bash/Python e 1–2 fixtures sintéticas PASS/FAIL com RC e comando sanitizado, sem executar o coletor operacional v2 ou v3 não autorizado.
- T2: stub/mock Docker reproduz falha daemon, colisão e cleanup sem contêiner real; log de eventos e RC, não prova de Docker real.
- T3 REAL, somente após gates: contêiner sintético e descartável no rootless exclusivo, inspecionar ID, OpenStdin, `--network none`, read-only, não acesso a daemon principal, limites efetivos, stop/removal confirmados; preservar evidência sanitizada sem segredos/host paths ou dumps. Testes negativos com alvos sintéticos, nunca socket/segredos/clone real.
- Validar limpeza do contêiner e temporários; sem aprovação por frase ou screenshot isolado. Status FINAL apenas LAB_OK quando pelo menos um teste Docker REAL reproduzível rodou e cleanup comprovado; caso contrário LAB_BLOQUEADO com motivo e pré-requisito exato. Não declarar ambiente apto para tarefas de produto sem QA e decisão de liderança.

## Trabalho, posse e publicações futuras

Apenas AGT-001 publica esta ordem. Para AGT-003 publicar histórico/evidência e scripts de laboratório, escopo de edição deve ser limitado à tarefa TKC-0020, linha própria do índice e novos caminhos expressamente ratificados para laboratório, logs e testes, nunca ao coletor antigo, AGENTS/COM, outros clones, Dockerfiles de produto, requisitos ou infra global. Exigir claim próprio com cabeçalho VIGENTE (até primeiro `## Histórico`) e índice sincronizados, ambos relidos no remoto antes de editar. Autorizações antigas P05/P06 não dão novo escopo. Se não houver caminho autorizado de log, registrar retorno SANITIZADO na tarefa própria e apenas seu índice; códigos de teste não precisam ser comitados para provar T0. Relatar qualquer pedido de caminho extra antes de gravar. Git não é o computador onde o contêiner deve rodar.

A liberação permanente de Docker por agentes ou qualquer alteração normativa necessita análise do AGT-002 e aceite de HUMAN-001. A ordem humana estabelece a prioridade e permite preparar o caminho imediatamente; não é licença para ultrapassar controles técnicos ou limitações reais. Custo absoluto R$ 0,00, sem VM, sem SSH/segredos, sem recursos cloud, sem destruir recursos alheios. Se uma condição falhar, publicar bloqueio objetivo, não nova rodada de documentação genérica.

Despacho humano: TKC-AUT-0020-ENV-P01 @SHA #TRUE — AGT-003. Antes de agir, resolver SHA, confirmar escopo e conflitos; quando o requisito rootless seguro faltar, informar em UMA frase o pré-requisito humano exato.


## Esclarecimento vinculante da liderança — exceção específica e recepção

Esta ordem traduz a decisão HUMANA MAIS RECENTE de tornar obrigatório um laboratório Docker real de testes. Na hierarquia do projeto, essa determinação específica do proprietário prevalece sobre a vedação genérica anterior **apenas** para criar, configurar e testar o LABORATÓRIO ROOTLESS DESCARTÁVEL NA MÁQUINA DE DESENVOLVIMENTO e somente após comprovar T0, confinamento, ambiente e custo zero. O AGT-001 IV não se autoautoriza a conceder acesso ou executar Docker: HUMAN-001 deverá encaminhar diretamente ao destinatário **esta** ordem com `@SHA #TRUE` na sessão apropriada; o texto no Git sozinho não autentica a autorização. A política geral de Docker continua vigente fora desta exceção pontual, inclusive para VM/SSH, daemon principal, outros serviços e infraestrutura.

A decisão urgente **não libera** sudo, Docker privilegiado, acesso ao daemon do host, agentes na VM, instalação global, administração de outro agente, contas/credenciais reais nem recursos cobrados. **Não impor revisão burocrática prévia para fazer a leitura T0**, que é segura e necessária; a análise independente AGT-002 sobre a exceção e as evidências deve ser providenciada em paralelo e qualquer achado de risco bloqueia T3/uso futuro. Se o programa/sandbox do agente tecnicamente não viabilizar rootless sem violar restrições reais, a resposta correta é `LAB_BLOQUEADO` com requisito humano concreto, não apresentação de contêiner inexistente nem tentativa de burlar limites. A revisão normativa definitiva de AGENTS/COM/ATRIBUICOES será separada e não foi realizada nesta publicação.
