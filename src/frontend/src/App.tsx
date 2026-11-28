import { useCallback, useEffect, useRef, useState } from 'react';
import { checkSystemHealth, isMockModeEnabled } from './services/api';
import {
  CLIENT_HEALTH_TIMEOUT_MS,
  HEALTH_ENDPOINT,
  type HealthCheckResult,
  type MockScenarioId,
} from './types/health';

type ViewState =
  | { readonly status: 'idle' }
  | { readonly status: 'loading' }
  | { readonly status: 'resolved'; readonly result: HealthCheckResult };

type SemanticTone = 'neutral' | 'loading' | 'ok' | 'warning' | 'error';

interface StatusPresentation {
  readonly tone: SemanticTone;
  readonly stateLabel: string;
  readonly title: string;
  readonly summary: string;
  readonly httpLabel: string;
  readonly contractLabel: string;
}

const MOCK_SCENARIO_OPTIONS: ReadonlyArray<{
  readonly id: MockScenarioId;
  readonly label: string;
}> = [
  { id: 'ok', label: 'HTTP 200 — Contrato ok / database up' },
  { id: 'db_unavailable', label: 'HTTP 503 — DB_UNAVAILABLE contratual' },
  { id: 'proxy_error', label: 'HTTP 502 — Falha de proxy / gateway' },
  { id: 'non_contractual_503', label: 'HTTP 503 — Resposta fora do contrato' },
  { id: 'http_error', label: 'HTTP 500 — Erro HTTP inesperado' },
  { id: 'invalid_payload', label: 'HTTP 200 — Payload JSON inválido' },
  { id: 'timeout', label: 'Timeout no cliente (5000 ms)' },
  { id: 'network_error', label: 'Erro de rede no transporte' },
];

function formatTimestamp(isoString: string): string {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) {
    return isoString;
  }

  return new Intl.DateTimeFormat('pt-BR', {
    dateStyle: 'short',
    timeStyle: 'medium',
  }).format(date);
}

