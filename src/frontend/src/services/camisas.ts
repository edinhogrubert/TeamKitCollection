import {
  CAMISAS_ENDPOINT,
  CLIENT_CAMISAS_TIMEOUT_MS,
  CONSERVACAO_VALUES,
  DEFAULT_CATALOG_FILTERS,
  FOTO_FILTRO_VALUES,
  MAX_PAGE_LIMIT,
  MIN_PAGE_LIMIT,
  ORDEM_CATALOGO_VALUES,
  SEARCH_QUERY_MAX_LENGTH,
  type CamisaCreatePayload,
  type CamisaFormDraft,
  type CamisaItem,
  type CamisaListPage,
  type CamisaUpdatePayload,
  type CamisaValidationErrors,
  type CamisasServiceResponse,
  type CatalogFilters,
  type Conservacao,
  type FotoFiltro,
  type OrdemCatalogo,
} from '../types/camisas';

const EQUIPE_MAX_LENGTH = 120;
const TEMPORADA_MAX_LENGTH = 24;
const MODELO_MAX_LENGTH = 80;

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function isConservacao(value: unknown): value is Conservacao {
  return (
    typeof value === 'string' &&
    (CONSERVACAO_VALUES as ReadonlyArray<string>).includes(value)
  );
}

export function isFotoFiltro(value: unknown): value is FotoFiltro {
  return (
    typeof value === 'string' &&
    (FOTO_FILTRO_VALUES as ReadonlyArray<string>).includes(value)
  );
}

export function isOrdemCatalogo(value: unknown): value is OrdemCatalogo {
  return (
    typeof value === 'string' &&
    (ORDEM_CATALOGO_VALUES as ReadonlyArray<string>).includes(value)
  );
}

function isJsonContentType(contentTypeHeader: string | null): boolean {
  if (!contentTypeHeader) {
    return false;
  }
  const mediaType = contentTypeHeader.split(';', 1)[0]?.trim().toLowerCase();
  return (
    mediaType === 'application/json' ||
    (mediaType !== undefined && mediaType.endsWith('+json'))
  );
}

function createAbortError(): DOMException {
  return new DOMException('A operação foi cancelada pelo usuário.', 'AbortError');
}

function isValidCamisaId(camisaId: number): boolean {
  return Number.isInteger(camisaId) && camisaId >= 1;
}

function parseCamisaItem(value: unknown): CamisaItem | null {
  if (!isPlainRecord(value)) {
    return null;
  }

  const { id, equipe, temporada, modelo, conservacao, created_at, tem_foto } =
    value;
  if (
    typeof id !== 'number' ||
    !Number.isInteger(id) ||
    id <= 0 ||
    typeof equipe !== 'string' ||
    equipe.trim().length === 0 ||
    typeof temporada !== 'string' ||
    temporada.trim().length === 0 ||
    typeof modelo !== 'string' ||
    modelo.trim().length === 0 ||
    !isConservacao(conservacao) ||
    typeof created_at !== 'string' ||
    created_at.trim().length === 0
  ) {
    return null;
  }

  return {
    id,
    equipe,
    temporada,
    modelo,
    conservacao,
    created_at,
    tem_foto: typeof tem_foto === 'boolean' ? tem_foto : false,
  };
}

export function parseCamisaListResponse(
  value: unknown,
): CamisaListPage | null {
  if (!isPlainRecord(value) || !Array.isArray(value.items)) {
    return null;
  }

  const { total, limit, offset } = value;
  if (
    typeof total !== 'number' ||
    !Number.isInteger(total) ||
    total < 0 ||
    typeof limit !== 'number' ||
    !Number.isInteger(limit) ||
    limit < MIN_PAGE_LIMIT ||
    limit > MAX_PAGE_LIMIT ||
    typeof offset !== 'number' ||
    !Number.isInteger(offset) ||
    offset < 0
  ) {
    return null;
  }

  const parsed: CamisaItem[] = [];
  for (const rawItem of value.items) {
    const item = parseCamisaItem(rawItem);
    if (!item) {
      return null;
    }
    parsed.push(item);
  }

  if (parsed.length > limit || parsed.length > total) {
    return null;
  }
  if (parsed.length > 0 && offset + parsed.length > total) {
    return null;
  }

  return {
    items: parsed,
    total,
    limit,
    offset,
  };
}

