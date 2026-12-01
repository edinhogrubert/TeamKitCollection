# Infraestrutura da release TeamKitCollection

## Escopo

A release 1.0.0-rc é uma implantação privada em uma única VM Ubuntu 24.04 LTS amd64. Não há cloud obrigatória, serviço pago, runtime de IA, cluster, balanceador externo ou publicação na internet. A VM é operada exclusivamente por HUMAN-001.

## Requisitos do host

| Recurso | Instalação/build | Runtime esperado |
|---|---:|---:|
| CPU | mínimo 2 vCPU | limites somados de 2,25 CPU |
| RAM | mínimo 3,5 GiB | limites somados de 1,64 GiB |
| Disco livre | mínimo 10 GiB | depende do catálogo, fotos e backups |
| SO | Ubuntu 24.04 LTS | amd64/x86_64 |
| Docker | Engine 27+ | Compose plugin 2.24+ |

O preflight para antes de qualquer implantação se SO, arquitetura, recursos, porta, Docker, Compose, manifesto, hashes ou permissões forem incompatíveis. Uma instalação Docker existente nunca é atualizada automaticamente.

## Componentes

`infra/docker/docker-compose.release.yml` cria recursos exclusivos do projeto `teamkitcollection-release`:

- `gateway`: imagem Nginx não-root com frontend Vite compilado; único binding host em `127.0.0.1:4173`.
- `backend`: FastAPI não-root, sem porta publicada; conecta-se somente ao PostgreSQL.
- `postgres`: PostgreSQL 16.16, sem porta publicada, com volume nomeado próprio.
- `migrate`: serviço efêmero e restrito para aplicar as migrações 001/002.
- redes internas `edge` e `data`; o backend participa das duas e o banco somente de `data`.

O frontend e o gateway usam um único container final. Node/npm existem apenas no estágio de build e não permanecem no runtime.

## Imagens e toolchains fixados

| Uso | Referência linux/amd64 |
|---|---|
| Backend | `python:3.12-slim@sha256:5b5fe805d367f8f5a359ded6ab2652b7f9a206453ee6ee789c0045ba6ec15016` |
| Build frontend | `node:22.12.0-bookworm-slim@sha256:cc993f948cbd77c7cdfa0a9cc5b05e9ec9554c6ecf8cf98b90a2012156a4b998` |
| Gateway | `nginx:1.28.0-alpine@sha256:09ab424a8c788f8d0fe3a64429f6d19dfa526885c8609b748d0943a75dcb9f8c` |
| Banco/migração | `postgres:16.16-bookworm@sha256:d755a91aff87574a57060f86ecc0d55f83ccb51ceec6ecf904c1210d018d998` |

Os digests Node/Nginx/PostgreSQL foram consultados como metadados públicos oficiais do Docker Hub em 2026-11-30. `requirements.txt` usa hashes por pacote e `package-lock.json` fixa o grafo npm. As imagens derivadas locais recebem tag formada pelos 12 primeiros caracteres da revisão integral da release; seus IDs efetivos devem ser registrados na homologação. Não se promete build byte-idêntico entre engines diferentes.

Origens/licenças documentadas: Python/PSF, Node.js/MIT, Nginx/2-clause BSD, PostgreSQL/PostgreSQL License, pacotes Python conforme metadados PyPI fixados e pacotes npm conforme `package-lock.json`. A revisão de advisories/CVEs da data de homologação permanece gate de P07/P08; nenhum estado “sem vulnerabilidades” é alegado por esta documentação.

## Rede e gateway

O gateway remove exatamente um prefixo `/api` para as rotas autorizadas:

- `/api/health` → `/health`;
- `/api/v1/camisas` → `/v1/camisas`;
- `/api/v1/camisas/{id}` → `/v1/camisas/{id}`;
- `/api/v1/camisas/{id}/foto` → `/v1/camisas/{id}/foto`.

Método, query string, corpo, status e `Content-Type` são preservados. Rotas `/api` desconhecidas retornam JSON 404 e nunca caem no fallback SPA. 413, 502 e 504 possuem JSON controlado. O corpo bruto de fotografia é limitado a 2 MiB. Não há CORS amplo, proxy de `/docs` ou porta host para API/PG.

O acesso remoto padrão é túnel SSH humano para o loopback. Abrir porta em LAN/internet, alterar firewall ou adicionar autenticação não faz parte desta release e exige decisão própria.

## Persistência, configuração e migrações

O volume `pg_data` não possui nome global explícito: o Compose o prefixa com o projeto, impedindo adoção acidental de volumes de laboratório. `down -v` e remoção de volume não fazem parte de nenhum procedimento.

`install.sh` cria `~/.local/share/teamkitcollection-release/config/release.env` com modo 0600 e `umask 077`. A senha é gerada uma vez com 256 bits de `/dev/urandom`, nunca impressa e nunca regenerada em reexecução. Somente o arquivo exemplo sem segredo é versionado.

`migrate.sh` aplica 001 e 002 dentro de transação com advisory lock e `ON_ERROR_STOP=1`, depois confirma tabelas, colunas e sequência. O backend só fica healthy quando banco, tabelas 001/002 e `/health` estão prontos; o gateway depende desse healthcheck.

## Restrições de containers

- gateway e backend: usuário não-root, filesystem somente leitura, tmpfs limitado, capabilities removidas, `no-new-privileges`, limites de CPU/RAM/PIDs;
- migração: usuário 999, somente leitura, sem capabilities e execução efêmera;
- PostgreSQL: sem binding host, volume exclusivo, limites de recursos e `no-new-privileges`; mantém o entrypoint oficial necessário à inicialização segura do volume.

As redes de runtime são internas. Aquisição externa ocorre apenas no bootstrap/build humano autorizado para GitHub, Docker oficial, Docker Hub, PyPI e npm conforme locks/digests.

## Integridade e separação dos laboratórios

`release-manifest.json` fixa a base de aplicação, imagens, toolchains e SHA-256 de arquivos críticos sem incluir o próprio manifesto. O SHA-256 do manifesto e do instalador são âncoras externas publicadas depois do commit do pacote. O instalador exige revisão Git integral e ambos os hashes; nunca usa `main` ou `latest`.

O Compose de laboratório, sockets rootless, contas AGT-003/AGT-004, redes `tkc-lab-net` e volumes anteriores não são referenciados. A release falha diante de diretório/projeto incompatível e não adota recursos alheios.