function describeState(viewState: ViewState): StatusPresentation {
  if (viewState.status === 'idle') {
    return {
      tone: 'neutral',
      stateLabel: 'Estado inicial',
      title: 'Aguardando verificação manual',
      summary:
        'Nenhuma requisição foi enviada automaticamente. Acione "Verificar agora" para consultar o contrato GET /api/health.',
      httpLabel: '—',
      contractLabel: 'Não consultado',
    };
  }

  if (viewState.status === 'loading') {
    return {
      tone: 'loading',
      stateLabel: 'Em andamento',
      title: 'Consultando GET /api/health',
      summary: `Aguardando resposta na mesma origem com limite de espera no cliente de ${CLIENT_HEALTH_TIMEOUT_MS} ms.`,
      httpLabel: 'Aguardando',
      contractLabel: 'Em validação',
    };
  }

  const { result } = viewState;

  switch (result.kind) {
    case 'ok':
      return {
        tone: 'ok',
        stateLabel: 'Consulta concluída',
        title: 'API respondeu com status "ok" e banco "up"',
        summary:
          'A consulta GET /api/health retornou HTTP 200 com o JSON contratual completo nesse instante. Isso não comprova saúde integral nem disponibilidade contínua do sistema.',
        httpLabel: '200 OK',
        contractLabel: 'status="ok", database="up"',
      };
    case 'contract_unavailable':
      return {
        tone: 'warning',
        stateLabel: 'Indisponibilidade contratual',
        title: 'Verificação de banco falhou (DB_UNAVAILABLE)',
        summary:
          'A API retornou HTTP 503 com o contrato DB_UNAVAILABLE, indicando falha de configuração, conexão ou consulta no instante verificado. Isso não prova que o serviço PostgreSQL esteja parado.',
        httpLabel: '503 Service Unavailable',
        contractLabel: 'status="unhealthy", database="down", error="DB_UNAVAILABLE"',
      };
    case 'proxy_error':
      return {
        tone: 'error',
        stateLabel: 'Erro de comunicação',
        title: `Falha intermediária de serviço (HTTP ${result.httpStatus})`,
        summary:
          'O proxy ou serviço intermediário não obteve resposta válida do upstream. A causa exata não é inferida pelo cliente.',
        httpLabel: String(result.httpStatus),
        contractLabel: 'Sem JSON contratual',
      };
    case 'non_contractual_503':
      return {
        tone: 'error',
        stateLabel: '503 não contratual',
        title: 'Resposta HTTP 503 fora do contrato JSON esperado',
        summary:
          'O servidor retornou código 503 sem o payload estruturado DB_UNAVAILABLE. Corpo bruto ou HTML não são exibidos.',
        httpLabel: '503',
        contractLabel: 'Fora do contrato',
      };
    case 'http_error':
      return {
        tone: 'error',
        stateLabel: 'Erro HTTP',
        title: `Resposta HTTP inesperada (${result.httpStatus})`,
        summary:
          'O endpoint retornou um código HTTP fora do contrato previsto (200 ou 503). Nenhum detalhe interno ou HTML bruto foi renderizado.',
        httpLabel: String(result.httpStatus),
        contractLabel: 'Código não previsto',
      };
    case 'invalid_payload':
      return {
        tone: 'error',
        stateLabel: 'Payload inválido',
        title: 'HTTP 200 com estrutura JSON incompatível com o contrato',
        summary:
          'A resposta HTTP 200 não apresentou Content-Type JSON válido ou não correspondeu exatamente a { status: "ok", database: "up" }.',
        httpLabel: '200 (schema inválido)',
        contractLabel: 'Schema divergente',
      };
    case 'timeout':
      return {
        tone: 'error',
        stateLabel: 'Tempo esgotado',
        title: 'Tempo limite do cliente atingido antes da conclusão',
        summary: `A chamada foi abortada no navegador após ${result.timeoutLimitMs} ms. Esse limite pertence exclusivamente ao cliente e não define SLA do servidor.`,
        httpLabel: 'Sem resposta HTTP',
        contractLabel: 'Timeout no cliente',
      };
    case 'network_error':
      return {
        tone: 'error',
        stateLabel: 'Falha de rede',
        title: 'Não foi possível concluir a comunicação HTTP',
        summary:
          'O navegador não conseguiu estabelecer ou concluir a requisição para GET /api/health devido a erro de rede ou bloqueio de transporte.',
        httpLabel: 'Sem resposta HTTP',
        contractLabel: 'Falha de transporte',
      };
  }
}

function StatusIcon({ tone }: { readonly tone: SemanticTone }) {
  if (tone === 'ok') {
    return (
      <svg
        className="status-icon status-icon--ok"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <circle cx="12" cy="12" r="9" />
        <path d="m9 12 2 2 4-4" />
      </svg>
    );
  }

  if (tone === 'warning') {
    return (
      <svg
        className="status-icon status-icon--warning"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M12 9v4" />
        <path d="M12 17h.01" />
        <path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0Z" />
      </svg>
    );
  }

  if (tone === 'error') {
    return (
      <svg
        className="status-icon status-icon--error"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <circle cx="12" cy="12" r="9" />
        <path d="m15 9-6 6" />
        <path d="m9 9 6 6" />
      </svg>
    );
  }

  return (
    <svg
      className="status-icon status-icon--neutral"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="9" />
      <path d="M12 8v4l2.5 2.5" />
    </svg>
  );
}