export function getPaginationMetrics(
  total: number,
  limit: number,
  offset: number,
  itemCount: number,
): {
  readonly totalPages: number;
  readonly currentPage: number;
  readonly rangeStart: number;
  readonly rangeEnd: number;
  readonly hasPrev: boolean;
  readonly hasNext: boolean;
} {
  const safeLimit = Math.max(1, limit);
  const totalPages = Math.max(1, Math.ceil(total / safeLimit));
  const currentPage = Math.min(
    totalPages,
    Math.floor(Math.max(0, offset) / safeLimit) + 1,
  );
  const rangeStart = total === 0 || itemCount === 0 ? 0 : offset + 1;
  const rangeEnd = total === 0 || itemCount === 0 ? 0 : offset + itemCount;

  return {
    totalPages,
    currentPage,
    rangeStart,
    rangeEnd,
    hasPrev: offset > 0,
    hasNext: offset + safeLimit < total,
  };
}

export function computeRetreatedOffset(
  total: number,
  limit: number,
): number {
  if (total <= 0) {
    return 0;
  }
  const safeLimit = Math.max(1, limit);
  return Math.max(0, Math.floor((total - 1) / safeLimit) * safeLimit);
}

function isDbUnavailablePayload(value: unknown): boolean {
  if (!isPlainRecord(value)) {
    return false;
  }
  return value.error === 'DB_UNAVAILABLE';
}

function isNotFoundPayload(value: unknown): boolean {
  if (!isPlainRecord(value)) {
    return false;
  }
  return value.error === 'NOT_FOUND';
}

export function formatValidationError(value: unknown): string {
  if (!isPlainRecord(value) || !Array.isArray(value.detail)) {
    return 'Os dados enviados foram recusados pela validação do servidor (HTTP 422).';
  }

  const fieldNames = new Set<string>();
  for (const entry of value.detail) {
    if (!isPlainRecord(entry) || !Array.isArray(entry.loc)) {
      continue;
    }
    const lastPart = entry.loc[entry.loc.length - 1];
    if (
      typeof lastPart === 'string' &&
      (lastPart === 'equipe' ||
        lastPart === 'temporada' ||
        lastPart === 'modelo' ||
        lastPart === 'conservacao' ||
        lastPart === 'foto' ||
        lastPart === 'ordem' ||
        lastPart === 'q' ||
        lastPart === 'limit' ||
        lastPart === 'offset' ||
        lastPart === 'camisa_id')
    ) {
      fieldNames.add(lastPart);
    }
  }

  if (fieldNames.size === 0) {
    return 'A API rejeitou os dados informados (HTTP 422). Confira os campos e tente novamente.';
  }

  return `A API rejeitou os dados informados (HTTP 422): ${Array.from(fieldNames).join(', ')}.`;
}

export function validateSearchQuery(
  rawQuery: string,
):
  | { readonly valid: true; readonly query: string }
  | { readonly valid: false; readonly message: string } {
  const trimmed = rawQuery.trim();
  if (trimmed.length > SEARCH_QUERY_MAX_LENGTH) {
    return {
      valid: false,
      message: `O termo de pesquisa deve ter no máximo ${SEARCH_QUERY_MAX_LENGTH} caracteres.`,
    };
  }
  return { valid: true, query: trimmed };
}

