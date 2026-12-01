# Testes e homologação da release

## Separação das evidências

- P06-IMP: implementação e verificações estáticas realmente disponíveis ao AGT-003; não executa Docker/VM.
- P07: AGT-002 revisa artefatos, integridade, procedimento, contratos e limitações antes de qualquer operação.
- P08: HUMAN-001 executa instalação, reboot, teste funcional e recuperação em VM autorizada.

Nenhum RF/RNF/TA é aceito apenas porque o comando está documentado.

## Verificações estáticas do pacote

Executar sem Docker, rede ou aquisição:

```bash
bash -n install.sh scripts/release/migrate.sh scripts/release/backup.sh scripts/release/restore.sh scripts/release/verify.sh
jq -e . infra/docker/release-manifest.json >/dev/null
git diff --check
```

P07 deve ainda conferir:

- somente os caminhos autorizados foram modificados;
- imagens estão fixadas por digest e não há `latest`;
- Compose publica somente `127.0.0.1:4173`;
- backend/PostgreSQL não possuem `ports`;
- frontend usa `npm ci --ignore-scripts`, build production e guard anti-mock;
- `/api` desconhecida não usa fallback SPA;
- não existem segredos versionados, `down -v`, remoção de volume ou acesso a laboratórios;
- manifesto não inclui o próprio hash nem referencia `main`;
- instalador e manifesto da revisão do pacote têm SHA-256 externo registrado.

## Readiness após instalação

```bash
TKC_ROOT="$HOME/.local/share/teamkitcollection-release"
"$TKC_ROOT/current/scripts/release/verify.sh" readiness \
  --env-file "$TKC_ROOT/config/release.env"
```

Aceitação:

1. `/api/health` retorna HTTP 200 e JSON `{"status":"ok","database":"up"}`;
2. tabelas `camisas` e `camisa_fotos` existem;
3. somente gateway está publicado e exatamente no loopback configurado;
4. API/PG não possuem binding host;
5. rota `/api` desconhecida retorna JSON 404.

Acrescentar `--docker-sudo` quando aplicável. Registrar RC, revisão, Docker/Compose e saída sanitizada.

## Prova funcional sintética

```bash
"$TKC_ROOT/current/scripts/release/verify.sh" functional \
  --env-file "$TKC_ROOT/config/release.env" \
  --confirm-synthetic TESTAR
```

O teste cria 105 registros com prefixo único e remove somente IDs registrados por ele. Critérios:

- cadastro 201 e validação inválida 422;
- primeira página com 100 itens e segunda com 5;
- pesquisa, conservação e ordenação combinadas;
- edição preservando ID;
- PNG genuíno enviado/recuperado;
- JPEG inválido rejeitado 415 sem substituir foto anterior;
- corpo acima de 2 MiB rejeitado 413;
- remoção de foto 204 e estado vazio;
- limpeza final com total zero para o prefixo sintético.

Falha interrompe o teste e o trap tenta remover apenas os IDs sintéticos já registrados. Nunca usar nome/prefixo de camisa preexistente.

## Teste visual

Após o teste HTTP:

1. abrir `http://127.0.0.1:4173` pelo loopback/túnel;
2. viewport desktop 1280 px e móvel 360–390 px;
3. confirmar entrada, catálogo, paginação, formulário, filtros, ordenação, foto e painel de saúde;
4. cadastrar, editar, cancelar, fotografar e excluir somente registro sintético próprio;
5. atualizar com F5 e confirmar persistência;
6. testar estado vazio com filtro sem correspondência;
7. confirmar ausência de overflow impeditivo e mensagens compreensíveis.

Registrar capturas sem dados pessoais ou segredos.

## Reexecução e reboot

TA-08/TA-09:

1. registrar contagens e hashes de fotos antes;
2. reexecutar o mesmo instalador/revisão e confirmar preservação de configuração/volume;
3. executar reboot da VM exclusivamente por HUMAN-001;
4. aguardar serviços, executar `status` e `verify readiness`;
5. atualizar navegador e comparar registros/fotos;
6. confirmar `restart: unless-stopped` e ausência de nova senha/volume.

## Falha controlada e recuperação

Em janela autorizada, parar somente o container backend ou PostgreSQL do projeto de homologação e confirmar 502/503 controlado; restaurar o serviço e confirmar 200. Não desconectar redes/volumes alheios, não alterar firewall e não usar dados reais. Registrar o comando exato e o RC. A operação não é automática no `verify.sh`.

## Backup e restore

TA-10–12:

1. executar backup para destino externo confirmado;
2. verificar manifesto e SHA-256 do dump;
3. criar segunda VM ou equivalente isolado do disco original;
4. executar restore em projeto/diretório/porta novos;
5. comparar contagens, IDs, campos, SHA-256 das fotos e sequência;
6. abrir UI restaurada e executar registro sintético novo;
7. preservar origem e ambiente restaurado até revisão.

O restore deve falhar antes de escrever se o SHA divergir, alvo existir, projeto for o principal ou schema já estiver presente.

## Matriz TA-01–12

| TA | Evidência humana requerida |
|---|---|
| 01 | instalação única em VM limpa, RC e revisão |
| 02 | UI + health real pelo acesso privado |
| 03 | cadastro válido e inválido |
| 04 | foto adicionar/ver/substituir/remover e inválida |
| 05 | pesquisa/filtros/ordenação/paginação >100/estado vazio |
| 06 | edição e cancelamento preservando identidade |
| 07 | exclusão sintética e cascata sem tocar dados alheios |
| 08 | reboot e persistência |
| 09 | reexecução idempotente |
| 10 | backup externo verificável, sem segredo |
| 11 | mesma release em destino independente |
| 12 | restore, hashes, sequência e UI |

Resultados devem distinguir PASSOU, FALHOU e NÃO EXECUTADO; compilação ou análise estática não substitui a prova correspondente.
