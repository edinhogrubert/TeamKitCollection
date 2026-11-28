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

Este documento é a fonte normativa do contrato HTTP/JSON; OpenAPI verifica aderência da implementação. A eventual organização de recursos de negócio sob `/api/v1/` (upstream `/v1/`) é proposta futura, não endpoint aprovado. Modelos, autenticação e regras de negócio exigem definição própria. O laboratório continua sem publicação à internet.
