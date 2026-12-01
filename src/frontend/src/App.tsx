import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from 'react';
import Paginacao from './components/Paginacao';
import { checkSystemHealth, isMockModeEnabled } from './services/api';
import {
  atualizarCamisa,
  buildCamisasListUrl,
  cadastrarCamisa,
  computeRetreatedOffset,
  excluirCamisa,
  getPaginationMetrics,
  listarCamisas,
  validateCamisaDraft,
  validateCatalogFilters,
} from './services/camisas';
import {
  enviarFotoCamisa,
  formatBytesLabel,
  getCamisaFotoUrl,
  prepararArquivoFoto,
  removerFotoCamisa,
} from './services/fotos';
import {
  CAMISAS_ENDPOINT,
  CONSERVACAO_LABELS,
  CONSERVACAO_VALUES,
  DEFAULT_CATALOG_FILTERS,
  FOTO_FILTRO_LABELS,
  FOTO_FILTRO_VALUES,
  ORDEM_CATALOGO_LABELS,
  ORDEM_CATALOGO_VALUES,
  SEARCH_QUERY_MAX_LENGTH,
  type CamisaFormDraft,
  type CamisaItem,
  type CamisaValidationErrors,
  type CatalogFilters,
  type Conservacao,
  type FotoFiltro,
  type OrdemCatalogo,
  type PreparedFotoFile,
} from './types/camisas';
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

type CatalogListState =
  | { readonly status: 'loading' }
  | {
      readonly status: 'loaded';
      readonly items: ReadonlyArray<CamisaItem>;
      readonly total: number;
      readonly limit: number;
      readonly offset: number;
    }
  | {
      readonly status: 'error';
      readonly message: string;
      readonly httpStatus: number | null;
    };

type FormFeedback =
  | { readonly type: 'success'; readonly message: string }
  | { readonly type: 'warning'; readonly message: string }
  | { readonly type: 'error'; readonly message: string };

const INITIAL_DRAFT: CamisaFormDraft = {
  equipe: '',
  temporada: '',
  modelo: '',
  conservacao: '',
};

function hasNarrowingFilter(filters: CatalogFilters): boolean {
  return (
    filters.query !== '' ||
    filters.conservacao !== '' ||
    filters.foto !== ''
  );
}

function hasActiveFilterOrSort(filters: CatalogFilters): boolean {
  return (
    hasNarrowingFilter(filters) ||
    filters.ordem !== DEFAULT_CATALOG_FILTERS.ordem
  );
}