export function validateCatalogFilters(
  draft: CatalogFilters,
):
  | { readonly valid: true; readonly filters: CatalogFilters }
  | { readonly valid: false; readonly message: string } {
  const queryCheck = validateSearchQuery(draft.query);
  if (!queryCheck.valid) {
    return { valid: false, message: queryCheck.message };
  }
  if (draft.conservacao !== '' && !isConservacao(draft.conservacao)) {
    return {
      valid: false,
      message:
        'Filtro de conservação inválido. Selecione Todas, Nova, Excelente, Boa ou Regular.',
    };
  }
  if (draft.foto !== '' && !isFotoFiltro(draft.foto)) {
    return {
      valid: false,
      message:
        'Filtro de fotografia inválido. Selecione Todas, Com foto ou Sem foto.',
    };
  }
  if (!isOrdemCatalogo(draft.ordem)) {
    return {
      valid: false,
      message:
        'Ordenação inválida. Selecione Mais recentes, Mais antigas ou Equipe (A–Z).',
    };
  }
  if (
    typeof draft.limit !== 'number' ||
    !Number.isInteger(draft.limit) ||
    draft.limit < MIN_PAGE_LIMIT ||
    draft.limit > MAX_PAGE_LIMIT
  ) {
    return {
      valid: false,
      message: `Tamanho de página inválido. Informe um inteiro entre ${MIN_PAGE_LIMIT} e ${MAX_PAGE_LIMIT}.`,
    };
  }
  if (
    typeof draft.offset !== 'number' ||
    !Number.isInteger(draft.offset) ||
    draft.offset < 0
  ) {
    return {
      valid: false,
      message:
        'Deslocamento de página (offset) inválido. Deve ser um inteiro maior ou igual a 0.',
    };
  }
  return {
    valid: true,
    filters: {
      query: queryCheck.query,
      conservacao: draft.conservacao,
      foto: draft.foto,
      ordem: draft.ordem,
      limit: draft.limit,
      offset: draft.offset,
    },
  };
}

export function buildCamisasListUrl(filters?: Partial<CatalogFilters>): string {
  const merged: CatalogFilters = {
    ...DEFAULT_CATALOG_FILTERS,
    ...filters,
  };
  const params = new URLSearchParams();
  const trimmedQuery = merged.query.trim();
  if (trimmedQuery.length > 0) {
    params.set('q', trimmedQuery);
  }
  if (merged.conservacao !== '') {
    params.set('conservacao', merged.conservacao);
  }
  if (merged.foto !== '') {
    params.set('foto', merged.foto);
  }
  if (merged.ordem !== 'recentes') {
    params.set('ordem', merged.ordem);
  }
  params.set('limit', String(merged.limit));
  if (merged.offset > 0) {
    params.set('offset', String(merged.offset));
  }
  const queryString = params.toString();
  return queryString.length > 0
    ? `${CAMISAS_ENDPOINT}?${queryString}`
    : CAMISAS_ENDPOINT;
}

export function validateCamisaDraft(
  draft: CamisaFormDraft,
):
  | { readonly valid: true; readonly payload: CamisaCreatePayload }
  | { readonly valid: false; readonly errors: CamisaValidationErrors } {
  const errors: CamisaValidationErrors = {};

  const equipe = draft.equipe.trim();
  const temporada = draft.temporada.trim();
  const modelo = draft.modelo.trim();

  if (equipe.length === 0) {
    errors.equipe = 'Informe o clube ou seleção.';
  } else if (equipe.length > EQUIPE_MAX_LENGTH) {
    errors.equipe = `Equipe deve ter no máximo ${EQUIPE_MAX_LENGTH} caracteres.`;
  }

  if (temporada.length === 0) {
    errors.temporada = 'Informe a temporada (ex.: 2025 ou 2025/26).';
  } else if (temporada.length > TEMPORADA_MAX_LENGTH) {
    errors.temporada = `Temporada deve ter no máximo ${TEMPORADA_MAX_LENGTH} caracteres.`;
  }

  if (modelo.length === 0) {
    errors.modelo = 'Informe o modelo (ex.: titular, reserva ou especial).';
  } else if (modelo.length > MODELO_MAX_LENGTH) {
    errors.modelo = `Modelo deve ter no máximo ${MODELO_MAX_LENGTH} caracteres.`;
  }

  if (!isConservacao(draft.conservacao)) {
    errors.conservacao =
      'Selecione um estado de conservação válido (nova, excelente, boa ou regular).';
  }

  if (
    errors.equipe ||
    errors.temporada ||
    errors.modelo ||
    errors.conservacao ||
    !isConservacao(draft.conservacao)
  ) {
    return { valid: false, errors };
  }

  return {
    valid: true,
    payload: {
      equipe,
      temporada,
      modelo,
      conservacao: draft.conservacao,
    },
  };
}

async function readJsonSafely(response: Response): Promise<{
  readonly ok: boolean;
  readonly body: unknown;
}> {
  if (!isJsonContentType(response.headers.get('content-type'))) {
    return { ok: false, body: null };
  }

  try {
    const body: unknown = await response.json();
    return { ok: true, body };
  } catch {
    return { ok: false, body: null };
  }
}

