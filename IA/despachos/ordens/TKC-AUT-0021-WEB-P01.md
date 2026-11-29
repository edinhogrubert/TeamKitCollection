# TKC-AUT-0021-WEB-P01 — Primeira página visível do TeamKitCollection

**Autoria/coordenação:** AGT-001 IV. **Decisão de prioridade:** HUMAN-001 — RT-001 encerrada (`#TRUE`), desenvolvimento contínuo e próximo marco obrigatório: página «Bem-vindo ao TeamKitCollection» funcionando no navegador.  
**Base de preparação:** `391c1d6d6eb4ac83b7226416a7d01e4fae4483bd` em `origin/main`. **Estado desta ordem:** proposta operacional versionada, aguardando encaminhamento humano com referência e `#TRUE`; publicação **não** demonstra recebimento nem concede permissão de execução por si.
**Tarefa existente:** `TKC-0021`, sem criar nova tarefa. **Custo:** R$ 0,00. **Ambiente:** laboratórios de desenvolvimento locais, sem Oracle Cloud ou VM; sem produção, credenciais reais, deploy público ou alteração do host além dos controles já aprovados.

## Critério único de sucesso

HUMAN-001 abre no navegador da própria máquina uma URL local verificável e vê uma página responsiva com o texto exato **“Bem-vindo ao TeamKitCollection”**. A página deve sobreviver à atualização do navegador. A entrega inclui uma forma simples, reproduzível e versionada de inicializar/parar o serviço. **Não declarar entregue apenas porque o código existe ou `npm build` passou.**

O backend e seu lock não bloqueiam esta primeira página. Integração `/api/health` com FastAPI/PostgreSQL é o incremento seguinte; o painel existente pode continuar presente, sinalizando claramente ausência de API se não estiver conectada, sem simular disponibilidade real.

## Fase A — AGT-005: interface primeiro, sem reconstrução

**Executor:** AGT-005 — Frontend/UX. **Ordem de execução:** primeiro publicar Fase A; AGT-003 pode sondar o toolchain em paralelo em leitura, mas só integra o resultado após Fase A.

**Escopo de código exclusivo:** `src/frontend/src/App.tsx`, `src/frontend/src/index.css`, `src/frontend/index.html`; manter os demais componentes, contratos HTTP, mocks DEV e acessibilidade existentes. **Registro:** `IA/tarefas/TKC-0021.md` (apêndice próprio, sem apagar histórico) e **somente** a linha `TKC-0021` em `IA/tarefas/indice.md`, no seu ciclo, se confirmar claim e posse; publicar primeiro, encerrar posse antes de o AGT-003 alterar esses registros.

1. Reusar o frontend React/TypeScript existente. Transformar a entrada da aplicação em uma página clara de boas-vindas com título exato, uma descrição curta do projeto e caminho para o painel de estado já desenvolvido.
2. Garantir experiência básica em desktop e tela pequena, teclado, contraste e estados de erro; sem bibliotecas, serviços pagos, CDN, API de IA ou alterações de dependências.
3. Publicar commit e diff restritos ao escopo. Se puder fazer preview real no ambiente próprio, registrar exatamente o que testou; **não** atribuir a preview resultados de build/deploy independentes.
4. Entregar a AGT-001 IV apenas SHA, caminhos e evidência disponível; não iniciar uma rodada documental de pesquisa ou redesenhar toda a interface.

**Fase A está pronta quando:** o código de boas-vindas foi publicado e verificado no Git, sem romper o painel existente. Não é ainda aceite visual de HUMAN-001.

## Fase B — AGT-003: abrir a página real no navegador

**Executor:** AGT-003 — DevOps/SRE. **Iniciar integração após commit Fase A**, sempre atualizando o HEAD e reconciliando eventuais mudanças concorrentes.

**Escopo de código exclusivo:** `src/frontend/package-lock.json`, `src/frontend/package.json` e `src/frontend/vite.config.ts` **somente se houver necessidade técnica comprovada**, e um inicializador de uso local em `scripts/dev/teamkit-web-lab.sh` (novo, sem alterar `sandboxCompleto.sh` por conveniência). **Registro:** apêndice do próprio ciclo de `IA/tarefas/TKC-0021.md` e sua linha no índice, **somente depois de encerrada a posse da Fase A**. Relato técnico de execução opcional e curto em `IA/despachos/retornos/TKC-RET-0021-WEB-P01.md`.

1. Reusar o laboratório rootless já comprovado do AGT-003 ou runner com isolamento equivalente já autorizado. Não exigir que HUMAN-001 instale Node ou execute builds. Preferir Node isolado em contêiner rootless; não alterar Python/Docker rootful do host.
2. Resolver o lock real sem inventar hashes ou resultados. Executar `npm ci`, `npm run typecheck`, `npm run build` e um teste de execução local da página. Corrigir apenas problemas reais no escopo permitido.
3. Servir a página em loopback da máquina de desenvolvimento, idealmente `http://127.0.0.1:4173/`, desde que a porta esteja livre. Não expor em `0.0.0.0` nem na internet. Se houver limitação de acesso entre sessões, usar o mecanismo local tecnicamente disponível sem pedir que HUMAN-001 opere o laboratório.
4. Comprovar por HTTP e, se a sessão permitir, por navegador real ou headless: título e texto de boas-vindas visíveis, recursos JS/CSS carregando, carregamento após F5, viewport pequena. Uma captura de tela real é desejável; se não for possível, declarar claramente e disponibilizar a URL para inspeção humana.
5. Publicar o inicializador reproduzível `start/status/stop` (ou interface igualmente simples). Entregar a HUMAN-001 um **único comando seguro** que obtenha a versão fixada no Git por SHA completo e verifique SHA-256 antes de executar; não pedir colagem de scripts nem passos dispersos. O comando e a URL final devem corresponder ao código testado.
6. Registrar comandos realmente executados, exit codes, commit do frontend, commit do inicializador e evidência de limpeza. Não prometer `PASS` só com inspeção estática. Não tocar no laboratório AGT-004, na VM ou em dados reais.

**Fase B está pronta quando:** página aberta por HTTP local com prova de renderização, inicializador reexecutável, comando fixado e retorno com SHA. Sem QA como bloqueio administrativo da sandbox; registrar riscos para tratamento posterior. Risco concreto e imediato ao host/segredos: conter apenas a operação, avisar AGT-001 IV/HUMAN-001 e decidir em reunião antes de retomar.

## Encerramento e próximo incremento

**AGT-001 IV** relê commits e evidências, verifica que `origin/main` possui a Fase A e a Fase B, e solicita a HUMAN-001 apenas que abra a URL e confira a página. Não lançar implantação de produção. Depois da página visual validada, abrir entrega específica de integração `/api/health` real, sem refazer a infraestrutura.

**Despacho:** HUMAN-001 encaminha `TKC-AUT-0021-WEB-P01 @<SHA-da-publicação> #TRUE` à sessão AGT-005; após a entrega Fase A, à sessão AGT-003, ou encaminha a ambos identificando a ordem sequencial. O GitHub não notifica sessões automaticamente. Prioridade: **produto visível, não novos relatórios**.
