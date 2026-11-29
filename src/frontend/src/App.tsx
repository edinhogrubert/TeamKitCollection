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
  | { readonly status: 'cancelled' }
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
  { id: 'proxy_error', label: 'HTTP 502 — Falha de comunicação / serviço' },
  { id: 'non_contractual_503', label: 'HTTP 503 — Resposta fora do contrato' },
  { id: 'http_error', label: 'HTTP 500 — Erro HTTP inesperado' },
  { id: 'invalid_payload', label: 'HTTP 200 — Payload JSON inválido' },
  { id: 'timeout', label: 'Timeout simulado no cliente (mock)' },
  { id: 'network_error', label: 'Erro de comunicação / transporte' },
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
        'Nenhuma requisição foi enviada automaticamente. Se a API FastAPI ainda não estiver conectada nesta origem, uma verificação manual sinalizará ausência de resposta sem simular disponibilidade real.',
      httpLabel: '—',
      contractLabel: 'Não consultado',
    };
  }

  if (viewState.status === 'loading') {
    return {
      tone: 'loading',
      stateLabel: 'Em andamento',
      title: 'Consultando GET /api/health',
      summary: `Aguardando resposta na mesma origem com limite configurado no cliente de ${CLIENT_HEALTH_TIMEOUT_MS} ms (não representa SLA do servidor).`,
      httpLabel: 'Aguardando',
      contractLabel: 'Em validação',
    };
  }

  if (viewState.status === 'cancelled') {
    return {
      tone: 'neutral',
      stateLabel: 'Cancelada',
      title: 'Verificação cancelada manualmente',
      summary:
        'A tentativa em andamento foi interrompida antes da conclusão (distinta de timeout). Nenhuma resposta tardia será aplicada.',
      httpLabel: 'Cancelada',
      contractLabel: 'Sem conclusão',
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
          'A API retornou HTTP 503 com o contrato DB_UNAVAILABLE, indicando falha de configuração, conexão ou consulta no instante verificado. Isso não prova que o servidor PostgreSQL esteja parado.',
        httpLabel: '503 Service Unavailable',
        contractLabel: 'status="unhealthy", database="down", error="DB_UNAVAILABLE"',
      };
    case 'proxy_error':
      return {
        tone: 'error',
        stateLabel: 'API não conectada ou indisponível',
        title: `Falha de comunicação ou serviço (HTTP ${result.httpStatus})`,
        summary: `GET /api/health retornou HTTP ${result.httpStatus}, indicando ausência da API conectada ou indisponibilidade intermediária, sem inferir a causa exata nem expor detalhes internos.`,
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
          'O endpoint retornou um código HTTP fora do contrato previsto (200 ou 503), ou a API ainda não está conectada nesta rota. Nenhum detalhe interno ou HTML bruto foi renderizado.',
        httpLabel: String(result.httpStatus),
        contractLabel: 'Código não previsto',
      };
    case 'invalid_payload':
      return {
        tone: 'error',
        stateLabel: 'API ausente ou payload inválido',
        title: 'HTTP 200 sem JSON compatível com o contrato /api/health',
        summary:
          'A resposta HTTP 200 não apresentou media type application/json válido ou não correspondeu exatamente a { status: "ok", database: "up" } (comum quando o servidor estático responde sem proxy de API).',
        httpLabel: '200 (schema ou tipo inválido)',
        contractLabel: 'Schema divergente',
      };
    case 'timeout':
      if (result.source === 'mock') {
        return {
          tone: 'error',
          stateLabel: 'Timeout simulado (DEV)',
          title: 'Simulação de tempo limite do cliente (cenário sintético)',
          summary: `Cenário sintético em memória retornou timeout após espera simulada de mock, representando o comportamento para o limite configurado de ${result.timeoutLimitMs} ms sem aguardar tempo real nem definir SLA do servidor.`,
          httpLabel: 'Sem resposta HTTP',
          contractLabel: 'Timeout simulado no cliente',
        };
      }
      return {
        tone: 'error',
        stateLabel: 'Tempo esgotado',
        title: 'Tempo limite configurado no cliente atingido',
        summary: `A chamada foi abortada pelo cliente após o limite configurado de ${result.timeoutLimitMs} ms antes da conclusão da resposta. Esse limite pertence exclusivamente ao cliente e não define SLA do servidor.`,
        httpLabel: 'Sem resposta HTTP',
        contractLabel: 'Timeout no cliente',
      };
    case 'network_error':
      return {
        tone: 'error',
        stateLabel: 'API não conectada',
        title: 'API indisponível ou falha de comunicação HTTP',
        summary:
          'Não foi possível concluir a requisição para GET /api/health (API FastAPI não conectada nesta origem, erro de rede ou redirecionamento bloqueado), sem inferir a causa exata.',
        httpLabel: 'Sem resposta HTTP',
        contractLabel: 'Falha de transporte',
      };
    case 'mock_load_error':
      return {
        tone: 'error',
        stateLabel: 'Erro de simulação (DEV)',
        title: 'Falha ao carregar o módulo mock em desenvolvimento',
        summary:
          'Não foi possível carregar ou inicializar o cliente simulado em memória no modo DEV. Nenhuma requisição real de rede ou ao backend foi executada.',
        httpLabel: 'Não executada',
        contractLabel: 'Falha no carregador mock (DEV)',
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

function KitArchiveIllustration() {
  return (
    <svg
      className="jersey-svg"
      viewBox="0 0 320 260"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      <rect
        x="24"
        y="20"
        width="272"
        height="220"
        rx="10"
        stroke="var(--border-hairline)"
        strokeWidth="1.5"
        fill="var(--bg-surface)"
      />
      <path
        d="M118 50 L82 64 L54 102 L82 122 L98 100 L98 206 L222 206 L222 100 L238 122 L266 102 L238 64 L202 50 C192 64 177 72 160 72 C143 72 128 64 118 50 Z"
        fill="var(--jersey-fill)"
        stroke="var(--jersey-stroke)"
        strokeWidth="2.2"
        strokeLinejoin="round"
      />
      <path
        d="M136 70 V204 M160 72 V204 M184 70 V204"
        stroke="var(--jersey-stripe)"
        strokeWidth="3"
      />
      <path
        d="M124 52 C133 65 146 72 160 72 C174 72 187 65 196 52"
        stroke="var(--accent)"
        strokeWidth="2.5"
        strokeLinecap="round"
      />
      <rect
        x="177"
        y="94"
        width="24"
        height="28"
        rx="5"
        fill="var(--bg-surface)"
        stroke="var(--accent)"
        strokeWidth="2"
      />
      <path
        d="M189 101 V115 M182 108 H196"
        stroke="var(--accent)"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <line
        x1="108"
        y1="194"
        x2="212"
        y2="194"
        stroke="var(--jersey-stroke)"
        strokeWidth="1.5"
        strokeDasharray="4 4"
      />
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
  const isMountedRef = useRef<boolean>(true);

  const cancelOngoingRequest = useCallback((): void => {
    if (activeAbortRef.current) {
      activeAbortRef.current.abort();
      activeAbortRef.current = null;
    }
  }, []);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      requestSeqRef.current += 1;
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

      if (
        !isMountedRef.current ||
        requestSeqRef.current !== currentSeq ||
        controller.signal.aborted
      ) {
        return;
      }

      activeAbortRef.current = null;
      setViewState({ status: 'resolved', result });
    } catch (error) {
      if (!isMountedRef.current || requestSeqRef.current !== currentSeq) {
        return;
      }

      activeAbortRef.current = null;

      if (error instanceof DOMException && error.name === 'AbortError') {
        setViewState({ status: 'cancelled' });
        return;
      }

      const checkedAt = new Date().toISOString();
      if (mockEnabled) {
        setViewState({
          status: 'resolved',
          result: {
            kind: 'mock_load_error',
            httpStatus: null,
            source: 'mock',
            endpoint: HEALTH_ENDPOINT,
            checkedAt,
            timeoutLimitMs: CLIENT_HEALTH_TIMEOUT_MS,
          },
        });
        return;
      }

      setViewState({
        status: 'resolved',
        result: {
          kind: 'network_error',
          httpStatus: null,
          source: 'api',
          endpoint: HEALTH_ENDPOINT,
          checkedAt,
          timeoutLimitMs: CLIENT_HEALTH_TIMEOUT_MS,
        },
      });
    }
  }, [cancelOngoingRequest, mockEnabled, selectedMockScenario]);

  const handleCancelCheck = useCallback((): void => {
    requestSeqRef.current += 1;
    cancelOngoingRequest();
    if (isMountedRef.current) {
      setViewState({ status: 'cancelled' });
    }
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
          <a className="brand-mark" href="#boas-vindas">
            TeamKitCollection
          </a>

          <nav className="top-nav" aria-label="Navegação principal">
            <a className="top-nav-link" href="#boas-vindas">
              Boas-vindas
            </a>
            <a className="top-nav-link" href="#visao-geral">
              Visão geral
            </a>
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
              {isLoading ? 'Verificando...' : 'Verificar API'}
            </button>
          </div>
        </div>
      </header>

      <main id="conteudo-principal" className="main-container">
        <section id="boas-vindas" className="hero-section">
          <div className="hero-grid">
            <div className="hero-copy">
              <p className="intro-meta">
                <span>Acervo esportivo</span>
                <span aria-hidden="true">·</span>
                <span>Aplicação web local</span>
                <span aria-hidden="true">·</span>
                <span>Entrada inicial</span>
              </p>
              <h1 className="hero-title">Bem-vindo ao TeamKitCollection</h1>
              <p className="hero-description">
                Organize sua coleção de camisas esportivas por clube ou seleção,
                temporada, modelo e estado de conservação em uma interface web
                portátil, preparada para integração com API FastAPI e PostgreSQL.
              </p>
              <p className="hero-note">
                Esta entrega inicial disponibiliza a página de entrada do
                sistema e o acesso direto ao painel de verificação manual de{' '}
                <span className="mono-inline">{HEALTH_ENDPOINT}</span>, sem
                simular conexão real quando o backend ainda não estiver ativo.
              </p>
              <div className="hero-actions">
                <a className="btn-primary" href="#painel-estado">
                  Ver estado do sistema
                </a>
                <a className="btn-secondary" href="#detalhes-contrato">
                  Contrato HTTP
                </a>
              </div>
            </div>

            <div className="hero-visual-panel">
              <figure className="jersey-figure">
                <KitArchiveIllustration />
              </figure>
              <div className="hero-visual-caption">
                <span className="hero-visual-title">
                  Catálogo de camisas esportivas
                </span>
                <span>Temporada · Modelo · Conservação</span>
              </div>
            </div>
          </div>
        </section>

        <section
          id="visao-geral"
          className="overview-section"
          aria-labelledby="titulo-visao-geral"
        >
          <h2 id="titulo-visao-geral" className="section-heading">
            Estrutura desta primeira versão
          </h2>
          <div className="overview-grid">
            <div className="overview-item">
              <h3 className="overview-title">01. Catálogo em evolução</h3>
              <p className="overview-text">
                Base visual para o gerenciamento de acervos de camisas por time,
                ano, fornecedor e detalhes de preservação das peças.
              </p>
            </div>
            <div className="overview-item">
              <h3 className="overview-title">02. Execução local portátil</h3>
              <p className="overview-text">
                Interface React e TypeScript estática servida localmente em
                loopback, preservando o conteúdo ao atualizar a página.
              </p>
            </div>
            <div className="overview-item">
              <h3 className="overview-title">03. Diagnóstico transparente</h3>
              <p className="overview-text">
                Consulta sob demanda em mesma origem para distinguir resposta
                contratual 200/503 de ausência da API FastAPI conectada.
              </p>
            </div>
          </div>
        </section>

        <section
          className="panel-section"
          aria-labelledby="titulo-painel-estado"
        >
          <div className="panel-intro">
            <p className="intro-meta">
              <span>Diagnóstico manual</span>
              <span aria-hidden="true">·</span>
              <span>Mesma origem</span>
              <span aria-hidden="true">·</span>
              <span className="mono-inline">{HEALTH_ENDPOINT}</span>
            </p>
            <h2 id="titulo-painel-estado" className="section-heading-lg">
              Estado do sistema
            </h2>
            <p className="page-subtitle">
              Verificação manual de disponibilidade da API e conectividade com o
              banco de dados conforme contrato oficial. Sem backend conectado, o
              cliente reporta indisponibilidade de forma explícita.
            </p>
          </div>

          <div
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
                  <h3 className="status-title">{presentation.title}</h3>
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
                  <label
                    htmlFor="mock-scenario-select"
                    className="dev-mock-label"
                  >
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
                  Dados simulados em memória não comprovam disponibilidade real
                  do backend ou do PostgreSQL.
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
                <dt>Conclusão da tentativa</dt>
                <dd className="tabular-value">
                  {resolvedResult
                    ? formatTimestamp(resolvedResult.checkedAt)
                    : viewState.status === 'cancelled'
                      ? 'Cancelada antes da conclusão'
                      : 'Não executada'}
                </dd>
              </div>
              <div className="inspection-item">
                <dt>Limite configurado no cliente</dt>
                <dd className="tabular-value">
                  {CLIENT_HEALTH_TIMEOUT_MS} ms (não é SLA)
                </dd>
              </div>
              <div className="inspection-item">
                <dt>Tentativas nesta sessão</dt>
                <dd className="tabular-value">{manualAttempts}</dd>
              </div>
            </dl>
          </div>
        </section>

        <section id="detalhes-contrato" className="contract-section">
          <h2 className="section-heading">
            Regras de interpretação do contrato
          </h2>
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
                    Falha de serviço, transporte ou resposta inesperada (como
                    servidor estático sem API conectada); o cliente não infere
                    causa exata nem exibe HTML bruto.
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>
      </main>

      <footer className="page-footer">
        <div className="page-footer-inner">
          <p>TeamKitCollection — Gerenciamento de coleções de camisas esportivas</p>
          <p>Interface portátil · Sem atualização automática em segundo plano</p>
        </div>
      </footer>
    </div>
  );
}
