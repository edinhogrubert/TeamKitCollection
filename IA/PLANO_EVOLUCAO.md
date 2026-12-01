# Plano de Evolução do Método de Engenharia com IA

**Regra vigente para instalações e operações:** aplicar a diretriz de HUMAN-001 em [AGENTS.md](../AGENTS.md). Docker, instalações, aquisição e testes funcionais não são proibidos por categoria: dependem de solicitação pelo canal oficial ao AGT-001 e aprovação de HUMAN-001, seguida de liberação delimitada pelo coordenador. Autorizações podem abranger o ciclo inteiro; sem autorização aplicável, solicitar complemento. Registros históricos não são alterados, nem há ampliação automática de escopo.

**Projeto de validação:** TeamKitCollection  
**Versão:** 0.1.0  
**Estado:** PLANO DE MARCOS (não representa execução)  
**Controle operacional:** [PROJETO.md](PROJETO.md)

## Finalidade
Criar um método de engenharia de software com múltiplas IAs que permita delegar papéis, preservar evidências e transferir tarefas entre modelos e conversas sem depender do histórico do chat.

## Separação fundamental
- `IA/`: como agentes trabalham — governança, contratos, papéis, tarefas, handoff, auditoria e validação.
- `docs/`: como o produto é construído e operado — documentação técnica compreensível por uma equipe humana sem necessidade de consultar `IA/`.
- Código, scripts, testes e infraestrutura: artefatos executáveis do produto, documentados por `docs/` e governados pelo processo em `IA/`.

O método deve poder ser reutilizado sem carregar regras de negócio do TeamKitCollection. O produto deve poder ser compreendido, reconstruído e operado por humanos sem depender de conversas com IAs.

## Marcos de evolução

| Marco | Objetivo | Evidência de aceitação |
|---|---|---|
| M0 | Fundação documental e organização | Estrutura, README, AGENTS, plano e controle verificados no Git |
| M1 | Constituição e segurança | Autorização, responsabilidade, limites e interrupções especificados e testados |
| M2 | Confiabilidade e anti-alucinação | Agentes distinguem evidências, hipóteses e contradições em cenários de teste |
| M3 | Comunicação, tarefas e handoff | Contratos de comunicação e persistência de tarefas permitem retomada entre IAs com evidências |
| M4 | Papéis profissionais | Contratos independentes de fornecedores de IA, com entradas e saídas claras |
| M5 | Coordenação multiagente | Execuções concorrentes, dependências, filas e conflitos de alterações tratados sem sobrescrita silenciosa |
| M6 | Verificação automatizada | Ferramentas detectam contratos inválidos e evidências ausentes |
| M7 | Operação e suporte | Incidente real ou simulado rastreado de relato até resolução e validação |
| M8 | Portabilidade | Método aplicado a outro projeto, sem regras específicas do aplicativo |
| M9 | Avaliação | Métricas de continuidade, retrabalho, qualidade e custo registradas |

## Regras de condução
1. O plano estabelece direção, não comprova implementação.
2. O estado atual, a próxima atividade e o histórico resumido ficam em `IA/PROJETO.md`.
3. O estado detalhado de cada trabalho fica em `IA/tarefas/`, quando o protocolo estiver definido.
4. Novas regras devem ter fonte principal única; outros documentos apenas a referenciam.
5. Um agente só declara conclusão quando houver evidências proporcionais ao risco.
6. O método cresce conforme os experimentos demonstram necessidade, evitando burocracia ornamental.
7. Regras do produto pertencem a `docs/`, não aos contratos universais da metodologia.
8. Toda mudança do método deve considerar compatibilidade, risco, custo de contexto e possibilidade de reversão.
9. **Consolidação evolutiva:** documentos exploratórios podem ser fundidos, substituídos, reescritos ou retirados da estrutura ativa conforme o método amadurece. Reduzir duplicação, ambiguidade e custo de leitura sem perder autoridade, rastreabilidade, testes e segurança. Preservar histórico Git, referências ou mapa de migração e testar cenários da versão anterior contra a consolidada; quantidade de arquivos ou linhas não mede qualidade.
10. **Transporte humano no experimento:** publicar ordem no Git e apresentar referência curta ao humano; AGT-001 não automatiza encaminhamento, execução ou consumo de logs por iniciativa própria. Autorização de operação depende de decisão humana validada e específica; ver COM-002.

## Estado vigente e próxima etapa

Este documento descreve **ordem e escopo de marcos**, não o andamento atual. A **única fonte de estado e próxima etapa vigente** é [`IA/PROJETO.md`](PROJETO.md). O texto anterior de próximo marco (concluir M0 e iniciar M1) foi substituído por esta referência, sem alterar a existência de etapas já executadas.

**Alocação harmonizada:** M3 abrange COM-001/COM-002, contratos de comunicação, protocolo de tarefas e handoff humano-mediado; M5 fica reservado à coordenação multiagente concorrente, resolução de dependências e conflitos de alterações. Transferir uma tarefa isolada entre sessões não equivale a coordenar múltiplas execuções simultâneas.

> Este arquivo é planejamento metodológico. Não é o roadmap técnico da aplicação, que ficará em `docs/ROADMAP.md`.
