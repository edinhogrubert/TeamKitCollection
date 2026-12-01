# Contrato inicial da API

`GET /health` não requer corpo nem autenticação no laboratório, e **não** deve ser publicado na internet durante este corte.

- HTTP 200: `{"status":"ok","database":"up"}` após `SELECT 1`.
- HTTP 503: `{"status":"unhealthy","database":"down","error":"DB_UNAVAILABLE"}` quando configuração, conexão ou consulta falhar.

Timeout de conexão de 3 s e timeout SQL de 3000 ms. Não retornar DSN, senha, SQL, stack trace ou detalhes internos ao cliente. Verificação não modifica dados. O `200` prova somente que a API conseguiu completar a consulta naquele instante.


## Interface web — direção de integração aprovada, proxy ainda não implantado

O contrato upstream `GET /health` acima permanece inalterado. Na futura implantação de mesma origem, o navegador usará `GET /api/health`; o proxy removerá exatamente um prefixo `/api` e encaminhará para `GET /health` no FastAPI. Não aplicar fallback SPA a `/api` ou `/api/*`, nem interceptar os erros contratuais. Preservar status HTTP, Content-Type JSON e corpo do upstream. Nenhuma nova rota FastAPI é criada por esta decisão.

Para o cliente, validar status e estrutura completa do JSON antes de interpretar saúde. Estados previstos:
- HTTP 200 com o payload contratual: consulta bem-sucedida naquele instante, não garantia de saúde integral.
- HTTP 503 com o payload contratual DB_UNAVAILABLE: verificação de banco falhou por configuração, conexão ou consulta; não prova que o servidor PostgreSQL esteja parado.
- HTTP 502/504, 503 não contratual e demais erros HTTP: falha da comunicação/serviço ou resposta inesperada, sem inferir causa exata.
- Falha de rede, timeout no cliente e resposta inválida: categorias próprias; não renderizar HTML bruto nem detalhes internos.

A interface deve representar carregamento/erro e permitir nova tentativa manual ou limitada, sem polling agressivo. Dados simulados devem respeitar estes mesmos estados, mas não constituem prova de integração. Limites de conexão e SQL acima são distintos, não SLA nem limite global da requisição.

Este documento é a fonte normativa do contrato HTTP/JSON; OpenAPI verifica aderência da implementação. A eventual organização de recursos de negócio sob `/api/v1/` (upstream `/v1/`) passa a incluir apenas o catálogo mínimo de camisas descrito abaixo. O laboratório continua sem autenticação e sem publicação à internet (inadequado para produção).

---

## Catálogo mínimo de camisas (`/v1/camisas`) — TKC-0026 Fase A

> **Aviso:** endpoints sem autenticação neste corte; uso estritamente local no laboratório, inadequado para produção.

### Campos do registro
- `equipe`: `string` obrigatória (`1–120` caracteres após `trim`).
- `temporada`: `string` obrigatória (`1–24` caracteres após `trim`, ex.: `2025` ou `2025/26`).
- `modelo`: `string` obrigatória (`1–80` caracteres após `trim`, ex.: `titular`, `reserva`, `especial`).
- `conservacao`: `string` obrigatória, enum exato `nova | excelente | boa | regular`.
- `id`: inteiro gerado pelo banco (somente leitura).
- `created_at`: timestamp ISO-8601 com fuso gerado pelo banco (somente leitura).
- `tem_foto`: booleano calculado no banco indicando se a camisa possui foto associada (somente leitura).

### Endpoints
- **Upstream `POST /v1/camisas`** (navegador mesma origem: `POST /api/v1/camisas`):
  - Corpo JSON com exatamente os quatro campos (`equipe`, `temporada`, `modelo`, `conservacao`). Campos desconhecidos e entradas inválidas retornam `HTTP 422` JSON estruturado, sem detalhes internos.
  - Sucesso: `HTTP 201 application/json` com o registro completo (`id`, `equipe`, `temporada`, `modelo`, `conservacao`, `created_at`).