async function requestCamisas<T>(
  url: string,
  init: RequestInit,
  expectedStatus: number,
  parser: (value: unknown) => T | null,
  externalSignal?: AbortSignal,
  options?: { readonly expectEmptyBody?: boolean; readonly itemId?: number },
): Promise<CamisasServiceResponse<T>> {
  if (externalSignal?.aborted) {
    throw createAbortError();
  }

  const controller = new AbortController();
  let timedOut = false;

  const handleExternalAbort = (): void => {
    controller.abort();
  };

  externalSignal?.addEventListener('abort', handleExternalAbort, { once: true });

  const timeoutId = globalThis.setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, CLIENT_CAMISAS_TIMEOUT_MS);

  try {
    const response = await fetch(url, {
      ...init,
      cache: 'no-store',
      credentials: 'same-origin',
      redirect: 'manual',
      signal: controller.signal,
    });

    if (externalSignal?.aborted) {
      throw createAbortError();
    }

    if (
      response.type === 'opaqueredirect' ||
      (response.status >= 300 && response.status < 400)
    ) {
      return {
        ok: false,
        kind: 'network_error',
        httpStatus: null,
        message:
          'Redirecionamento inesperado ao consultar /api/v1/camisas. Verifique a configuração da origem.',
      };
    }

    if (response.status === expectedStatus) {
      if (options?.expectEmptyBody) {
        return {
          ok: true,
          data: undefined as T,
          httpStatus: response.status,
        };
      }

      const parsedJson = await readJsonSafely(response);
      if (!parsedJson.ok) {
        return {
          ok: false,
          kind: 'invalid_payload',
          httpStatus: response.status,
          message:
            'A resposta da API não retornou JSON válido para /api/v1/camisas (verifique se o proxy da API está conectado).',
        };
      }

      const data = parser(parsedJson.body);
      if (data === null) {
        return {
          ok: false,
          kind: 'invalid_payload',
          httpStatus: response.status,
          message:
            'A API retornou estrutura incompatível com o contrato esperado para /api/v1/camisas.',
        };
      }

      return {
        ok: true,
        data,
        httpStatus: response.status,
      };
    }

    if (response.status === 503) {
      const parsedJson = await readJsonSafely(response);
      if (parsedJson.ok && isDbUnavailablePayload(parsedJson.body)) {
        return {
          ok: false,
          kind: 'db_unavailable',
          httpStatus: 503,
          message:
            'Banco de dados indisponível (HTTP 503 — DB_UNAVAILABLE). Tente novamente quando o PostgreSQL estiver acessível.',
        };
      }

      return {
        ok: false,
        kind: 'http_error',
        httpStatus: 503,
        message: 'Serviço indisponível (HTTP 503) ao acessar /api/v1/camisas.',
      };
    }

    if (response.status === 422) {
      const parsedJson = await readJsonSafely(response);
      return {
        ok: false,
        kind: 'validation_error',
        httpStatus: 422,
        message: formatValidationError(parsedJson.ok ? parsedJson.body : null),
      };
    }

    if (response.status === 404) {
      const parsedJson = await readJsonSafely(response);
      if (
        options?.itemId !== undefined &&
        parsedJson.ok &&
        isNotFoundPayload(parsedJson.body)
      ) {
        return {
          ok: false,
          kind: 'not_found',
          httpStatus: 404,
          message: `Camisa #${options.itemId} não encontrada no catálogo (HTTP 404). Ela pode ter sido removida anteriormente.`,
        };
      }

      return {
        ok: false,
        kind: 'not_found',
        httpStatus: 404,
        message:
          options?.itemId !== undefined
            ? `Rota /api/v1/camisas/${options.itemId} ou registro não encontrado (HTTP 404). Verifique se o proxy local da API FastAPI está atualizado.`
            : 'Rota /api/v1/camisas não encontrada (HTTP 404). Confirme se o backend FastAPI e o proxy local estão integrados.',
      };
    }

    return {
      ok: false,
      kind: 'http_error',
      httpStatus: response.status,
      message: `Falha ao comunicar com /api/v1/camisas (HTTP ${response.status}).`,
    };
  } catch {
    if (externalSignal?.aborted) {
      throw createAbortError();
    }

    if (timedOut) {
      return {
        ok: false,
        kind: 'timeout',
        httpStatus: null,
        message: `Tempo limite do cliente (${CLIENT_CAMISAS_TIMEOUT_MS} ms) atingido ao acessar /api/v1/camisas.`,
      };
    }

    return {
      ok: false,
      kind: 'network_error',
      httpStatus: null,
      message:
        'Não foi possível conectar à API /api/v1/camisas na mesma origem. Verifique se o backend está em execução.',
    };
  } finally {
    globalThis.clearTimeout(timeoutId);
    externalSignal?.removeEventListener('abort', handleExternalAbort);
  }
}

