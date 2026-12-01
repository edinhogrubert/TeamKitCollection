import { httpHealthService } from './httpClient';
import type {
  HealthCheckOptions,
  HealthCheckResult,
  HealthService,
} from '../types/health';

export function isMockModeEnabled(): boolean {
  return (
    import.meta.env.DEV &&
    import.meta.env.MODE === 'development' &&
    import.meta.env.VITE_USE_MOCKS === 'true'
  );
}

export async function resolveHealthService(): Promise<HealthService> {
  if (
    import.meta.env.DEV &&
    import.meta.env.MODE === 'development' &&
    import.meta.env.VITE_USE_MOCKS === 'true'
  ) {
    const { createMockHealthService } = await import('./mockClient');
    return createMockHealthService();
  }

  return httpHealthService;
}

export async function checkSystemHealth(
  options?: HealthCheckOptions,
): Promise<HealthCheckResult> {
  const service = await resolveHealthService();
  return service.checkHealth(options);
}