- **Upstream `GET /v1/camisas`** (navegador mesma origem: `GET /api/v1/camisas?q=...&conservacao=...&foto=...&ordem=...&limit=...&offset=...`):
  - `q` opcional: busca no banco por substring literal case-insensitive em `equipe`, `temporada` ou `modelo` (caracteres `%`, `_` e `\` tratados literalmente, não como curingas). `q` somente com espaços equivale a filtro ausente; máximo de `80` caracteres após `trim` (`HTTP 422` se exceder).
  - `conservacao` opcional: exatamente `nova`, `excelente`, `boa` ou `regular` (omissão = todas; outro valor retorna `HTTP 422`).
  - `foto` opcional: `com` ou `sem` (omissão = todas; outro valor retorna `HTTP 422`). Calculado no PostgreSQL via `camisa_fotos` (pré-requisito: migração `002_camisa_fotos.sql`; se ausente, `GET` sem `foto` preserva compatibilidade com `tem_foto=false` e `GET` com `foto` retorna erro controlado `HTTP 503`).
  - `ordem` opcional: `recentes` (`id DESC`, padrão), `antigas` (`id ASC`) ou `equipe_az` (`lower(equipe) ASC, id DESC`). Outro valor retorna `HTTP 422`.
  - `limit` opcional: inteiro `1..100` (padrão `100`; fora do intervalo ou não inteiro retorna `HTTP 422`).
  - `offset` opcional: inteiro `>= 0` (padrão `0`; negativo ou não inteiro retorna `HTTP 422`).
  - Todos os filtros são combinados por `AND` e ordenados no PostgreSQL **antes da paginação (`LIMIT`/`OFFSET`)**, alcançando todo o acervo além dos primeiros `100` registros.
  - Sucesso: `HTTP 200 application/json` com `{"items": [...], "total": N, "limit": L, "offset": O}` (cada item inclui `tem_foto`; `total` é a contagem filtrada total no banco). Lista vazia `{"items": [], "total": ..., "limit": ..., "offset": ...}` é válida.
- **Upstream `PUT /v1/camisas/{id}`** (navegador mesma origem: `PUT /api/v1/camisas/{id}`):
  - Substituição dos quatro campos obrigatórios (`equipe`, `temporada`, `modelo`, `conservacao`) com mesmas restrições e `extra="forbid"` do cadastro.
  - Sucesso: `HTTP 200 application/json` com o registro atualizado, preservando `id` e `created_at`.
  - `id` inválido ou payload inválido: `HTTP 422` estruturado; `id` inexistente: `HTTP 404` JSON `{"error": "NOT_FOUND"}`.
- **Upstream `DELETE /v1/camisas/{id}`** (navegador mesma origem: `DELETE /api/v1/camisas/{id}`):
  - Exclusão individual e definitiva (sem exclusão em massa).
  - Sucesso: `HTTP 204` sem corpo; `id` inválido: `HTTP 422`; `id` inexistente: `HTTP 404` JSON `{"error": "NOT_FOUND"}`.
- **Indisponibilidade de banco (`GET`/`POST`/`PUT`/`DELETE`):** `HTTP 503 application/json` com `{"error": "DB_UNAVAILABLE", "message": "Banco de dados indisponível"}`, sem senha, DSN, SQL, stack trace ou identificação do host.
- **Rotas `/api` desconhecidas:** devem retornar `HTTP 404` JSON, nunca HTML da SPA.

### Migração SQL (`src/backend/migrations/001_camisas.sql` e `002_camisa_fotos.sql`)
Migrações aditivas e idempotentes (`CREATE TABLE IF NOT EXISTS ...`). Aplicar no PostgreSQL de laboratório sem destruir dados/volumes existentes, na ordem:
```bash
psql -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB" -f src/backend/migrations/001_camisas.sql
psql -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB" -f src/backend/migrations/002_camisa_fotos.sql
```

---

## Fotografia por camisa (`/v1/camisas/{id}/foto`) — TKC-0028 Fase A

> **Aviso:** armazenamento binário (`BYTEA`) em PostgreSQL local sem autenticação; uso estritamente local no laboratório, inadequado para produção.

- **Formatos aceitos:** exclusivamente `image/jpeg` e `image/png` em corpo binário raw (sem `multipart/form-data`), tamanho mínimo `> 0` e máximo **2 MiB (`2.097.152` bytes)** validado em fluxo, com conferência de assinatura binária real (proibidos SVG, HTML, GIF ou assinatura incompatível com `Content-Type`).
- **Upstream `PUT /v1/camisas/{id}/foto`** (navegador: `PUT /api/v1/camisas/{id}/foto`):
  - Sucesso: `HTTP 200` JSON `{"camisa_id": N, "content_type": "image/jpeg|image/png", "bytes": N}`.
  - Erros: `422` (`id` inválido), `404` (`{"error": "NOT_FOUND"}` se camisa inexistente), `413` (`PAYLOAD_TOO_LARGE` se exceder 2 MiB), `415` (`UNSUPPORTED_MEDIA_TYPE` se formato/assinatura inválidos ou corpo vazio), `503` (`error=DB_UNAVAILABLE`).
- **Upstream `GET /v1/camisas/{id}/foto`** (navegador: `GET /api/v1/camisas/{id}/foto`):
  - Sucesso: `HTTP 200` com bytes da imagem, `Content-Type` (`image/jpeg` ou `image/png`), `X-Content-Type-Options: nosniff` e `Cache-Control: no-store`.
  - Erros: `422` (`id` inválido), `404` (`{"error": "NOT_FOUND"}` se sem foto ou camisa inexistente), `503` (`error=DB_UNAVAILABLE`).
- **Upstream `DELETE /v1/camisas/{id}/foto`** (navegador: `DELETE /api/v1/camisas/{id}/foto`):
  - Sucesso: `HTTP 204` sem corpo, mantendo o registro da camisa.
  - Erros: `422` (`id` inválido), `404` (`{"error": "NOT_FOUND"}` se sem foto ou camisa inexistente), `503` (`error=DB_UNAVAILABLE`).
