# TeamKitCollection

Catálogo privado de camisas esportivas com React/TypeScript, FastAPI e PostgreSQL. A release 1.0.0-rc reúne cadastro, listagem paginada, pesquisa, filtros, ordenação, edição, exclusão e uma fotografia JPEG/PNG por camisa.

## Arquitetura da release

O navegador acessa um gateway Nginx em `127.0.0.1:4173`. O gateway serve o frontend compilado e encaminha `/api` para o FastAPI. API e PostgreSQL permanecem somente nas redes internas do Compose; a porta 5432 não é publicada.

```text
navegador -> 127.0.0.1:4173/gateway -> backend:8000 -> postgres:5432
```

O produto não possui autenticação neste corte. Não publique a porta 4173 na LAN ou internet. Para acessar uma VM, o operador humano usa túnel SSH autenticado:

```bash
ssh -N -L 4173:127.0.0.1:4173 usuario@vm
```

## Alvo e recursos

- Ubuntu 24.04 LTS amd64.
- 2 CPUs, 3,5 GiB de RAM e 10 GiB livres para build/instalação.
- Docker Engine 27+ e Docker Compose 2.24+.
- `curl`, `tar`, `jq`, `sha256sum`, `ss` e utilitários GNU básicos.
- Custo adicional obrigatório: R$ 0,00.

O instalador pode preparar Docker/Compose pela origem oficial somente quando HUMAN-001 receber autorização operacional P08 e usar explicitamente `--bootstrap-docker`. Ele não adiciona usuário ao grupo `docker`, não altera firewall e recusa atualização silenciosa de uma instalação Docker existente.

## Instalação fixada

Use exclusivamente os três valores publicados após a revisão do pacote: `RELEASE_COMMIT` integral, `INSTALLER_SHA256` e `MANIFEST_SHA256`. Não use `main`, tag móvel ou valores de exemplo.

```bash
curl -fsSL "https://raw.githubusercontent.com/edinhogrubert/TeamKitCollection/${RELEASE_COMMIT}/install.sh" -o /tmp/tkc-install.sh
curl -fsSL "https://raw.githubusercontent.com/edinhogrubert/TeamKitCollection/${RELEASE_COMMIT}/infra/docker/release-manifest.json" -o /tmp/tkc-release-manifest.json
printf '%s  %s\n' "$INSTALLER_SHA256" /tmp/tkc-install.sh | sha256sum -c -
printf '%s  %s\n' "$MANIFEST_SHA256" /tmp/tkc-release-manifest.json | sha256sum -c -
bash /tmp/tkc-install.sh install \
  --release-ref "$RELEASE_COMMIT" \
  --manifest /tmp/tkc-release-manifest.json \
  --installer-sha256 "$INSTALLER_SHA256" \
  --manifest-sha256 "$MANIFEST_SHA256" \
  --accept-zero-cost
```

Em VM limpa sem Docker, acrescente `--bootstrap-docker` somente sob a autorização operacional específica. O instalador baixa as fontes da mesma revisão integral, confere o manifesto e todos os arquivos críticos, cria configuração 0600 fora do Git, aplica migrações 001/002 e só promove a release após readiness real.

Diretório padrão: `~/.local/share/teamkitcollection-release`. Dados PostgreSQL ficam em volume próprio do projeto `teamkitcollection-release`; laboratórios anteriores não são adotados ou removidos.

## Operação

```bash
bash ~/.local/share/teamkitcollection-release/current/install.sh status
bash ~/.local/share/teamkitcollection-release/current/install.sh logs
bash ~/.local/share/teamkitcollection-release/current/install.sh stop
bash ~/.local/share/teamkitcollection-release/current/install.sh start
bash ~/.local/share/teamkitcollection-release/current/install.sh restart
bash ~/.local/share/teamkitcollection-release/current/install.sh verify
```

Esses comandos nunca usam `down -v`. `stop` preserva containers, configuração e volume. Após reboot, `restart: unless-stopped` retoma os serviços; o operador deve confirmar com `status`.

## Verificação funcional sintética

Readiness é somente leitura. A prova funcional exige confirmação e cria 105 registros com prefixo exclusivo, removendo somente esses registros ao terminar:

```bash
scripts/release/verify.sh functional \
  --env-file ~/.local/share/teamkitcollection-release/config/release.env \
  --confirm-synthetic TESTAR
```

Se Docker só estiver acessível via sudo, acrescente `--docker-sudo`. O script cobre CRUD, validação 422, paginação acima de 100, filtros/ordenação, foto PNG, rejeição 415/413, preservação da foto anterior, estado vazio e bindings.

## Backup e restauração

O destino de backup deve estar fora da VM/volume original e sob controle do operador. A política recomendada é semanal, retenção de quatro cópias verificadas:

```bash
scripts/release/backup.sh \
  --env-file ~/.local/share/teamkitcollection-release/config/release.env \
  --destination /mnt/backup-externo/teamkitcollection \
  --confirm-external DESTINO_EXTERNO \
  --retention-count 4
```

O restore recusa sobrescrita e exige projeto, porta e diretório novos:

```bash
scripts/release/restore.sh \
  --backup /mnt/backup-externo/teamkitcollection/ARQUIVO.dump \
  --target-root /srv/teamkitcollection-restore-ensaio \
  --target-project teamkitcollection-restore-ensaio \
  --target-port 4273 \
  --confirm RESTAURAR
```

Consulte [infraestrutura](docs/infraestrutura.md), [operação](docs/operacao.md), [testes](docs/testes.md) e [contratos HTTP](docs/contratos-api.md). A homologação em VM, reboot e restore continuam sendo ações exclusivas de HUMAN-001 após revisão independente P07 e autorização P08.

## Laboratórios históricos

`docker-compose.lab.yml`, scripts rootless e o preview Vite permanecem disponíveis apenas como histórico de desenvolvimento. Eles não fazem parte da release, não compartilham volume/configuração e não devem ser executados como procedimento de instalação.