export async function listarCamisas(options?: {
  readonly filters?: Partial<CatalogFilters>;
  readonly query?: string;
  readonly signal?: AbortSignal;
}): Promise<CamisasServiceResponse<CamisaListPage>> {
  const mergedDraft: CatalogFilters = {
    ...DEFAULT_CATALOG_FILTERS,
    ...(options?.filters ?? {}),
    query:
      options?.filters?.query !== undefined
        ? options.filters.query
        : (options?.query ?? DEFAULT_CATALOG_FILTERS.query),
  };

  const validation = validateCatalogFilters(mergedDraft);
  if (!validation.valid) {
    return {
      ok: false,
      kind: 'validation_error',
      httpStatus: null,
      message: validation.message,
    };
  }

  const targetUrl = buildCamisasListUrl(validation.filters);

  const response = await requestCamisas(
    targetUrl,
    {
      method: 'GET',
      headers: {
        Accept: 'application/json',
      },
    },
    200,
    parseCamisaListResponse,
    options?.signal,
  );

  if (
    response.ok &&
    (response.data.limit !== validation.filters.limit ||
      response.data.offset !== validation.filters.offset)
  ) {
    return {
      ok: false,
      kind: 'invalid_payload',
      httpStatus: response.httpStatus,
      message:
        'A API retornou parâmetros de paginação (limit/offset) divergentes dos solicitados.',
    };
  }

  return response;
}

export async function cadastrarCamisa(
  payload: CamisaCreatePayload,
  options?: { readonly signal?: AbortSignal },
): Promise<CamisasServiceResponse<CamisaItem>> {
  const body = JSON.stringify({
    equipe: payload.equipe,
    temporada: payload.temporada,
    modelo: payload.modelo,
    conservacao: payload.conservacao,
  });

  return requestCamisas(
    CAMISAS_ENDPOINT,
    {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
      },
      body,
    },
    201,
    parseCamisaItem,
    options?.signal,
  );
}

export async function atualizarCamisa(
  camisaId: number,
  payload: CamisaUpdatePayload,
  options?: { readonly signal?: AbortSignal },
): Promise<CamisasServiceResponse<CamisaItem>> {
  if (!isValidCamisaId(camisaId)) {
    return {
      ok: false,
      kind: 'validation_error',
      httpStatus: null,
      message: 'Identificador inválido para edição de camisa.',
    };
  }

  const body = JSON.stringify({
    equipe: payload.equipe,
    temporada: payload.temporada,
    modelo: payload.modelo,
    conservacao: payload.conservacao,
  });

  return requestCamisas(
    `${CAMISAS_ENDPOINT}/${camisaId}`,
    {
      method: 'PUT',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
      },
      body,
    },
    200,
    parseCamisaItem,
    options?.signal,
    { itemId: camisaId },
  );
}

export async function excluirCamisa(
  camisaId: number,
  options?: { readonly signal?: AbortSignal },
): Promise<CamisasServiceResponse<void>> {
  if (!isValidCamisaId(camisaId)) {
    return {
      ok: false,
      kind: 'validation_error',
      httpStatus: null,
      message: 'Identificador inválido para exclusão de camisa.',
    };
  }

  return requestCamisas(
    `${CAMISAS_ENDPOINT}/${camisaId}`,
    {
      method: 'DELETE',
      headers: {
        Accept: 'application/json',
      },
    },
    204,
    () => undefined,
    options?.signal,
    { expectEmptyBody: true, itemId: camisaId },
  );
}
