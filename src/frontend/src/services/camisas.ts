import {
  CAMISAS_ENDPOINT,
  CLIENT_CAMISAS_TIMEOUT_MS,
  CONSERVACAO_VALUES,
  type CamisaCreatePayload,
  type CamisaFormDraft,
  type CamisaItem,
  type CamisaValidationErrors,
  type CamisasServiceResponse,
  type Conservacao,
} from '../types/camisas';

const EQUIPE_MAX_LENGTH = 120;
const TEMPORADA_MAX_LENGTH = 24;
const MODELO_MAX_LENGTH = 80;

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isConservacao(value: unknown): value is Conservacao {
  return (
    typeof value === 'string' &&
    (CONSERVACAO_VALUES as ReadonlyArray<string>).includes(value)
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

function parseCamisaItem(value: unknown): CamisaItem | null {
  if (!isPlainRecord(value)) {
    return null;
  }

  const { id, equipe, temporada, modelo, conservacao, created_at } = value;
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
  };
}

function parseCamisaListResponse(value: unknown): CamisaItem[] | null {
  if (!isPlainRecord(value) || !Array.isArray(value.items)) {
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
  return parsed;
}

function isDbUnavailablePayload(value: unknown): boolean {
  if (!isPlainRecord(value)) {
    return false;
  }
  return value.error === 'DB_UNAVAILABLE';
}

function formatValidationError(value: unknown): string {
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
        lastPart === 'conservacao')
    ) {
      fieldNames.add(lastPart);
    }
  }

  if (fieldNames.size === 0) {
    return 'A API rejeitou os dados informados (HTTP 422). Confira os campos e tente novamente.';
  }

  return `A API rejeitou os campos informados (HTTP 422): ${Array.from(fieldNames).join(', ')}.`;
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
  init: RequestInit,
  expectedStatus: number,
  parser: (value: unknown) => T | null,
  externalSignal?: AbortSignal,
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
    const response = await fetch(CAMISAS_ENDPOINT, {
      ...init,
      cache: 'no-store',
      credentials: 'same-origin',
      redirect: 'manual',
      signal: controller.signal,
    });

    if (externalSignal?.aborted) {
      throw createAbortError();
    }

    if (response.type === 'opaqueredirect' || (response.status >= 300 && response.status < 400)) {
      return {
        ok: false,
        kind: 'network_error',
        httpStatus: null,
        message:
          'Redirecionamento inesperado ao consultar /api/v1/camisas. Verifique a configuração da origem.',
      };
    }

    if (response.status === expectedStatus) {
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
      return {
        ok: false,
        kind: 'not_found',
        httpStatus: 404,
        message:
          'Rota /api/v1/camisas não encontrada (HTTP 404). Confirme se o backend FastAPI e o proxy local estão integrados.',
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
  readonly signal?: AbortSignal;
}): Promise<CamisasServiceResponse<CamisaItem[]>> {
  return requestCamisas(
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
