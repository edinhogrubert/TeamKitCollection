import {
  CLIENT_HEALTH_TIMEOUT_MS,
  HEALTH_ENDPOINT,
  type HealthCheckOptions,
  type HealthCheckResult,
  type HealthService,
  type MockScenarioId,
} from '../types/health';

const SYNTHETIC_DELAY_MS = 220;

function waitWithAbort(ms: number, signal?: AbortSignal): Promise<void> {
  if (signal?.aborted) {
    return Promise.reject(
      new DOMException('Verificação simulada cancelada.', 'AbortError'),
    );
  }

  return new Promise((resolve, reject) => {
    const timerId = globalThis.setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);

    const onAbort = (): void => {
      globalThis.clearTimeout(timerId);
      reject(new DOMException('Verificação simulada cancelada.', 'AbortError'));
    };

    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

function buildSyntheticResult(scenario: MockScenarioId): HealthCheckResult {
  const checkedAt = new Date().toISOString();
  const base = {
    source: 'mock' as const,
    endpoint: HEALTH_ENDPOINT,
    checkedAt,
    timeoutLimitMs: CLIENT_HEALTH_TIMEOUT_MS,
  };

  switch (scenario) {
    case 'ok':
      return {
        ...base,
        kind: 'ok',
        httpStatus: 200,
        payload: { status: 'ok', database: 'up' },
      };
    case 'db_unavailable':
      return {
        ...base,
        kind: 'contract_unavailable',
        httpStatus: 503,
        payload: {
          status: 'unhealthy',
          database: 'down',
          error: 'DB_UNAVAILABLE',
        },
      };
    case 'proxy_error':
      return {
        ...base,
        kind: 'proxy_error',
        httpStatus: 502,
      };
    case 'non_contractual_503':
      return {
        ...base,
        kind: 'non_contractual_503',
        httpStatus: 503,
      };
    case 'http_error':
      return {
        ...base,
        kind: 'http_error',
        httpStatus: 500,
      };
    case 'timeout':
      return {
        ...base,
        kind: 'timeout',
        httpStatus: null,
      };
    case 'network_error':
      return {
        ...base,
        kind: 'network_error',
        httpStatus: null,
      };
    case 'invalid_payload':
      return {
        ...base,
        kind: 'invalid_payload',
        httpStatus: 200,
      };
  }
}

export function createMockHealthService(): HealthService {
  return {
    source: 'mock',

    async checkHealth(options?: HealthCheckOptions): Promise<HealthCheckResult> {
      await waitWithAbort(SYNTHETIC_DELAY_MS, options?.signal);
      const scenario: MockScenarioId = options?.mockScenario ?? 'ok';
      return buildSyntheticResult(scenario);
    },
  };
}
