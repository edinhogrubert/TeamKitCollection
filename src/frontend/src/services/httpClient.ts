import {
  CLIENT_HEALTH_TIMEOUT_MS,
  HEALTH_ENDPOINT,
  isHealthOkPayload,
  isHealthUnavailablePayload,
  type HealthCheckOptions,
  type HealthCheckResult,
  type HealthService,
} from '../types/health';

type JsonParseOutcome =
  | { readonly ok: true; readonly data: unknown }
  | { readonly ok: false };

function hasJsonContentType(response: Response): boolean {
  const rawHeader = response.headers.get('content-type');
  if (!rawHeader) {
    return false;
  }

  const mediaType = rawHeader.split(';', 1)[0]?.trim().toLowerCase() ?? '';
  return mediaType === 'application/json';
}

async function parseJsonSafely(response: Response): Promise<JsonParseOutcome> {
  if (!hasJsonContentType(response)) {
    return { ok: false };
  }

  const rawText = await response.text();
  if (rawText.trim().length === 0) {
    return { ok: false };
  }

  try {
    return { ok: true, data: JSON.parse(rawText) as unknown };
  } catch {
    return { ok: false };
  }
}

function createAbortError(): DOMException {
  return new DOMException('Verificação cancelada pelo chamador.', 'AbortError');
}

export const httpHealthService: HealthService = {
  source: 'api',

  async checkHealth(options?: HealthCheckOptions): Promise<HealthCheckResult> {
    const externalSignal = options?.signal;
    if (externalSignal?.aborted) {
      throw createAbortError();
    }

    const controller = new AbortController();
    let timedOut = false;

    const timeoutId = globalThis.setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, CLIENT_HEALTH_TIMEOUT_MS);

    const handleExternalAbort = (): void => {
      controller.abort();
    };

    externalSignal?.addEventListener('abort', handleExternalAbort, { once: true });

    try {
      const response = await fetch(HEALTH_ENDPOINT, {
        method: 'GET',
        headers: {
          Accept: 'application/json',
        },
        cache: 'no-store',
        credentials: 'same-origin',
        redirect: 'error',
        signal: controller.signal,
      });

      if (externalSignal?.aborted) {
        throw createAbortError();
      }

      if (
        response.redirected ||
        response.type === 'opaqueredirect' ||
        response.type === 'opaque'
      ) {
        return {
          kind: 'network_error',
          httpStatus: null,
          source: 'api',
          endpoint: HEALTH_ENDPOINT,
          checkedAt: new Date().toISOString(),
          timeoutLimitMs: CLIENT_HEALTH_TIMEOUT_MS,
        };
      }

      if (response.status === 502 || response.status === 504) {
        const proxyStatus: 502 | 504 = response.status === 502 ? 502 : 504;
        return {
          kind: 'proxy_error',
          httpStatus: proxyStatus,
          source: 'api',
          endpoint: HEALTH_ENDPOINT,
          checkedAt: new Date().toISOString(),
          timeoutLimitMs: CLIENT_HEALTH_TIMEOUT_MS,
        };
      }

      if (response.status === 200) {
        const parsed = await parseJsonSafely(response);
        if (externalSignal?.aborted) {
          throw createAbortError();
        }
        if (timedOut) {
          return {
            kind: 'timeout',
            httpStatus: null,
            source: 'api',
            endpoint: HEALTH_ENDPOINT,
            checkedAt: new Date().toISOString(),
            timeoutLimitMs: CLIENT_HEALTH_TIMEOUT_MS,
          };
        }
        if (parsed.ok && isHealthOkPayload(parsed.data)) {
          return {
            kind: 'ok',
            httpStatus: 200,
            payload: parsed.data,
            source: 'api',
            endpoint: HEALTH_ENDPOINT,
            checkedAt: new Date().toISOString(),
            timeoutLimitMs: CLIENT_HEALTH_TIMEOUT_MS,
          };
        }

        return {
          kind: 'invalid_payload',
          httpStatus: 200,
          source: 'api',
          endpoint: HEALTH_ENDPOINT,
          checkedAt: new Date().toISOString(),
          timeoutLimitMs: CLIENT_HEALTH_TIMEOUT_MS,
        };
      }

      if (response.status === 503) {
        const parsed = await parseJsonSafely(response);
        if (externalSignal?.aborted) {
          throw createAbortError();
        }
        if (timedOut) {
          return {
            kind: 'timeout',
            httpStatus: null,
            source: 'api',
            endpoint: HEALTH_ENDPOINT,
            checkedAt: new Date().toISOString(),
            timeoutLimitMs: CLIENT_HEALTH_TIMEOUT_MS,
          };
        }
        if (parsed.ok && isHealthUnavailablePayload(parsed.data)) {
          return {
            kind: 'contract_unavailable',
            httpStatus: 503,
            payload: parsed.data,
            source: 'api',
            endpoint: HEALTH_ENDPOINT,
            checkedAt: new Date().toISOString(),
            timeoutLimitMs: CLIENT_HEALTH_TIMEOUT_MS,
          };
        }

        return {
          kind: 'non_contractual_503',
          httpStatus: 503,
          source: 'api',
          endpoint: HEALTH_ENDPOINT,
          checkedAt: new Date().toISOString(),
          timeoutLimitMs: CLIENT_HEALTH_TIMEOUT_MS,
        };
      }

      return {
        kind: 'http_error',
        httpStatus: response.status,
        source: 'api',
        endpoint: HEALTH_ENDPOINT,
        checkedAt: new Date().toISOString(),
        timeoutLimitMs: CLIENT_HEALTH_TIMEOUT_MS,
      };
    } catch {
      if (externalSignal?.aborted) {
        throw createAbortError();
      }

      if (timedOut) {
        return {
          kind: 'timeout',
          httpStatus: null,
          source: 'api',
          endpoint: HEALTH_ENDPOINT,
          checkedAt: new Date().toISOString(),
          timeoutLimitMs: CLIENT_HEALTH_TIMEOUT_MS,
        };
      }

      return {
        kind: 'network_error',
        httpStatus: null,
        source: 'api',
        endpoint: HEALTH_ENDPOINT,
        checkedAt: new Date().toISOString(),
        timeoutLimitMs: CLIENT_HEALTH_TIMEOUT_MS,
      };
    } finally {
      globalThis.clearTimeout(timeoutId);
      externalSignal?.removeEventListener('abort', handleExternalAbort);
    }
  },
};
