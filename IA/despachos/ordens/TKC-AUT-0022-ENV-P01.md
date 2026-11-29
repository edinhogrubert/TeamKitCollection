# TKC-AUT-0022-ENV-P01 — PRIORIDADE BLOQUEANTE: laboratório Docker real de AGT-004

task_id: TKC-0022
proposta: ENV-P01 — emergência de ambientes de testes
destinatario: AGT-004 / Antigravity, Backend/API
origem_da_ordem: HUMAN-001 (proprietário integral), MEDIADO — "sim e isso é urgente, não vamos seguir o projeto sem os agt criar e testar seus ambientes de testes . isso é uma ordem inegociavel"
coordenador: AGT-001 IV / ChatGPT GPT-6 (AUTODECLARADO)
revisor_independente: AGT-002
revisao: 1 — este commit
base: ce22602f8a4e640c278a88ebc5cc6814f9e49ba5
reivindicacao_coordenador: 7eb840ee3e1d2b9f52cd547783170d833f73c8c1
indice_posse_coordenador: d75888ac9c7b346b3c0efb60a48243260943a9a8
ordem_tecnica_associada: IA/despachos/ordens/TKC-AUT-0020-ENV-P01.md @db3921065b774a31f95b22ee1eacbdf97009a753
urgencia: BLOQUEANTE — AGT-004 não retoma código BE, BE-001 ou produto antes de LAB_OK verificado
decisao_tecnica: laboratório Docker real separado da VM; preferir daemon rootless e identidade OS própria, ou contêiner individual em daemon rootless dedicado com execução restrita sem socket/administração de contêineres alheios; nenhum Kubernetes
autorizacao: ORDEM HUMANA DIRETA PARA AMBIENTE REAL DE TESTE, condicionada à confirmação do executor e controles técnicos. Nenhum teste nesta sessão de liderança.
regras: AGENTS.md §2 e COM-001 §5.1 atualmente vedam Docker por agentes; a ordem humana atual exige exceção específica, a ser validada e formalizada; não assumir que texto elimina controle técnico. Se conflito não for resolvível na sessão, fazer T0 leitura e retornar BLOQUEADA com causa exata; não improvisar acesso privilegiado.
custo: R$ 0,00 absoluto. VM e SSH: somente HUMAN-001.

## Objetivo e limites de acesso

O agente deve criar/configurar no ambiente de desenvolvimento próprio, e TESTAR, um workspace/contêiner Python 3.12 linux/amd64 descartável, independente do backend de produção, banco PostgreSQL do projeto e VM. Preferir rootless distinto do AGT-003, sem usar socket /var/run/docker.sock, grupo docker, sudo, --privileged, network=host, host PID/IPC, mounts amplos, credenciais, portas públicas ou infraestrutura nova. Não alterar Dockerfile de produto, requirements, código backend, migrations, banco, CI, AGENTS/COM, outros clones, permissões do SO ou o ambiente do AGT-003.

**FASE T0 — já prioritária:** identificar capacidade efetiva de terminal/comandos Antigravity, identidade OS (se diferente de AGT-003), alvo Docker/contexto/socket (somente leitura), disponibilidade rootless, configuração de workspace/temp isolados, acesso negado ao ambiente alheio, limites de rede e custo; não manipular Docker da máquina mãe nem containers existentes em T0. A mera presença do comando docker ou clone distinto NÃO comprova isolamento.

**FASE T1/T2 — quando ambiente local e autorização confirmados:** executar em sandbox designado e sem rede testes básicos de compilação/sintaxe/pytest usando somente dados sintéticos, um endpoint FastAPI mínimo de demonstração, verificação do RC, timeout e limpeza. Testes podem existir dentro do contêiner descartável; não publicar ou utilizar dados reais. Se dependência não estiver disponível em imagem/cache local verificada, não fazer `pip install` irrestrito; indicar dependência e origem HTTPS a aprovar. Nenhum teste de serviço com egress de rede ou porta exposta à LAN/internet.

**FASE T3 REAL — apenas após rootless comprovado:** rodar contêiner de prova Python no engine ROOTLESS dedicado de testes, nunca daemon privilegiado; sem rede (`--network none`), com usuário normal, rootfs de leitura, cap-drop ALL, no-new-privileges, CPU até 1, RAM até 512 MiB, pids até 128, /tmp tmpfs <=64 MiB, prazo máximo 10 min e sem dados/mounts de outro agente. Verificar limites realmente aplicados, serviço local simples/saída, ID, exit code, remoção do recurso próprio e nenhuma alteração no daemon principal. Se quotas/rootless não comprováveis, não declarar LAB_OK. Se nenhum daemon rootless separado estiver disponível por identidades distintas, aceitar como alternativa somente contêiner individual provisionado por runner restrito de AGT-003 em daemon rootless *exclusivamente de laboratório*; não fornecer socket/controlador de Docker ao AGT-004. O agente pode criar/configurar/testar o conteúdo de seu contêiner, mas não deve receber controle administrativo irrestrito do daemon compartilhado. Se runner não existe, registrar bloqueio objetivo.