function formatActiveCriteriaSummary(filters: CatalogFilters): string {
  const parts: string[] = [];
  if (filters.query !== '') {
    parts.push(`Busca: “${filters.query}”`);
  }
  if (filters.conservacao !== '') {
    parts.push(`Conservação: ${CONSERVACAO_LABELS[filters.conservacao]}`);
  }
  if (filters.foto !== '') {
    parts.push(`Fotografia: ${FOTO_FILTRO_LABELS[filters.foto]}`);
  }
  if (filters.ordem !== DEFAULT_CATALOG_FILTERS.ordem || parts.length > 0) {
    parts.push(`Ordem: ${ORDEM_CATALOGO_LABELS[filters.ordem]}`);
  }
  return parts.join(' · ');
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

function JerseyCardEmblem({
  conservacao,
}: {
  readonly conservacao: Conservacao;
}) {
  const accentStroke =
    conservacao === 'nova'
      ? 'var(--status-ok)'
      : conservacao === 'excelente'
        ? 'var(--accent)'
        : conservacao === 'boa'
          ? 'var(--jersey-stroke)'
          : 'var(--status-warn)';

  return (
    <svg
      className="jersey-card-svg"
      viewBox="0 0 120 96"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      <path
        d="M44 14 L26 22 L12 41 L25 50 L33 39 L33 84 L87 84 L87 39 L95 50 L108 41 L94 22 L76 14 C72 20 66 23 60 23 C54 23 48 20 44 14 Z"
        fill="var(--jersey-fill)"
        stroke={accentStroke}
        strokeWidth="2"
        strokeLinejoin="round"
      />
      <path
        d="M52 24 V82 M60 24 V82 M68 24 V82"
        stroke="var(--jersey-stripe)"
        strokeWidth="2"
      />
      <rect
        x="67"
        y="34"
        width="10"
        height="12"
        rx="2"
        fill="var(--bg-surface)"
        stroke={accentStroke}
        strokeWidth="1.5"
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

  const [catalogState, setCatalogState] = useState<CatalogListState>({
    status: 'loading',
  });
  const [filterDraft, setFilterDraft] = useState<CatalogFilters>(
    DEFAULT_CATALOG_FILTERS,
  );
  const [activeFilters, setActiveFilters] = useState<CatalogFilters>(
    DEFAULT_CATALOG_FILTERS,
  );
  const [filterError, setFilterError] = useState<string | null>(null);

  const [draft, setDraft] = useState<CamisaFormDraft>(INITIAL_DRAFT);
  const [fieldErrors, setFieldErrors] = useState<CamisaValidationErrors>({});
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [formFeedback, setFormFeedback] = useState<FormFeedback | null>(null);

  const [editingId, setEditingId] = useState<number | null>(null);
  const [editDraft, setEditDraft] = useState<CamisaFormDraft>(INITIAL_DRAFT);
  const [editErrors, setEditErrors] = useState<CamisaValidationErrors>({});
  const [isSavingEdit, setIsSavingEdit] = useState<boolean>(false);

  const [confirmingDeleteId, setConfirmingDeleteId] = useState<number | null>(
    null,
  );
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [catalogFeedback, setCatalogFeedback] = useState<FormFeedback | null>(
    null,
  );
  const [photoVersions, setPhotoVersions] = useState<
    Readonly<Record<number, number>>
  >({});
  const [photoLoadErrors, setPhotoLoadErrors] = useState<
    Readonly<Record<number, boolean>>
  >({});
  const [activePhotoCamisaId, setActivePhotoCamisaId] = useState<number | null>(
    null,
  );
  const [photoSelection, setPhotoSelection] = useState<{
    readonly camisaId: number;
    readonly prepared: PreparedFotoFile;
    readonly previewUrl: string;
  } | null>(null);
  const [photoPreparingId, setPhotoPreparingId] = useState<number | null>(null);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [uploadingPhotoId, setUploadingPhotoId] = useState<number | null>(null);
  const [confirmingRemovePhotoId, setConfirmingRemovePhotoId] = useState<
    number | null
  >(null);
  const [removingPhotoId, setRemovingPhotoId] = useState<number | null>(null);

  const activeAbortRef = useRef<AbortController | null>(null);
  const requestSeqRef = useRef<number>(0);

  const catalogListAbortRef = useRef<AbortController | null>(null);
  const catalogListSeqRef = useRef<number>(0);
  const catalogPostAbortRef = useRef<AbortController | null>(null);
  const catalogEditAbortRef = useRef<AbortController | null>(null);
  const catalogDeleteAbortRef = useRef<AbortController | null>(null);
  const photoUploadAbortRef = useRef<AbortController | null>(null);
  const photoRemoveAbortRef = useRef<AbortController | null>(null);
  const photoSelectionRef = useRef<{
    readonly camisaId: number;
    readonly prepared: PreparedFotoFile;
    readonly previewUrl: string;
  } | null>(null);
  const photoPrepareSeqRef = useRef<number>(0);

  const submittingLockRef = useRef<boolean>(false);
  const editLockRef = useRef<boolean>(false);
  const deleteLockRef = useRef<boolean>(false);
  const photoUploadLockRef = useRef<boolean>(false);
  const photoRemoveLockRef = useRef<boolean>(false);
  const isMountedRef = useRef<boolean>(true);

  const cancelOngoingRequest = useCallback((): void => {
    if (activeAbortRef.current) {
      activeAbortRef.current.abort();
      activeAbortRef.current = null;
    }
  }, []);

  const clearPhotoSelection = useCallback((): void => {
    if (photoSelectionRef.current) {
      URL.revokeObjectURL(photoSelectionRef.current.previewUrl);
      photoSelectionRef.current = null;
    }
    setPhotoSelection(null);
  }, []);

  const cancelCatalogRequests = useCallback((): void => {
    if (catalogListAbortRef.current) {
      catalogListAbortRef.current.abort();
      catalogListAbortRef.current = null;
    }
    if (catalogPostAbortRef.current) {
      catalogPostAbortRef.current.abort();
      catalogPostAbortRef.current = null;
    }
    if (catalogEditAbortRef.current) {
      catalogEditAbortRef.current.abort();
      catalogEditAbortRef.current = null;
    }
    if (catalogDeleteAbortRef.current) {
      catalogDeleteAbortRef.current.abort();
      catalogDeleteAbortRef.current = null;
    }
    if (photoUploadAbortRef.current) {
      photoUploadAbortRef.current.abort();
      photoUploadAbortRef.current = null;
    }
    if (photoRemoveAbortRef.current) {
      photoRemoveAbortRef.current.abort();
      photoRemoveAbortRef.current = null;
    }
  }, []);

  const loadCamisas = useCallback(
    async (options?: {
      readonly filters?: CatalogFilters;
      readonly preserveErrorBanner?: boolean;
      readonly allowPageRetreat?: boolean;
    }): Promise<boolean> => {
      const executeLoad = async (
        targetFilters: CatalogFilters,
        preserveErrorBanner: boolean,
        allowPageRetreat: boolean,
      ): Promise<boolean> => {
        if (catalogListAbortRef.current) {
          catalogListAbortRef.current.abort();
        }

        const seq = catalogListSeqRef.current + 1;
        catalogListSeqRef.current = seq;

        const controller = new AbortController();
        catalogListAbortRef.current = controller;

        if (!preserveErrorBanner) {
          setCatalogState({ status: 'loading' });
        }

        try {
          const result = await listarCamisas({
            filters: targetFilters,
            signal: controller.signal,
          });

          if (
            !isMountedRef.current ||
            catalogListSeqRef.current !== seq ||
            controller.signal.aborted
          ) {
            return false;
          }

          catalogListAbortRef.current = null;

          if (result.ok) {
            if (
              allowPageRetreat &&
              result.data.offset > 0 &&
              result.data.items.length === 0 &&
              result.data.total > 0
            ) {
              const retreatedOffset = computeRetreatedOffset(
                result.data.total,
                result.data.limit,
              );
              if (retreatedOffset !== result.data.offset) {
                const retreatedFilters: CatalogFilters = {
                  ...targetFilters,
                  limit: result.data.limit,
                  offset: retreatedOffset,
                };
                setActiveFilters(retreatedFilters);
                setFilterDraft((prev) => ({
                  ...prev,
                  limit: retreatedFilters.limit,
                  offset: retreatedOffset,
                }));
                return await executeLoad(
                  retreatedFilters,
                  preserveErrorBanner,
                  false,
                );
              }
            }

            setPhotoLoadErrors({});
            setCatalogState({
              status: 'loaded',
              items: result.data.items,
              total: result.data.total,
              limit: result.data.limit,
              offset: result.data.offset,
            });
            return true;
          }

          setCatalogState({
            status: 'error',
            message: result.message,
            httpStatus: result.httpStatus,
          });
          return false;
        } catch (error) {
          if (!isMountedRef.current || catalogListSeqRef.current !== seq) {
            return false;
          }
          catalogListAbortRef.current = null;
          if (error instanceof DOMException && error.name === 'AbortError') {
            return false;
          }
          setCatalogState({
            status: 'error',
            message: 'Falha inesperada ao consultar a lista de camisas.',
            httpStatus: null,
          });
          return false;
        }
      };

      return executeLoad(
        options?.filters ?? DEFAULT_CATALOG_FILTERS,
        options?.preserveErrorBanner ?? false,
        options?.allowPageRetreat ?? true,
      );
    },
    [],
  );

  useEffect(() => {
    isMountedRef.current = true;
    void loadCamisas({ filters: DEFAULT_CATALOG_FILTERS });

    return () => {
      isMountedRef.current = false;
      requestSeqRef.current += 1;
      catalogListSeqRef.current += 1;
      photoPrepareSeqRef.current += 1;
      submittingLockRef.current = false;
      editLockRef.current = false;
      deleteLockRef.current = false;
      photoUploadLockRef.current = false;
      photoRemoveLockRef.current = false;
      if (photoSelectionRef.current) {
        URL.revokeObjectURL(photoSelectionRef.current.previewUrl);
        photoSelectionRef.current = null;
      }
      cancelOngoingRequest();
      cancelCatalogRequests();
    };
  }, [cancelCatalogRequests, cancelOngoingRequest, loadCamisas]);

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

  const handleFieldChange = useCallback(
    (field: keyof CamisaFormDraft, value: string): void => {
      setDraft((prev) => ({ ...prev, [field]: value }));
      setFieldErrors((prev) => {
        if (!prev[field]) {
          return prev;
        }
        const next = { ...prev };
        delete next[field];
        return next;
      });
      setFormFeedback(null);
    },
    [],
  );

  const resetCardPanels = useCallback((): void => {
    photoPrepareSeqRef.current += 1;
    setPhotoPreparingId(null);
    setActivePhotoCamisaId(null);
    setPhotoError(null);
    setConfirmingRemovePhotoId(null);
    clearPhotoSelection();
    setEditingId(null);
    setEditErrors({});
    setConfirmingDeleteId(null);
  }, [clearPhotoSelection]);

  const handleFiltersSubmit = useCallback(
    async (event: FormEvent<HTMLFormElement>): Promise<void> => {
      event.preventDefault();
      if (
        isSavingEdit ||
        deletingId !== null ||
        uploadingPhotoId !== null ||
        removingPhotoId !== null
      ) {
        return;
      }

      const submittedDraft: CatalogFilters = {
        ...filterDraft,
        offset: 0,
      };
      const check = validateCatalogFilters(submittedDraft);
      if (!check.valid) {
        setFilterError(check.message);
        return;
      }

      setFilterDraft(check.filters);
      setFilterError(null);
      setCatalogFeedback(null);
      resetCardPanels();
      setActiveFilters(check.filters);
      await loadCamisas({ filters: check.filters });
    },
    [
      deletingId,
      filterDraft,
      isSavingEdit,
      loadCamisas,
      removingPhotoId,
      resetCardPanels,
      uploadingPhotoId,
    ],
  );

  const handleClearFilters = useCallback(async (): Promise<void> => {
    if (
      isSavingEdit ||
      deletingId !== null ||
      uploadingPhotoId !== null ||
      removingPhotoId !== null
    ) {
      return;
    }

    setFilterDraft(DEFAULT_CATALOG_FILTERS);
    setFilterError(null);
    setCatalogFeedback(null);
    resetCardPanels();
    setActiveFilters(DEFAULT_CATALOG_FILTERS);
    await loadCamisas({ filters: DEFAULT_CATALOG_FILTERS });
  }, [
    deletingId,
    isSavingEdit,
    loadCamisas,
    removingPhotoId,
    resetCardPanels,
    uploadingPhotoId,
  ]);

  const handlePageOffsetChange = useCallback(
    async (nextOffset: number): Promise<void> => {
      if (
        catalogState.status === 'loading' ||
        isSavingEdit ||
        deletingId !== null ||
        uploadingPhotoId !== null ||
        removingPhotoId !== null ||
        photoPreparingId !== null
      ) {
        return;
      }

      const nextFilters: CatalogFilters = {
        ...activeFilters,
        offset: Math.max(0, nextOffset),
      };
      const check = validateCatalogFilters(nextFilters);
      if (!check.valid) {
        setCatalogFeedback({ type: 'error', message: check.message });
        return;
      }

      resetCardPanels();
      setCatalogFeedback(null);
      setActiveFilters(check.filters);
      setFilterDraft((prev) => ({
        ...prev,
        limit: check.filters.limit,
        offset: check.filters.offset,
      }));
      await loadCamisas({ filters: check.filters });
    },
    [
      activeFilters,
      catalogState.status,
      deletingId,
      isSavingEdit,
      loadCamisas,
      photoPreparingId,
      removingPhotoId,
      resetCardPanels,
      uploadingPhotoId,
    ],
  );

  const handlePageLimitChange = useCallback(
    async (nextLimit: number): Promise<void> => {
      if (
        catalogState.status === 'loading' ||
        isSavingEdit ||
        deletingId !== null ||
        uploadingPhotoId !== null ||
        removingPhotoId !== null ||
        photoPreparingId !== null
      ) {
        return;
      }

      const nextFilters: CatalogFilters = {
        ...activeFilters,
        limit: nextLimit,
        offset: 0,
      };
      const check = validateCatalogFilters(nextFilters);
      if (!check.valid) {
        setCatalogFeedback({ type: 'error', message: check.message });
        return;
      }

      resetCardPanels();
      setCatalogFeedback(null);
      setActiveFilters(check.filters);
      setFilterDraft((prev) => ({
        ...prev,
        limit: check.filters.limit,
        offset: 0,
      }));
      await loadCamisas({ filters: check.filters });
    },
    [
      activeFilters,
      catalogState.status,
      deletingId,
      isSavingEdit,
      loadCamisas,
      photoPreparingId,
      removingPhotoId,
      resetCardPanels,
      uploadingPhotoId,
    ],
  );

  const handleCreateCamisa = useCallback(
    async (event: FormEvent<HTMLFormElement>): Promise<void> => {
      event.preventDefault();
      if (submittingLockRef.current) {
        return;
      }

      const validation = validateCamisaDraft(draft);
      if (!validation.valid) {
        setFieldErrors(validation.errors);
        setFormFeedback({
          type: 'error',
          message: 'Corrija os campos destacados antes de salvar.',
        });
        return;
      }

      submittingLockRef.current = true;
      setIsSubmitting(true);
      setFieldErrors({});
      setFormFeedback(null);

      const controller = new AbortController();
      catalogPostAbortRef.current = controller;

      try {
        const result = await cadastrarCamisa(validation.payload, {
          signal: controller.signal,
        });

        if (!isMountedRef.current || controller.signal.aborted) {
          return;
        }

        catalogPostAbortRef.current = null;

        if (!result.ok) {
          setFormFeedback({
            type: 'error',
            message: result.message,
          });
          return;
        }

        const saved = result.data;
        setDraft(INITIAL_DRAFT);
        setFilterDraft(DEFAULT_CATALOG_FILTERS);
        setFilterError(null);
        setActiveFilters(DEFAULT_CATALOG_FILTERS);
        resetCardPanels();
        setCatalogFeedback(null);

        const refreshed = await loadCamisas({
          filters: DEFAULT_CATALOG_FILTERS,
          preserveErrorBanner: true,
        });
        if (!isMountedRef.current) {
          return;
        }

        if (refreshed) {
          setFormFeedback({
            type: 'success',
            message: `Camisa #${saved.id} cadastrada no PostgreSQL: ${saved.equipe} · ${saved.temporada} · ${saved.modelo} (${CONSERVACAO_LABELS[saved.conservacao]}).`,
          });
        } else {
          setFormFeedback({
            type: 'warning',
            message: `Camisa #${saved.id} cadastrada (${saved.equipe}), mas não foi possível atualizar a lista imediatamente. Use "Atualizar lista".`,
          });
        }
      } catch (error) {
        if (!isMountedRef.current) {
          return;
        }
        catalogPostAbortRef.current = null;
        if (!(error instanceof DOMException && error.name === 'AbortError')) {
          setFormFeedback({
            type: 'error',
            message: 'Falha inesperada ao enviar cadastro para /api/v1/camisas.',
          });
        }
      } finally {
        submittingLockRef.current = false;
        if (isMountedRef.current) {
          setIsSubmitting(false);
        }
      }
    },
    [draft, loadCamisas, resetCardPanels],
  );

  const handleStartEdit = useCallback(
    (camisa: CamisaItem): void => {
      if (
        isSavingEdit ||
        deletingId !== null ||
        uploadingPhotoId !== null ||
        removingPhotoId !== null ||
        photoPreparingId !== null
      ) {
        return;
      }
      resetCardPanels();
      setCatalogFeedback(null);
      setEditingId(camisa.id);
      setEditDraft({
        equipe: camisa.equipe,
        temporada: camisa.temporada,
        modelo: camisa.modelo,
        conservacao: camisa.conservacao,
      });
      setEditErrors({});
    },
    [
      deletingId,
      isSavingEdit,
      photoPreparingId,
      removingPhotoId,
      resetCardPanels,
      uploadingPhotoId,
    ],
  );

  const handleCancelEdit = useCallback((): void => {
    if (isSavingEdit) {
      return;
    }
    setEditingId(null);
    setEditDraft(INITIAL_DRAFT);
    setEditErrors({});
  }, [isSavingEdit]);

  const handleEditFieldChange = useCallback(
    (field: keyof CamisaFormDraft, value: string): void => {
      setEditDraft((prev) => ({ ...prev, [field]: value }));
      setEditErrors((prev) => {
        if (!prev[field]) {
          return prev;
        }
        const next = { ...prev };
        delete next[field];
        return next;
      });
    },
    [],
  );

  const handleSaveEdit = useCallback(
    async (
      event: FormEvent<HTMLFormElement>,
      camisaId: number,
    ): Promise<void> => {
      event.preventDefault();
      if (
        editLockRef.current ||
        deleteLockRef.current ||
        photoUploadLockRef.current ||
        photoRemoveLockRef.current
      ) {
        return;
      }

      const validation = validateCamisaDraft(editDraft);
      if (!validation.valid) {
        setEditErrors(validation.errors);
        setCatalogFeedback({
          type: 'error',
          message: `Corrija os campos destacados da camisa #${camisaId} antes de salvar.`,
        });
        return;
      }

      editLockRef.current = true;
      setIsSavingEdit(true);
      setEditErrors({});
      setCatalogFeedback(null);

      const controller = new AbortController();
      catalogEditAbortRef.current = controller;

      try {
        const result = await atualizarCamisa(camisaId, validation.payload, {
          signal: controller.signal,
        });

        if (!isMountedRef.current || controller.signal.aborted) {
          return;
        }

        catalogEditAbortRef.current = null;

        if (!result.ok) {
          setCatalogFeedback({
            type: 'error',
            message: result.message,
          });
          if (result.kind === 'not_found') {
            setEditingId(null);
            await loadCamisas({
              filters: activeFilters,
              preserveErrorBanner: true,
            });
          }
          return;
        }

        const updated = result.data;
        setEditingId(null);
        setEditDraft(INITIAL_DRAFT);
        setEditErrors({});

        const refreshed = await loadCamisas({
          filters: activeFilters,
          preserveErrorBanner: true,
        });
        if (!isMountedRef.current) {
          return;
        }

        const leftConservationFilter =
          activeFilters.conservacao !== '' &&
          updated.conservacao !== activeFilters.conservacao;

        if (refreshed) {
          setCatalogFeedback({
            type: 'success',
            message: leftConservationFilter
              ? `Camisa #${updated.id} atualizada: ${updated.equipe} · ${updated.temporada} · ${updated.modelo} (${CONSERVACAO_LABELS[updated.conservacao]}). Como o filtro de conservação “${CONSERVACAO_LABELS[activeFilters.conservacao as Conservacao]}” está ativo, o registro saiu da visualização atual.`
              : `Camisa #${updated.id} atualizada: ${updated.equipe} · ${updated.temporada} · ${updated.modelo} (${CONSERVACAO_LABELS[updated.conservacao]}).`,
          });
        } else {
          setCatalogFeedback({
            type: 'warning',
            message: `Camisa #${updated.id} atualizada no PostgreSQL, mas não foi possível recarregar a lista imediatamente. Use "Atualizar lista".`,
          });
        }
      } catch (error) {
        if (!isMountedRef.current) {
          return;
        }
        catalogEditAbortRef.current = null;
        if (!(error instanceof DOMException && error.name === 'AbortError')) {
          setCatalogFeedback({
            type: 'error',
            message: `Falha inesperada ao atualizar a camisa #${camisaId}.`,
          });
        }
      } finally {
        editLockRef.current = false;
        if (isMountedRef.current) {
          setIsSavingEdit(false);
        }
      }
    },
    [activeFilters, editDraft, loadCamisas],
  );

  const handleRequestDelete = useCallback(
    (camisaId: number): void => {
      if (
        isSavingEdit ||
        deletingId !== null ||
        uploadingPhotoId !== null ||
        removingPhotoId !== null ||
        photoPreparingId !== null
      ) {
        return;
      }
      resetCardPanels();
      setCatalogFeedback(null);
      setConfirmingDeleteId(camisaId);
    },
    [
      deletingId,
      isSavingEdit,
      photoPreparingId,
      removingPhotoId,
      resetCardPanels,
      uploadingPhotoId,
    ],
  );

  const handleCancelDelete = useCallback((): void => {
    if (deletingId !== null) {
      return;
    }
    setConfirmingDeleteId(null);
  }, [deletingId]);

  const handleConfirmDelete = useCallback(
    async (camisa: CamisaItem): Promise<void> => {
      if (
        deleteLockRef.current ||
        editLockRef.current ||
        photoUploadLockRef.current ||
        photoRemoveLockRef.current
      ) {
        return;
      }

      deleteLockRef.current = true;
      setDeletingId(camisa.id);
      setCatalogFeedback(null);

      const controller = new AbortController();
      catalogDeleteAbortRef.current = controller;

      try {
        const result = await excluirCamisa(camisa.id, {
          signal: controller.signal,
        });

        if (!isMountedRef.current || controller.signal.aborted) {
          return;
        }

        catalogDeleteAbortRef.current = null;

        if (!result.ok) {
          setCatalogFeedback({
            type: 'error',
            message: result.message,
          });
          if (result.kind === 'not_found') {
            setConfirmingDeleteId(null);
            await loadCamisas({
              filters: activeFilters,
              preserveErrorBanner: true,
            });
          }
          return;
        }

        setConfirmingDeleteId(null);

        const refreshed = await loadCamisas({
          filters: activeFilters,
          preserveErrorBanner: true,
        });
        if (!isMountedRef.current) {
          return;
        }

        if (refreshed) {
          setCatalogFeedback({
            type: 'success',
            message: `Camisa #${camisa.id} (${camisa.equipe} · ${camisa.temporada} · ${camisa.modelo}) excluída definitivamente do catálogo.`,
          });
        } else {
          setCatalogFeedback({
            type: 'warning',
            message: `Camisa #${camisa.id} excluída no PostgreSQL, mas não foi possível atualizar a lista imediatamente. Use "Atualizar lista".`,
          });
        }
      } catch (error) {
        if (!isMountedRef.current) {
          return;
        }
        catalogDeleteAbortRef.current = null;
        if (!(error instanceof DOMException && error.name === 'AbortError')) {
          setCatalogFeedback({
            type: 'error',
            message: `Falha inesperada ao excluir a camisa #${camisa.id}.`,
          });
        }
      } finally {
        deleteLockRef.current = false;
        if (isMountedRef.current) {
          setDeletingId(null);
        }
      }
    },
    [activeFilters, loadCamisas],
  );

  const handleOpenPhotoPanel = useCallback(
    (camisaId: number): void => {
      if (
        isSavingEdit ||
        deletingId !== null ||
        uploadingPhotoId !== null ||
        removingPhotoId !== null ||
        photoPreparingId !== null
      ) {
        return;
      }
      resetCardPanels();
      setCatalogFeedback(null);
      setActivePhotoCamisaId(camisaId);
    },
    [
      deletingId,
      isSavingEdit,
      photoPreparingId,
      removingPhotoId,
      resetCardPanels,
      uploadingPhotoId,
    ],
  );

  const handleCancelPhotoPanel = useCallback((): void => {
    if (uploadingPhotoId !== null) {
      return;
    }
    photoPrepareSeqRef.current += 1;
    setPhotoPreparingId(null);
    setActivePhotoCamisaId(null);
    setPhotoError(null);
    clearPhotoSelection();
  }, [clearPhotoSelection, uploadingPhotoId]);

  const handleSelectPhotoFile = useCallback(
    async (
      camisaId: number,
      event: ChangeEvent<HTMLInputElement>,
    ): Promise<void> => {
      const file = event.target.files?.[0];
      if (!file) {
        return;
      }
      if (uploadingPhotoId !== null || removingPhotoId !== null) {
        return;
      }
      clearPhotoSelection();
      setPhotoError(null);
      setCatalogFeedback(null);
      const seq = photoPrepareSeqRef.current + 1;
      photoPrepareSeqRef.current = seq;
      setPhotoPreparingId(camisaId);

      try {
        const prepared = await prepararArquivoFoto(file);
        if (!isMountedRef.current || photoPrepareSeqRef.current !== seq) {
          return;
        }
        if (!prepared.ok) {
          setPhotoError(prepared.message);
          event.target.value = '';
          return;
        }
        const previewUrl = URL.createObjectURL(prepared.data.blob);
        const selection = {
          camisaId,
          prepared: prepared.data,
          previewUrl,
        };
        photoSelectionRef.current = selection;
        setPhotoSelection(selection);
      } catch {
        if (!isMountedRef.current || photoPrepareSeqRef.current !== seq) {
          return;
        }
        setPhotoError(
          'Não foi possível processar a imagem selecionada no navegador.',
        );
        event.target.value = '';
      } finally {
        if (isMountedRef.current && photoPrepareSeqRef.current === seq) {
          setPhotoPreparingId(null);
        }
      }
    },
    [clearPhotoSelection, removingPhotoId, uploadingPhotoId],
  );

  const handleUploadPhoto = useCallback(
    async (camisa: CamisaItem): Promise<void> => {
      if (
        photoUploadLockRef.current ||
        photoRemoveLockRef.current ||
        editLockRef.current ||
        deleteLockRef.current
      ) {
        return;
      }
      const selection = photoSelectionRef.current;
      if (!selection || selection.camisaId !== camisa.id) {
        setPhotoError(
          'Selecione uma imagem JPEG ou PNG válida antes de enviar.',
        );
        return;
      }

      photoUploadLockRef.current = true;
      setUploadingPhotoId(camisa.id);
      setPhotoError(null);
      setCatalogFeedback(null);

      const controller = new AbortController();
      photoUploadAbortRef.current = controller;

      try {
        const result = await enviarFotoCamisa(camisa.id, selection.prepared, {
          signal: controller.signal,
        });
        if (!isMountedRef.current || controller.signal.aborted) {
          return;
        }
        photoUploadAbortRef.current = null;
        if (!result.ok) {
          setPhotoError(result.message);
          setCatalogFeedback({
            type: 'error',
            message: result.message,
          });
          return;
        }

        const savedMeta = result.data;
        clearPhotoSelection();
        setActivePhotoCamisaId(null);
        setPhotoVersions((prev) => ({
          ...prev,
          [camisa.id]: (prev[camisa.id] ?? 0) + 1,
        }));
        setPhotoLoadErrors((prev) => {
          if (!prev[camisa.id]) {
            return prev;
          }
          const next = { ...prev };
          delete next[camisa.id];
          return next;
        });

        const refreshed = await loadCamisas({
          filters: activeFilters,
          preserveErrorBanner: true,
        });
        if (!isMountedRef.current) {
          return;
        }

        const leftPhotoFilter = activeFilters.foto === 'sem';

        if (refreshed) {
          setCatalogFeedback({
            type: 'success',
            message: leftPhotoFilter
              ? `${camisa.tem_foto ? 'Fotografia substituída' : 'Fotografia adicionada'} na camisa #${camisa.id} (${camisa.equipe}): ${savedMeta.content_type} · ${formatBytesLabel(savedMeta.bytes)}. Como o filtro “Sem foto” está ativo, a camisa saiu da visualização atual.`
              : `${camisa.tem_foto ? 'Fotografia substituída' : 'Fotografia adicionada'} na camisa #${camisa.id} (${camisa.equipe}): ${savedMeta.content_type} · ${formatBytesLabel(savedMeta.bytes)}.`,
          });
        } else {
          setCatalogState((prev) =>
            prev.status === 'loaded'
              ? {
                  ...prev,
                  items: leftPhotoFilter
                    ? prev.items.filter((item) => item.id !== camisa.id)
                    : prev.items.map((item) =>
                        item.id === camisa.id ? { ...item, tem_foto: true } : item,
                      ),
                  total: leftPhotoFilter
                    ? Math.max(0, prev.total - 1)
                    : prev.total,
                }
              : prev,
          );
          setCatalogFeedback({
            type: 'warning',
            message: `Fotografia da camisa #${camisa.id} salva no PostgreSQL, mas não foi possível recarregar a listagem imediatamente. Use "Atualizar lista".`,
          });
        }
      } catch (error) {
        if (!isMountedRef.current) {
          return;
        }
        photoUploadAbortRef.current = null;
        if (!(error instanceof DOMException && error.name === 'AbortError')) {
          const msg = `Falha inesperada ao enviar fotografia da camisa #${camisa.id}.`;
          setPhotoError(msg);
          setCatalogFeedback({ type: 'error', message: msg });
        }
      } finally {
        photoUploadLockRef.current = false;
        if (isMountedRef.current) {
          setUploadingPhotoId(null);
        }
      }
    },
    [activeFilters, clearPhotoSelection, loadCamisas],
  );

  const handleRequestRemovePhoto = useCallback(
    (camisaId: number): void => {
      if (
        isSavingEdit ||
        deletingId !== null ||
        uploadingPhotoId !== null ||
        removingPhotoId !== null ||
        photoPreparingId !== null
      ) {
        return;
      }
      resetCardPanels();
      setCatalogFeedback(null);
      setConfirmingRemovePhotoId(camisaId);
    },
    [
      deletingId,
      isSavingEdit,
      photoPreparingId,
      removingPhotoId,
      resetCardPanels,
      uploadingPhotoId,
    ],
  );

  const handleCancelRemovePhoto = useCallback((): void => {
    if (removingPhotoId !== null) {
      return;
    }
    setConfirmingRemovePhotoId(null);
  }, [removingPhotoId]);

  const handleConfirmRemovePhoto = useCallback(
    async (camisa: CamisaItem): Promise<void> => {
      if (
        photoRemoveLockRef.current ||
        photoUploadLockRef.current ||
        editLockRef.current ||
        deleteLockRef.current
      ) {
        return;
      }
      photoRemoveLockRef.current = true;
      setRemovingPhotoId(camisa.id);
      setCatalogFeedback(null);

      const controller = new AbortController();
      photoRemoveAbortRef.current = controller;

      try {
        const result = await removerFotoCamisa(camisa.id, {
          signal: controller.signal,
        });
        if (!isMountedRef.current || controller.signal.aborted) {
          return;
        }
        photoRemoveAbortRef.current = null;
        if (!result.ok) {
          setCatalogFeedback({
            type: 'error',
            message: result.message,
          });
          if (result.kind === 'not_found') {
            setConfirmingRemovePhotoId(null);
            await loadCamisas({
              filters: activeFilters,
              preserveErrorBanner: true,
            });
          }
          return;
        }

        setConfirmingRemovePhotoId(null);
        setPhotoVersions((prev) => ({
          ...prev,
          [camisa.id]: (prev[camisa.id] ?? 0) + 1,
        }));
        setPhotoLoadErrors((prev) => {
          if (!prev[camisa.id]) {
            return prev;
          }
          const next = { ...prev };
          delete next[camisa.id];
          return next;
        });

        const refreshed = await loadCamisas({
          filters: activeFilters,
          preserveErrorBanner: true,
        });
        if (!isMountedRef.current) {
          return;
        }

        const leftPhotoFilter = activeFilters.foto === 'com';

        if (refreshed) {
          setCatalogFeedback({
            type: 'success',
            message: leftPhotoFilter
              ? `Fotografia da camisa #${camisa.id} (${camisa.equipe}) removida. Os dados da camisa foram preservados. Como o filtro “Com foto” está ativo, a camisa saiu da visualização atual.`
              : `Fotografia da camisa #${camisa.id} (${camisa.equipe}) removida. Os dados da camisa foram preservados.`,
          });
        } else {
          setCatalogState((prev) =>
            prev.status === 'loaded'
              ? {
                  ...prev,
                  items: leftPhotoFilter
                    ? prev.items.filter((item) => item.id !== camisa.id)
                    : prev.items.map((item) =>
                        item.id === camisa.id ? { ...item, tem_foto: false } : item,
                      ),
                  total: leftPhotoFilter
                    ? Math.max(0, prev.total - 1)
                    : prev.total,
                }
              : prev,
          );
          setCatalogFeedback({
            type: 'warning',
            message: `Fotografia da camisa #${camisa.id} removida no PostgreSQL, mas não foi possível atualizar a listagem imediatamente. Use "Atualizar lista".`,
          });
        }
      } catch (error) {
        if (!isMountedRef.current) {
          return;
        }
        photoRemoveAbortRef.current = null;
        if (!(error instanceof DOMException && error.name === 'AbortError')) {
          setCatalogFeedback({
            type: 'error',
            message: `Falha inesperada ao remover a fotografia da camisa #${camisa.id}.`,
          });
        }
      } finally {
        photoRemoveLockRef.current = false;
        if (isMountedRef.current) {
          setRemovingPhotoId(null);
        }
      }
    },
    [activeFilters, loadCamisas],
  );

  const handlePhotoImageError = useCallback((camisaId: number): void => {
    setPhotoLoadErrors((prev) =>
      prev[camisaId] ? prev : { ...prev, [camisaId]: true },
    );
  }, []);

  const handlePhotoImageLoad = useCallback((camisaId: number): void => {
    setPhotoLoadErrors((prev) => {
      if (!prev[camisaId]) {
        return prev;
      }
      const next = { ...prev };
      delete next[camisaId];
      return next;
    });
  }, []);

  const handleRetryPhotoLoad = useCallback((camisaId: number): void => {
    setPhotoLoadErrors((prev) => {
      const next = { ...prev };
      delete next[camisaId];
      return next;
    });
    setPhotoVersions((prev) => ({
      ...prev,
      [camisaId]: (prev[camisaId] ?? 0) + 1,
    }));
  }, []);

  const isLoading = viewState.status === 'loading';
  const isCatalogLoading = catalogState.status === 'loading';
  const isCatalogMutating =
    isSavingEdit ||
    deletingId !== null ||
    uploadingPhotoId !== null ||
    removingPhotoId !== null ||
    photoPreparingId !== null;
  const activeListUrl = buildCamisasListUrl(activeFilters);
  const filtersAreNarrowing = hasNarrowingFilter(activeFilters);
  const filtersOrSortActive = hasActiveFilterOrSort(activeFilters);
  const showClearFilterAction =
    hasActiveFilterOrSort(filterDraft) || filtersOrSortActive;
  const activeCriteriaSummary = formatActiveCriteriaSummary(activeFilters);
  const catalogPagination =
    catalogState.status === 'loaded'
      ? getPaginationMetrics(
          catalogState.total,
          catalogState.limit,
          catalogState.offset,
          catalogState.items.length,
        )
      : null;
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
            <a className="top-nav-link" href="#catalogo-camisas">
              Catálogo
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
                <span>Catálogo inicial</span>
              </p>
              <h1 className="hero-title">Bem-vindo ao TeamKitCollection</h1>
              <p className="hero-description">
                Organize sua coleção de camisas esportivas por clube ou seleção,
                temporada, modelo e estado de conservação em uma interface web
                portátil integrada à API FastAPI e ao PostgreSQL local.
              </p>
              <p className="hero-note">
                Cadastre, pesquise, edite ou remova peças no catálogo abaixo ou
                utilize o painel de verificação manual de{' '}
                <span className="mono-inline">{HEALTH_ENDPOINT}</span> sem
                simular conectividade quando o backend não estiver ativo.
              </p>
              <div className="hero-actions">
                <a className="btn-primary" href="#catalogo-camisas">
                  Ir para o catálogo
                </a>
                <a className="btn-secondary" href="#painel-estado">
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
          id="catalogo-camisas"
          className="catalog-section"
          aria-labelledby="titulo-catalogo-camisas"
        >
          <div className="panel-intro">
            <p className="intro-meta">
              <span>Catálogo real</span>
              <span aria-hidden="true">·</span>
              <span>Mesma origem</span>
              <span aria-hidden="true">·</span>
              <span className="mono-inline">{CAMISAS_ENDPOINT}</span>
            </p>
            <h2 id="titulo-catalogo-camisas" className="section-heading-lg">
              Catálogo de camisas
            </h2>
            <p className="page-subtitle">
              Cadastre, pesquise, edite e exclua camisas persistidas no
              PostgreSQL. Corte inicial de uso estritamente local no
              laboratório, sem autenticação (inadequado para publicação externa
              ou produção).
            </p>
          </div>

          <div className="catalog-layout">
            <div className="catalog-form-card">
              <h3 className="catalog-card-heading">Cadastrar camisa</h3>
              <p className="catalog-card-note">
                Preencha os quatro campos obrigatórios. Após salvar, o sistema
                consulta a API para exibir a lista atualizada.
              </p>

              <form
                className="catalog-form"
                onSubmit={(event) => void handleCreateCamisa(event)}
                noValidate
              >
                <div className="form-field">
                  <label htmlFor="camisa-equipe" className="form-label">
                    Equipe (clube ou seleção)
                  </label>
                  <input
                    id="camisa-equipe"
                    name="equipe"
                    type="text"
                    className={`form-input${fieldErrors.equipe ? ' form-input--invalid' : ''}`}
                    value={draft.equipe}
                    onChange={(event) =>
                      handleFieldChange('equipe', event.target.value)
                    }
                    maxLength={120}
                    required
                    disabled={isSubmitting}
                    aria-invalid={Boolean(fieldErrors.equipe)}
                    aria-describedby={
                      fieldErrors.equipe
                        ? 'camisa-equipe-erro'
                        : 'camisa-equipe-ajuda'
                    }
                    placeholder="Ex.: Seleção Brasileira ou Grêmio"
                  />
                  <span id="camisa-equipe-ajuda" className="form-hint">
                    Obrigatório · 1 a 120 caracteres
                  </span>
                  {fieldErrors.equipe && (
                    <span
                      id="camisa-equipe-erro"
                      className="form-error"
                      role="alert"
                    >
                      {fieldErrors.equipe}
                    </span>
                  )}
                </div>

                <div className="form-field">
                  <label htmlFor="camisa-temporada" className="form-label">
                    Temporada
                  </label>
                  <input
                    id="camisa-temporada"
                    name="temporada"
                    type="text"
                    className={`form-input${fieldErrors.temporada ? ' form-input--invalid' : ''}`}
                    value={draft.temporada}
                    onChange={(event) =>
                      handleFieldChange('temporada', event.target.value)
                    }
                    maxLength={24}
                    required
                    disabled={isSubmitting}
                    aria-invalid={Boolean(fieldErrors.temporada)}
                    aria-describedby={
                      fieldErrors.temporada
                        ? 'camisa-temporada-erro'
                        : 'camisa-temporada-ajuda'
                    }
                    placeholder="Ex.: 2025 ou 2025/26"
                  />
                  <span id="camisa-temporada-ajuda" className="form-hint">
                    Obrigatório · 1 a 24 caracteres
                  </span>
                  {fieldErrors.temporada && (
                    <span
                      id="camisa-temporada-erro"
                      className="form-error"
                      role="alert"
                    >
                      {fieldErrors.temporada}
                    </span>
                  )}
                </div>

                <div className="form-field">
                  <label htmlFor="camisa-modelo" className="form-label">
                    Modelo
                  </label>
                  <input
                    id="camisa-modelo"
                    name="modelo"
                    type="text"
                    className={`form-input${fieldErrors.modelo ? ' form-input--invalid' : ''}`}
                    value={draft.modelo}
                    onChange={(event) =>
                      handleFieldChange('modelo', event.target.value)
                    }
                    maxLength={80}
                    required
                    disabled={isSubmitting}
                    aria-invalid={Boolean(fieldErrors.modelo)}
                    aria-describedby={
                      fieldErrors.modelo
                        ? 'camisa-modelo-erro'
                        : 'camisa-modelo-ajuda'
                    }
                    placeholder="Ex.: titular, reserva ou especial"
                  />
                  <span id="camisa-modelo-ajuda" className="form-hint">
                    Obrigatório · 1 a 80 caracteres
                  </span>
                  {fieldErrors.modelo && (
                    <span
                      id="camisa-modelo-erro"
                      className="form-error"
                      role="alert"
                    >
                      {fieldErrors.modelo}
                    </span>
                  )}
                </div>

                <div className="form-field">
                  <label htmlFor="camisa-conservacao" className="form-label">
                    Estado de conservação
                  </label>
                  <select
                    id="camisa-conservacao"
                    name="conservacao"
                    className={`form-select${fieldErrors.conservacao ? ' form-input--invalid' : ''}`}
                    value={draft.conservacao}
                    onChange={(event) =>
                      handleFieldChange('conservacao', event.target.value)
                    }
                    required
                    disabled={isSubmitting}
                    aria-invalid={Boolean(fieldErrors.conservacao)}
                    aria-describedby={
                      fieldErrors.conservacao
                        ? 'camisa-conservacao-erro'
                        : undefined
                    }
                  >
                    <option value="">Selecione a conservação</option>
                    {CONSERVACAO_VALUES.map((option) => (
                      <option key={option} value={option}>
                        {CONSERVACAO_LABELS[option]}
                      </option>
                    ))}
                  </select>
                  {fieldErrors.conservacao && (
                    <span
                      id="camisa-conservacao-erro"
                      className="form-error"
                      role="alert"
                    >
                      {fieldErrors.conservacao}
                    </span>
                  )}
                </div>

                {formFeedback && (
                  <div
                    className={`form-feedback form-feedback--${formFeedback.type}`}
                    role={formFeedback.type === 'error' ? 'alert' : 'status'}
                    aria-live="polite"
                  >
                    {formFeedback.message}
                  </div>
                )}

                <div className="form-actions">
                  <button
                    type="submit"
                    className="btn-primary"
                    disabled={isSubmitting}
                  >
                    {isSubmitting ? 'Salvando...' : 'Salvar'}
                  </button>
                </div>
              </form>
            </div>

            <div
              className="catalog-list-card"
              aria-live="polite"
              aria-busy={isCatalogLoading || isCatalogMutating}
            >
              <div className="catalog-list-header">
                <div>
                  <h3 className="catalog-card-heading">Camisas cadastradas</h3>
                  <p className="catalog-list-count tabular-value">
                    {catalogState.status === 'loaded' && catalogPagination
                      ? catalogState.total === 0
                        ? `0 registros encontrados · Ordem: ${ORDEM_CATALOGO_LABELS[activeFilters.ordem]}`
                        : `Mostrando ${catalogPagination.rangeStart}–${catalogPagination.rangeEnd} de ${catalogState.total} ${catalogState.total === 1 ? 'registro' : 'registros'} · Página ${catalogPagination.currentPage} de ${catalogPagination.totalPages} · Ordem: ${ORDEM_CATALOGO_LABELS[activeFilters.ordem]}`
                      : catalogState.status === 'loading'
                        ? `Consultando ${activeListUrl}...`
                        : 'Consulta indisponível no momento'}
                  </p>
                </div>
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => void loadCamisas({ filters: activeFilters })}
                  disabled={isCatalogLoading || isCatalogMutating}
                >
                  {isCatalogLoading ? 'Atualizando...' : 'Atualizar lista'}
                </button>
              </div>

              <form
                className="catalog-search-form"
                role="search"
                aria-label="Pesquisar, filtrar e ordenar camisas no catálogo"
                onSubmit={(event) => void handleFiltersSubmit(event)}
                noValidate
              >
                <div className="catalog-search-row">
                  <div className="catalog-search-field">
                    <label htmlFor="catalogo-busca" className="form-label">
                      Pesquisar por equipe, temporada ou modelo
                    </label>
                    <input
                      id="catalogo-busca"
                      name="q"
                      type="search"
                      className={`form-input${filterError ? ' form-input--invalid' : ''}`}
                      value={filterDraft.query}
                      onChange={(event) => {
                        const nextQuery = event.target.value;
                        setFilterDraft((prev) => ({
                          ...prev,
                          query: nextQuery,
                        }));
                        if (filterError) {
                          setFilterError(null);
                        }
                      }}
                      maxLength={SEARCH_QUERY_MAX_LENGTH}
                      disabled={isCatalogLoading || isCatalogMutating}
                      aria-invalid={Boolean(filterError)}
                      aria-describedby={
                        filterError
                          ? 'catalogo-busca-erro'
                          : 'catalogo-busca-ajuda'
                      }
                      placeholder="Ex.: Brasil, 2025/26 ou titular"
                    />
                  </div>
                </div>

                <div className="catalog-filters-grid">
                  <div className="catalog-filter-field">
                    <label
                      htmlFor="catalogo-filtro-conservacao"
                      className="form-label"
                    >
                      Conservação
                    </label>
                    <select
                      id="catalogo-filtro-conservacao"
                      name="conservacao"
                      className="form-select"
                      value={filterDraft.conservacao}
                      onChange={(event) => {
                        const value = event.target.value as Conservacao | '';
                        setFilterDraft((prev) => ({
                          ...prev,
                          conservacao: value,
                        }));
                        if (filterError) {
                          setFilterError(null);
                        }
                      }}
                      disabled={isCatalogLoading || isCatalogMutating}
                    >
                      <option value="">Todas</option>
                      {CONSERVACAO_VALUES.map((value) => (
                        <option key={value} value={value}>
                          {CONSERVACAO_LABELS[value]}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="catalog-filter-field">
                    <label
                      htmlFor="catalogo-filtro-foto"
                      className="form-label"
                    >
                      Fotografia
                    </label>
                    <select
                      id="catalogo-filtro-foto"
                      name="foto"
                      className="form-select"
                      value={filterDraft.foto}
                      onChange={(event) => {
                        const value = event.target.value as FotoFiltro | '';
                        setFilterDraft((prev) => ({
                          ...prev,
                          foto: value,
                        }));
                        if (filterError) {
                          setFilterError(null);
                        }
                      }}
                      disabled={isCatalogLoading || isCatalogMutating}
                    >
                      <option value="">Todas</option>
                      {FOTO_FILTRO_VALUES.map((value) => (
                        <option key={value} value={value}>
                          {FOTO_FILTRO_LABELS[value]}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="catalog-filter-field">
                    <label
                      htmlFor="catalogo-filtro-ordem"
                      className="form-label"
                    >
                      Ordenação
                    </label>
                    <select
                      id="catalogo-filtro-ordem"
                      name="ordem"
                      className="form-select"
                      value={filterDraft.ordem}
                      onChange={(event) => {
                        const value = event.target.value as OrdemCatalogo;
                        setFilterDraft((prev) => ({
                          ...prev,
                          ordem: value,
                        }));
                        if (filterError) {
                          setFilterError(null);
                        }
                      }}
                      disabled={isCatalogLoading || isCatalogMutating}
                    >
                      {ORDEM_CATALOGO_VALUES.map((value) => (
                        <option key={value} value={value}>
                          {ORDEM_CATALOGO_LABELS[value]}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="catalog-search-actions">
                    <button
                      type="submit"
                      className="btn-primary"
                      disabled={isCatalogLoading || isCatalogMutating}
                    >
                      {isCatalogLoading && filtersOrSortActive
                        ? 'Aplicando...'
                        : 'Aplicar filtros'}
                    </button>
                    {showClearFilterAction && (
                      <button
                        type="button"
                        className="btn-secondary"
                        onClick={() => void handleClearFilters()}
                        disabled={isCatalogLoading || isCatalogMutating}
                      >
                        Limpar filtros
                      </button>
                    )}
                  </div>
                </div>

                <span id="catalogo-busca-ajuda" className="form-hint">
                  Combine busca textual (até {SEARCH_QUERY_MAX_LENGTH}{' '}
                  caracteres), conservação, fotografia e ordenação. Aplicar
                  filtros retorna à página 1 e navega por todo o acervo (
                  {activeFilters.limit} itens por página).
                </span>
                {filterError && (
                  <span
                    id="catalogo-busca-erro"
                    className="form-error"
                    role="alert"
                  >
                    {filterError}
                  </span>
                )}
              </form>

              {filtersOrSortActive && (
                <div className="catalog-filter-banner" role="status">
                  <span className="catalog-filter-text">
                    Critérios ativos:{' '}
                    <strong>{activeCriteriaSummary}</strong>
                    {catalogState.status === 'loaded' && catalogPagination && (
                      <>
                        {' '}
                        <span aria-hidden="true">·</span>{' '}
                        <span className="tabular-value">
                          {catalogState.total}{' '}
                          {catalogState.total === 1
                            ? 'resultado'
                            : 'resultados'}{' '}
                          (página {catalogPagination.currentPage} de{' '}
                          {catalogPagination.totalPages})
                        </span>
                      </>
                    )}
                  </span>
                  <button
                    type="button"
                    className="btn-link-clear"
                    onClick={() => void handleClearFilters()}
                    disabled={isCatalogLoading || isCatalogMutating}
                  >
                    Limpar filtros
                  </button>
                </div>
              )}

              {catalogFeedback && (
                <div
                  className={`form-feedback catalog-feedback form-feedback--${catalogFeedback.type}`}
                  role={catalogFeedback.type === 'error' ? 'alert' : 'status'}
                  aria-live="polite"
                >
                  {catalogFeedback.message}
                </div>
              )}

              {catalogState.status === 'loading' && (
                <div className="catalog-state-box">
                  <p className="catalog-state-title">
                    Carregando catálogo de camisas
                  </p>
                  <p className="catalog-state-text">
                    Consultando{' '}
                    <span className="mono-inline">GET {activeListUrl}</span> na
                    mesma origem...
                  </p>
                </div>
              )}

              {catalogState.status === 'error' && (
                <div className="catalog-state-box catalog-state-box--error">
                  <p className="catalog-state-title">
                    Não foi possível carregar o catálogo
                    {catalogState.httpStatus !== null
                      ? ` (HTTP ${catalogState.httpStatus})`
                      : ''}
                  </p>
                  <p className="catalog-state-text">{catalogState.message}</p>
                  <div className="catalog-state-actions">
                    <button
                      type="button"
                      className="btn-secondary"
                      onClick={() => void loadCamisas({ filters: activeFilters })}
                    >
                      Tentar novamente
                    </button>
                    {filtersOrSortActive && (
                      <button
                        type="button"
                        className="btn-secondary"
                        onClick={() => void handleClearFilters()}
                      >
                        Limpar filtros
                      </button>
                    )}
                  </div>
                </div>
              )}

              {catalogState.status === 'loaded' &&
                catalogState.items.length === 0 && (
                  <div className="catalog-state-box">
                    <p className="catalog-state-title">
                      {catalogState.total > 0
                        ? 'Esta página não possui mais registros'
                        : filtersAreNarrowing
                          ? 'Nenhuma camisa encontrada para os filtros aplicados'
                          : 'Nenhuma camisa cadastrada ainda'}
                    </p>
                    <p className="catalog-state-text">
                      {catalogState.total > 0
                        ? `Existem ${catalogState.total} registros para a consulta atual, mas o deslocamento (offset ${catalogState.offset}) ficou além da última página.`
                        : filtersAreNarrowing
                          ? `Nenhum registro no PostgreSQL corresponde à combinação atual (${activeCriteriaSummary}). Ajuste os critérios, clique em Aplicar filtros ou limpe os filtros para ver todo o catálogo.`
                          : 'O banco PostgreSQL retornou uma lista vazia. Utilize o formulário ao lado para registrar a primeira camisa no catálogo real.'}
                    </p>
                    {(catalogState.total > 0 || filtersAreNarrowing) && (
                      <div className="catalog-state-actions">
                        {catalogState.total > 0 && (
                          <button
                            type="button"
                            className="btn-secondary"
                            onClick={() => void handlePageOffsetChange(0)}
                            disabled={isCatalogLoading || isCatalogMutating}
                          >
                            Voltar para a primeira página
                          </button>
                        )}
                        {filtersAreNarrowing && (
                          <button
                            type="button"
                            className="btn-secondary"
                            onClick={() => void handleClearFilters()}
                            disabled={isCatalogLoading || isCatalogMutating}
                          >
                            Limpar filtros
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                )}

              {catalogState.status === 'loaded' &&
                catalogState.items.length > 0 && (
                  <ul className="catalog-cards-grid">
                    {catalogState.items.map((camisa) => {
                      const isEditing = editingId === camisa.id;
                      const isConfirmingDelete =
                        confirmingDeleteId === camisa.id;
                      const isDeletingThis = deletingId === camisa.id;
                      const isPhotoPanelOpen =
                        activePhotoCamisaId === camisa.id;
                      const isConfirmingRemovePhoto =
                        confirmingRemovePhotoId === camisa.id;
                      const isUploadingPhotoThis =
                        uploadingPhotoId === camisa.id;
                      const isRemovingPhotoThis = removingPhotoId === camisa.id;
                      const isPreparingPhotoThis =
                        photoPreparingId === camisa.id;
                      const cardPhotoSelection =
                        photoSelection?.camisaId === camisa.id
                          ? photoSelection
                          : null;
                      const hasPhotoLoadError = Boolean(
                        photoLoadErrors[camisa.id],
                      );
                      const photoUrl = camisa.tem_foto
                        ? getCamisaFotoUrl(camisa.id, photoVersions[camisa.id])
                        : null;

                      return (
                        <li
                          key={camisa.id}
                          className={`jersey-card${isEditing || isPhotoPanelOpen ? ' jersey-card--editing' : ''}`}
                        >
                          <div
                            className={`jersey-card-art${camisa.tem_foto && !hasPhotoLoadError ? ' jersey-card-art--photo' : ''}`}
                          >
                            {photoUrl && !hasPhotoLoadError ? (
                              <img
                                className="jersey-card-photo"
                                src={photoUrl}
                                alt={`Fotografia da camisa ${camisa.equipe} (${camisa.temporada} · ${camisa.modelo})`}
                                referrerPolicy="no-referrer"
                                loading="lazy"
                                decoding="async"
                                onError={() => handlePhotoImageError(camisa.id)}
                                onLoad={() => handlePhotoImageLoad(camisa.id)}
                              />
                            ) : (
                              <div className="jersey-card-placeholder">
                                <JerseyCardEmblem
                                  conservacao={camisa.conservacao}
                                />
                                <span className="jersey-art-placeholder-label">
                                  {camisa.tem_foto && hasPhotoLoadError
                                    ? 'Não foi possível carregar a fotografia'
                                    : 'Sem fotografia'}
                                </span>
                                {camisa.tem_foto && hasPhotoLoadError && (
                                  <button
                                    type="button"
                                    className="btn-link-clear"
                                    onClick={() =>
                                      handleRetryPhotoLoad(camisa.id)
                                    }
                                    disabled={isCatalogMutating}
                                  >
                                    Tentar exibir novamente
                                  </button>
                                )}
                              </div>
                            )}
                          </div>

                          {isEditing ? (
                            <form
                              className="jersey-edit-form"
                              onSubmit={(event) =>
                                void handleSaveEdit(event, camisa.id)
                              }
                              noValidate
                            >
                              <div className="jersey-edit-header">
                                <span className="jersey-edit-kicker tabular-value">
                                  Editando camisa #{camisa.id}
                                </span>
                              </div>

                              <div className="form-field">
                                <label
                                  htmlFor={`edit-equipe-${camisa.id}`}
                                  className="form-label"
                                >
                                  Equipe
                                </label>
                                <input
                                  id={`edit-equipe-${camisa.id}`}
                                  name="equipe"
                                  type="text"
                                  className={`form-input${editErrors.equipe ? ' form-input--invalid' : ''}`}
                                  value={editDraft.equipe}
                                  onChange={(event) =>
                                    handleEditFieldChange(
                                      'equipe',
                                      event.target.value,
                                    )
                                  }
                                  maxLength={120}
                                  required
                                  disabled={isSavingEdit}
                                  aria-invalid={Boolean(editErrors.equipe)}
                                  aria-describedby={
                                    editErrors.equipe
                                      ? `edit-equipe-erro-${camisa.id}`
                                      : undefined
                                  }
                                />
                                {editErrors.equipe && (
                                  <span
                                    id={`edit-equipe-erro-${camisa.id}`}
                                    className="form-error"
                                    role="alert"
                                  >
                                    {editErrors.equipe}
                                  </span>
                                )}
                              </div>

                              <div className="form-field">
                                <label
                                  htmlFor={`edit-temporada-${camisa.id}`}
                                  className="form-label"
                                >
                                  Temporada
                                </label>
                                <input
                                  id={`edit-temporada-${camisa.id}`}
                                  name="temporada"
                                  type="text"
                                  className={`form-input${editErrors.temporada ? ' form-input--invalid' : ''}`}
                                  value={editDraft.temporada}
                                  onChange={(event) =>
                                    handleEditFieldChange(
                                      'temporada',
                                      event.target.value,
                                    )
                                  }
                                  maxLength={24}
                                  required
                                  disabled={isSavingEdit}
                                  aria-invalid={Boolean(editErrors.temporada)}
                                  aria-describedby={
                                    editErrors.temporada
                                      ? `edit-temporada-erro-${camisa.id}`
                                      : undefined
                                  }
                                />
                                {editErrors.temporada && (
                                  <span
                                    id={`edit-temporada-erro-${camisa.id}`}
                                    className="form-error"
                                    role="alert"
                                  >
                                    {editErrors.temporada}
                                  </span>
                                )}
                              </div>

                              <div className="form-field">
                                <label
                                  htmlFor={`edit-modelo-${camisa.id}`}
                                  className="form-label"
                                >
                                  Modelo
                                </label>
                                <input
                                  id={`edit-modelo-${camisa.id}`}
                                  name="modelo"
                                  type="text"
                                  className={`form-input${editErrors.modelo ? ' form-input--invalid' : ''}`}
                                  value={editDraft.modelo}
                                  onChange={(event) =>
                                    handleEditFieldChange(
                                      'modelo',
                                      event.target.value,
                                    )
                                  }
                                  maxLength={80}
                                  required
                                  disabled={isSavingEdit}
                                  aria-invalid={Boolean(editErrors.modelo)}
                                  aria-describedby={
                                    editErrors.modelo
                                      ? `edit-modelo-erro-${camisa.id}`
                                      : undefined
                                  }
                                />
                                {editErrors.modelo && (
                                  <span
                                    id={`edit-modelo-erro-${camisa.id}`}
                                    className="form-error"
                                    role="alert"
                                  >
                                    {editErrors.modelo}
                                  </span>
                                )}
                              </div>

                              <div className="form-field">
                                <label
                                  htmlFor={`edit-conservacao-${camisa.id}`}
                                  className="form-label"
                                >
                                  Conservação
                                </label>
                                <select
                                  id={`edit-conservacao-${camisa.id}`}
                                  name="conservacao"
                                  className={`form-select${editErrors.conservacao ? ' form-input--invalid' : ''}`}
                                  value={editDraft.conservacao}
                                  onChange={(event) =>
                                    handleEditFieldChange(
                                      'conservacao',
                                      event.target.value,
                                    )
                                  }
                                  required
                                  disabled={isSavingEdit}
                                  aria-invalid={Boolean(editErrors.conservacao)}
                                  aria-describedby={
                                    editErrors.conservacao
                                      ? `edit-conservacao-erro-${camisa.id}`
                                      : undefined
                                  }
                                >
                                  <option value="">
                                    Selecione a conservação
                                  </option>
                                  {CONSERVACAO_VALUES.map((option) => (
                                    <option key={option} value={option}>
                                      {CONSERVACAO_LABELS[option]}
                                    </option>
                                  ))}
                                </select>
                                {editErrors.conservacao && (
                                  <span
                                    id={`edit-conservacao-erro-${camisa.id}`}
                                    className="form-error"
                                    role="alert"
                                  >
                                    {editErrors.conservacao}
                                  </span>
                                )}
                              </div>

                              <div className="jersey-card-actions">
                                <button
                                  type="submit"
                                  className="btn-primary"
                                  disabled={isSavingEdit}
                                >
                                  {isSavingEdit
                                    ? 'Salvando...'
                                    : 'Salvar alterações'}
                                </button>
                                <button
                                  type="button"
                                  className="btn-secondary"
                                  onClick={handleCancelEdit}
                                  disabled={isSavingEdit}
                                >
                                  Cancelar
                                </button>
                              </div>
                            </form>
                          ) : (
                            <div className="jersey-card-body">
                              <h4 className="jersey-card-title">
                                {camisa.equipe}
                              </h4>
                              <p className="jersey-card-sub">
                                <span>{camisa.modelo}</span>
                                <span aria-hidden="true">·</span>
                                <span className="tabular-value">
                                  {camisa.temporada}
                                </span>
                              </p>
                              <dl className="jersey-card-meta">
                                <div>
                                  <dt>Conservação</dt>
                                  <dd>
                                    {CONSERVACAO_LABELS[camisa.conservacao]}
                                  </dd>
                                </div>
                                <div>
                                  <dt>Registro</dt>
                                  <dd className="tabular-value">
                                    #{camisa.id}
                                  </dd>
                                </div>
                                <div>
                                  <dt>Fotografia</dt>
                                  <dd>
                                    {camisa.tem_foto
                                      ? 'Adicionada'
                                      : 'Sem foto'}
                                  </dd>
                                </div>
                                <div>
                                  <dt>Cadastrada em</dt>
                                  <dd className="tabular-value">
                                    {formatTimestamp(camisa.created_at)}
                                  </dd>
                                </div>
                              </dl>

                              {isPhotoPanelOpen ? (
                                <div
                                  className="jersey-photo-panel"
                                  role="region"
                                  aria-label={`${camisa.tem_foto ? 'Substituir' : 'Adicionar'} fotografia da camisa #${camisa.id}`}
                                >
                                  <div className="form-field">
                                    <label
                                      htmlFor={`foto-input-${camisa.id}`}
                                      className="form-label"
                                    >
                                      {camisa.tem_foto
                                        ? 'Substituir fotografia (JPEG ou PNG)'
                                        : 'Selecionar fotografia (JPEG ou PNG)'}
                                    </label>
                                    <input
                                      id={`foto-input-${camisa.id}`}
                                      name={`foto-${camisa.id}`}
                                      type="file"
                                      accept="image/jpeg,image/png,.jpg,.jpeg,.png"
                                      className="jersey-file-input"
                                      onChange={(event) =>
                                        void handleSelectPhotoFile(
                                          camisa.id,
                                          event,
                                        )
                                      }
                                      disabled={
                                        isUploadingPhotoThis ||
                                        isPreparingPhotoThis
                                      }
                                      aria-describedby={`foto-ajuda-${camisa.id}`}
                                    />
                                    <span
                                      id={`foto-ajuda-${camisa.id}`}
                                      className="form-hint"
                                    >
                                      Aceita JPEG ou PNG até 2 MiB (com
                                      redimensionamento local automático se
                                      necessário).
                                    </span>
                                  </div>

                                  {isPreparingPhotoThis && (
                                    <p
                                      className="jersey-photo-status"
                                      role="status"
                                    >
                                      Validando e preparando imagem no
                                      navegador...
                                    </p>
                                  )}

                                  {photoError && (
                                    <div
                                      className="form-feedback form-feedback--error"
                                      role="alert"
                                    >
                                      {photoError}
                                    </div>
                                  )}

                                  {cardPhotoSelection && (
                                    <div className="jersey-photo-preview">
                                      <img
                                        src={cardPhotoSelection.previewUrl}
                                        alt={`Pré-visualização da fotografia selecionada para a camisa #${camisa.id}`}
                                        className="jersey-photo-preview-img"
                                      />
                                      <p className="jersey-photo-preview-meta tabular-value">
                                        {cardPhotoSelection.prepared.contentType}{' '}
                                        ·{' '}
                                        {formatBytesLabel(
                                          cardPhotoSelection.prepared.bytes,
                                        )}{' '}
                                        · {cardPhotoSelection.prepared.width}×
                                        {cardPhotoSelection.prepared.height} px
                                        {cardPhotoSelection.prepared
                                          .compressedLocally
                                          ? ` (reduzida localmente de ${formatBytesLabel(cardPhotoSelection.prepared.originalBytes)})`
                                          : ''}
                                      </p>
                                    </div>
                                  )}

                                  <div className="jersey-card-actions">
                                    <button
                                      type="button"
                                      className="btn-primary"
                                      onClick={() =>
                                        void handleUploadPhoto(camisa)
                                      }
                                      disabled={
                                        !cardPhotoSelection ||
                                        isUploadingPhotoThis ||
                                        isPreparingPhotoThis
                                      }
                                    >
                                      {isUploadingPhotoThis
                                        ? 'Enviando foto...'
                                        : camisa.tem_foto
                                          ? 'Confirmar substituição'
                                          : 'Enviar foto'}
                                    </button>
                                    <button
                                      type="button"
                                      className="btn-secondary"
                                      onClick={handleCancelPhotoPanel}
                                      disabled={isUploadingPhotoThis}
                                    >
                                      Cancelar
                                    </button>
                                  </div>
                                </div>
                              ) : isConfirmingRemovePhoto ? (
                                <div
                                  className="jersey-delete-confirm"
                                  role="region"
                                  aria-label={`Confirmar remoção da fotografia da camisa #${camisa.id}`}
                                >
                                  <p className="jersey-delete-prompt">
                                    Remover apenas a fotografia da camisa{' '}
                                    <strong className="tabular-value">
                                      #{camisa.id}
                                    </strong>{' '}
                                    ({camisa.equipe})? Os dados da camisa serão
                                    mantidos.
                                  </p>
                                  <div className="jersey-card-actions">
                                    <button
                                      type="button"
                                      className="btn-danger"
                                      onClick={() =>
                                        void handleConfirmRemovePhoto(camisa)
                                      }
                                      disabled={isRemovingPhotoThis}
                                    >
                                      {isRemovingPhotoThis
                                        ? 'Removendo...'
                                        : 'Confirmar remoção'}
                                    </button>
                                    <button
                                      type="button"
                                      className="btn-secondary"
                                      onClick={handleCancelRemovePhoto}
                                      disabled={isRemovingPhotoThis}
                                    >
                                      Cancelar
                                    </button>
                                  </div>
                                </div>
                              ) : isConfirmingDelete ? (
                                <div
                                  className="jersey-delete-confirm"
                                  role="region"
                                  aria-label={`Confirmar exclusão da camisa #${camisa.id}`}
                                >
                                  <p className="jersey-delete-prompt">
                                    Excluir definitivamente{' '}
                                    <strong className="tabular-value">
                                      #{camisa.id}
                                    </strong>{' '}
                                    — {camisa.equipe} ({camisa.temporada} ·{' '}
                                    {camisa.modelo})?
                                  </p>
                                  <div className="jersey-card-actions">
                                    <button
                                      type="button"
                                      className="btn-danger"
                                      onClick={() =>
                                        void handleConfirmDelete(camisa)
                                      }
                                      disabled={isDeletingThis}
                                    >
                                      {isDeletingThis
                                        ? 'Excluindo...'
                                        : 'Confirmar exclusão'}
                                    </button>
                                    <button
                                      type="button"
                                      className="btn-secondary"
                                      onClick={handleCancelDelete}
                                      disabled={isDeletingThis}
                                    >
                                      Cancelar
                                    </button>
                                  </div>
                                </div>
                              ) : (
                                <div className="jersey-card-controls">
                                  <div className="jersey-photo-actions">
                                    <button
                                      type="button"
                                      className="btn-secondary"
                                      onClick={() =>
                                        handleOpenPhotoPanel(camisa.id)
                                      }
                                      disabled={isCatalogMutating}
                                    >
                                      {camisa.tem_foto
                                        ? 'Substituir foto'
                                        : 'Adicionar foto'}
                                    </button>
                                    {camisa.tem_foto && (
                                      <button
                                        type="button"
                                        className="btn-secondary btn-secondary--danger"
                                        onClick={() =>
                                          handleRequestRemovePhoto(camisa.id)
                                        }
                                        disabled={isCatalogMutating}
                                      >
                                        Remover foto
                                      </button>
                                    )}
                                  </div>
                                  <div className="jersey-card-actions">
                                    <button
                                      type="button"
                                      className="btn-secondary"
                                      onClick={() => handleStartEdit(camisa)}
                                      disabled={isCatalogMutating}
                                    >
                                      Editar
                                    </button>
                                    <button
                                      type="button"
                                      className="btn-secondary btn-secondary--danger"
                                      onClick={() =>
                                        handleRequestDelete(camisa.id)
                                      }
                                      disabled={isCatalogMutating}
                                    >
                                      Excluir
                                    </button>
                                  </div>
                                </div>
                              )}
                            </div>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                )}

              {catalogState.status === 'loaded' && catalogState.total > 0 && (
                <Paginacao
                  total={catalogState.total}
                  limit={catalogState.limit}
                  offset={catalogState.offset}
                  itemCount={catalogState.items.length}
                  disabled={isCatalogLoading || isCatalogMutating}
                  onOffsetChange={(nextOffset) =>
                    void handlePageOffsetChange(nextOffset)
                  }
                  onLimitChange={(nextLimit) =>
                    void handlePageLimitChange(nextLimit)
                  }
                />
              )}
            </div>
          </div>
        </section>

        <section
          id="visao-geral"
          className="overview-section"
          aria-labelledby="titulo-visao-geral"
        >
          <h2 id="titulo-visao-geral" className="section-heading">
            Estrutura desta versão
          </h2>
          <div className="overview-grid">
            <div className="overview-item">
              <h3 className="overview-title">01. Catálogo gerenciável</h3>
              <p className="overview-text">
                Cadastro, pesquisa literal, edição dos quatro campos, fotografia
                JPEG/PNG e exclusão com confirmação explícita no PostgreSQL.
              </p>
            </div>
            <div className="overview-item">
              <h3 className="overview-title">02. Execução local portátil</h3>
              <p className="overview-text">
                Interface React e TypeScript estática servida localmente em
                loopback, preservando estado e dados após recarregar a página.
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
