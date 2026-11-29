export const HEALTH_ENDPOINT = '/api/health' as const;

/**
 * Limite de espera configurado exclusivamente no cliente HTTP do navegador.
 * Não representa SLA do servidor nem substitui os timeouts internos da API.
 */
export const CLIENT_HEALTH_TIMEOUT_MS = 5000;

export type HealthDataSource = 'api' | 'mock';

export interface HealthOkPayload {
  readonly status: 'ok';
  readonly database: 'up';
}

export interface HealthUnavailablePayload {
  readonly status: 'unhealthy';
  readonly database: 'down';
  readonly error: 'DB_UNAVAILABLE';
}

export type MockScenarioId =
  | 'ok'
  | 'db_unavailable'
  | 'proxy_error'
  | 'non_contractual_503'
  | 'http_error'
  | 'timeout'
  | 'network_error'
  | 'invalid_payload';

interface BaseHealthCheckResult {
  readonly source: HealthDataSource;
  readonly endpoint: typeof HEALTH_ENDPOINT;
  readonly checkedAt: string;
  readonly timeoutLimitMs: number;
}

export type HealthCheckResult =
  | (BaseHealthCheckResult & {
      readonly kind: 'ok';
      readonly httpStatus: 200;
      readonly payload: HealthOkPayload;
    })
  | (BaseHealthCheckResult & {
      readonly kind: 'contract_unavailable';
      readonly httpStatus: 503;
      readonly payload: HealthUnavailablePayload;
    })
  | (BaseHealthCheckResult & {
      readonly kind: 'proxy_error';
      readonly httpStatus: 502 | 504;
    })
  | (BaseHealthCheckResult & {
      readonly kind: 'non_contractual_503';
      readonly httpStatus: 503;
    })
  | (BaseHealthCheckResult & {
      readonly kind: 'http_error';
      readonly httpStatus: number;
    })
  | (BaseHealthCheckResult & {
      readonly kind: 'invalid_payload';
      readonly httpStatus: number;
    })
  | (BaseHealthCheckResult & {
      readonly kind: 'timeout';
      readonly httpStatus: null;
    })
  | (BaseHealthCheckResult & {
      readonly kind: 'network_error';
      readonly httpStatus: null;
    })
  | (BaseHealthCheckResult & {
      readonly source: 'mock';
      readonly kind: 'mock_load_error';
      readonly httpStatus: null;
    });

export interface HealthCheckOptions {
  readonly signal?: AbortSignal;
  readonly mockScenario?: MockScenarioId;
}

export interface HealthService {
  readonly source: HealthDataSource;
  checkHealth(options?: HealthCheckOptions): Promise<HealthCheckResult>;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function isHealthOkPayload(value: unknown): value is HealthOkPayload {
  if (!isPlainObject(value)) {
    return false;
  }

  return (
    Object.keys(value).length === 2 &&
    value.status === 'ok' &&
    value.database === 'up'
  );
}

export function isHealthUnavailablePayload(
  value: unknown,
): value is HealthUnavailablePayload {
  if (!isPlainObject(value)) {
    return false;
  }

  return (
    Object.keys(value).length === 3 &&
    value.status === 'unhealthy' &&
    value.database === 'down' &&
    value.error === 'DB_UNAVAILABLE'
  );
}