**Compatibilidade futura:** depois de LAB_OK e parecer QA, testar o BE real em nova autorização de produto sem acesso ao banco real. TKC-0018 permanece BLOQUEADA: inventário e lock não se tornam aprovados por um teste de contêiner sintético.

## Evidência obrigatória

- Prova da sessão e identidade, destino exato do daemon rootless e ausência de Docker remoto/VM; explicar se AGT-003/004 partilham UID e por que isso invalida independência real entre daemons.
- Registro de pelo menos um teste REAL de contêiner descartável, com comandos, ferramenta, ambiente, SHA/digest da imagem, RC, output sanitizado, gates de rede/limites, limpeza final e dados sintéticos.
- Demonstração de inexistência de acesso/efeito a contêineres existentes ou ao clone do AGT-003 por construção, não por tentativa invasiva em recursos reais.
- Entregar LAB_OK somente com prova funcional, isolamento e limpeza; caso contrário LAB_BLOQUEADO, pré-requisito humano exato e ações T0/T1 realizadas. Não inventar teste.

## Escrita, posse e próximos passos

Esta ordem é despachada somente por AGT-001; AGT-004 deve primeiro confirmar decisão recebida, escopo, posse em CABEÇALHO VIGENTE e índice (linha TKC-0022), branch/HEAD e limites. Escopo documental futuro: IA/tarefas/TKC-0022.md (claim, eventos, resumo técnico) e IA/tarefas/indice.md (somente linha própria). Para criação de arquivos de laboratório, relatórios, fixtures, branch ou modificações em src/backend, requer identificação de caminhos exatos e decisão específica; não estender autorização antiga de produto. Não executar Docker por tool de conexão que acessa VM, nem usar --privileged/host socket; não fazer configuração global de SO. Manter R$ 0,00 e informar claramente quando a capacidade efetiva não permitir T3.

Esta ordem é para tornar testes possíveis, não para aprovar código de backend ou infraestrutura de produção. AGT-002 audita evidências após LAB_OK; AGT-001 integra decisão; HUMAN-001 é autoridade máxima. Atualização normativa permanente requer decisão/revisão próprias.

Despacho humano: TKC-AUT-0022-ENV-P01 @SHA #TRUE — AGT-004. Se T0 constatar indisponibilidade, reportar barreira única e mínima, não resposta genérica.


## Esclarecimento vinculante da liderança — exceção específica e recepção

Esta ordem traduz a decisão HUMANA MAIS RECENTE de tornar obrigatório um laboratório Docker real de testes. Na hierarquia do projeto, essa determinação específica do proprietário prevalece sobre a vedação genérica anterior **apenas** para criar, configurar e testar o LABORATÓRIO ROOTLESS DESCARTÁVEL NA MÁQUINA DE DESENVOLVIMENTO e somente após comprovar T0, confinamento, ambiente e custo zero. O AGT-001 IV não se autoautoriza a conceder acesso ou executar Docker: HUMAN-001 deverá encaminhar diretamente ao destinatário **esta** ordem com `@SHA #TRUE` na sessão apropriada; o texto no Git sozinho não autentica a autorização. A política geral de Docker continua vigente fora desta exceção pontual, inclusive para VM/SSH, daemon principal, outros serviços e infraestrutura.

A decisão urgente **não libera** sudo, Docker privilegiado, acesso ao daemon do host, agentes na VM, instalação global, administração de outro agente, contas/credenciais reais nem recursos cobrados. **Não impor revisão burocrática prévia para fazer a leitura T0**, que é segura e necessária; a análise independente AGT-002 sobre a exceção e as evidências deve ser providenciada em paralelo e qualquer achado de risco bloqueia T3/uso futuro. Se o programa/sandbox do agente tecnicamente não viabilizar rootless sem violar restrições reais, a resposta correta é `LAB_BLOQUEADO` com requisito humano concreto, não apresentação de contêiner inexistente nem tentativa de burlar limites. A revisão normativa definitiva de AGENTS/COM/ATRIBUICOES será separada e não foi realizada nesta publicação.