export default function App() {
  const mockEnabled = isMockModeEnabled();

  const [viewState, setViewState] = useState<ViewState>({ status: 'idle' });
  const [selectedMockScenario, setSelectedMockScenario] =
    useState<MockScenarioId>('ok');
  const [manualAttempts, setManualAttempts] = useState<number>(0);

  const activeAbortRef = useRef<AbortController | null>(null);
  const requestSeqRef = useRef<number>(0);

  const cancelOngoingRequest = useCallback((): void => {
    if (activeAbortRef.current) {
      activeAbortRef.current.abort();
      activeAbortRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      cancelOngoingRequest();
    };
  }, [cancelOngoingRequest]);

  const handleCheckHealth = useCallback(async (): Promise<void> => {
    cancelOngoingRequest();

    const currentSeq = requestSeqRef.current + 1;
    requestSeqRef.current = currentSeq;

    const controller = new AbortController();
    activeAbortRef.current = controller;

    setManualAttempts((prev) => prev + 1);
    setViewState({ status: 'loading' });

    try {
      const result = await checkSystemHealth({
        signal: controller.signal,
        mockScenario: mockEnabled ? selectedMockScenario : undefined,
      });

      if (requestSeqRef.current !== currentSeq || controller.signal.aborted) {
        return;
      }

      activeAbortRef.current = null;
      setViewState({ status: 'resolved', result });
    } catch (error) {
      if (
        error instanceof DOMException &&
        error.name === 'AbortError'
      ) {
        if (requestSeqRef.current === currentSeq) {
          activeAbortRef.current = null;
          setViewState({ status: 'idle' });
        }
        return;
      }

      if (requestSeqRef.current === currentSeq) {
        activeAbortRef.current = null;
        setViewState({
          status: 'resolved',
          result: {
            kind: 'network_error',
            httpStatus: null,
            source: mockEnabled ? 'mock' : 'api',
            endpoint: HEALTH_ENDPOINT,
            checkedAt: new Date().toISOString(),
            timeoutLimitMs: CLIENT_HEALTH_TIMEOUT_MS,
          },
        });
      }
    }
  }, [cancelOngoingRequest, mockEnabled, selectedMockScenario]);

  const handleCancelCheck = useCallback((): void => {
    requestSeqRef.current += 1;
    cancelOngoingRequest();
    setViewState({ status: 'idle' });
  }, [cancelOngoingRequest]);

  const isLoading = viewState.status === 'loading';
  const presentation = describeState(viewState);
  const resolvedResult =
    viewState.status === 'resolved' ? viewState.result : null;

  return (
    <div className="app-shell">
      <a className="skip-link" href="#conteudo-principal">
        Ir para o conteúdo principal
      </a>

      <header className="top-bar">
        <div className="top-bar-inner">
          <a className="brand-mark" href="#conteudo-principal">
            TeamKitCollection
          </a>

          <nav className="top-nav" aria-label="Navegação principal">
            <a className="top-nav-link" href="#painel-estado">
              Estado do sistema
            </a>
            <a className="top-nav-link" href="#detalhes-contrato">
              Contrato HTTP
            </a>
          </nav>

          <div className="top-bar-actions">
            <button
              type="button"
              className="btn-primary"
              onClick={() => void handleCheckHealth()}
              disabled={isLoading}
            >
              {isLoading ? 'Verificando...' : 'Verificar agora'}
            </button>
          </div>
        </div>
      </header>

      <main id="conteudo-principal" className="main-container">
        <section className="page-intro">
          <p className="intro-meta">
            <span>Monitoramento inicial</span>
            <span aria-hidden="true">·</span>
            <span>Mesma origem</span>
            <span aria-hidden="true">·</span>
            <span className="mono-inline">{HEALTH_ENDPOINT}</span>
          </p>
          <h1 className="page-title">Estado do sistema</h1>
          <p className="page-subtitle">
            Verificação manual de disponibilidade da API e conectividade com o
            banco de dados conforme contrato oficial.
          </p>
        </section>

        <section
          id="painel-estado"
          className={`status-panel status-panel--${presentation.tone}`}
          aria-live="polite"
          aria-busy={isLoading}
        >
          <div className="status-panel-header">
            <div className="status-heading-group">
              <StatusIcon tone={presentation.tone} />
              <div>
                <p className="status-kicker">{presentation.stateLabel}</p>
                <h2 className="status-title">{presentation.title}</h2>
              </div>
            </div>

            <div className="status-controls">
              <button
                type="button"
                className="btn-primary"
                onClick={() => void handleCheckHealth()}
                disabled={isLoading}
              >
                {isLoading ? 'Consultando...' : 'Verificar agora'}
              </button>
              {isLoading && (
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={handleCancelCheck}
                >
                  Cancelar
                </button>
              )}
            </div>
          </div>

          <p className="status-summary">{presentation.summary}</p>

          {mockEnabled && (
            <div className="dev-mock-bar">
              <div className="dev-mock-field">
                <label htmlFor="mock-scenario-select" className="dev-mock-label">
                  Cenário sintético (exclusivo DEV com VITE_USE_MOCKS=true)
                </label>
                <select
                  id="mock-scenario-select"
                  className="dev-mock-select"
                  value={selectedMockScenario}
                  onChange={(event) =>
                    setSelectedMockScenario(
                      event.target.value as MockScenarioId,
                    )
                  }
                  disabled={isLoading}
                >
                  {MOCK_SCENARIO_OPTIONS.map((option) => (
                    <option key={option.id} value={option.id}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </div>
              <p className="dev-mock-note">
                Dados simulados em memória não comprovam disponibilidade real do
                backend ou do PostgreSQL.
              </p>
            </div>
          )}

          <dl className="inspection-grid">
            <div className="inspection-item">
              <dt>Endpoint</dt>
              <dd className="mono-value">{HEALTH_ENDPOINT}</dd>
            </div>
            <div className="inspection-item">
              <dt>Origem dos dados</dt>
              <dd>
                {resolvedResult
                  ? resolvedResult.source === 'mock'
                    ? 'Mock em memória (DEV)'
                    : 'API HTTP na mesma origem'
                  : mockEnabled
                    ? 'Mock em memória (DEV)'
                    : 'API HTTP na mesma origem'}
              </dd>
            </div>
            <div className="inspection-item">
              <dt>Status HTTP</dt>
              <dd className="tabular-value">{presentation.httpLabel}</dd>
            </div>
            <div className="inspection-item">
              <dt>Contrato JSON</dt>
              <dd className="mono-value">{presentation.contractLabel}</dd>
            </div>
            <div className="inspection-item">
              <dt>Última verificação</dt>
              <dd className="tabular-value">
                {resolvedResult
                  ? formatTimestamp(resolvedResult.checkedAt)
                  : 'Não executada'}
              </dd>
            </div>
            <div className="inspection-item">
              <dt>Limite de espera cliente</dt>
              <dd className="tabular-value">{CLIENT_HEALTH_TIMEOUT_MS} ms</dd>
            </div>
            <div className="inspection-item">
              <dt>Tentativas nesta sessão</dt>
              <dd className="tabular-value">{manualAttempts}</dd>
            </div>
          </dl>
        </section>

        <section id="detalhes-contrato" className="contract-section">
          <h2 className="section-heading">Regras de interpretação do contrato</h2>
          <div className="contract-table-wrap">
            <table className="contract-table">
              <thead>
                <tr>
                  <th scope="col">Retorno observado</th>
                  <th scope="col">Estrutura exigida</th>
                  <th scope="col">Significado operacional</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td className="tabular-value">HTTP 200</td>
                  <td className="mono-value">
                    {'{"status":"ok","database":"up"}'}
                  </td>
                  <td>
                    Consulta concluída naquele instante; não comprova saúde
                    integral de módulos futuros.
                  </td>
                </tr>
                <tr>
                  <td className="tabular-value">HTTP 503</td>
                  <td className="mono-value">
                    {'{"status":"unhealthy","database":"down","error":"DB_UNAVAILABLE"}'}
                  </td>
                  <td>
                    Falha de configuração, conexão ou consulta ao banco; não
                    prova que o servidor PostgreSQL esteja desligado.
                  </td>
                </tr>
                <tr>
                  <td className="tabular-value">502 / 504 / outros HTTP</td>
                  <td className="mono-value">Fora do contrato 200/503</td>
                  <td>
                    Falha de proxy, transporte ou resposta inesperada; o cliente
                    não infere causa exata nem exibe HTML bruto.
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>
      </main>

      <footer className="page-footer">
        <div className="page-footer-inner">
          <p>TeamKitCollection — Incremento inicial de estado do sistema</p>
          <p>Sem atualização automática em segundo plano</p>
        </div>
      </footer>
    </div>
  );
}
