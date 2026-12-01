export const CAMISAS_ENDPOINT = '/api/v1/camisas' as const;
export const CLIENT_CAMISAS_TIMEOUT_MS = 8000;
export const CLIENT_FOTO_TIMEOUT_MS = 15000;
export const SEARCH_QUERY_MAX_LENGTH = 80;
export const FOTO_MAX_BYTES = 2 * 1024 * 1024;
export const MIN_PAGE_LIMIT = 1;
export const DEFAULT_PAGE_LIMIT = 20;
export const MAX_PAGE_LIMIT = 100;
export const PAGE_LIMIT_OPTIONS = [20, 50, 100] as const;

export const ALLOWED_FOTO_MIME_TYPES = ['image/jpeg', 'image/png'] as const;
export type FotoMimeType = (typeof ALLOWED_FOTO_MIME_TYPES)[number];

export const CONSERVACAO_VALUES = [
  'nova',
  'excelente',
  'boa',
  'regular',
] as const;

export type Conservacao = (typeof CONSERVACAO_VALUES)[number];

export const CONSERVACAO_LABELS: Readonly<Record<Conservacao, string>> = {
  nova: 'Nova',
  excelente: 'Excelente',
  boa: 'Boa',
  regular: 'Regular',
};

export const FOTO_FILTRO_VALUES = ['com', 'sem'] as const;
export type FotoFiltro = (typeof FOTO_FILTRO_VALUES)[number];

export const FOTO_FILTRO_LABELS: Readonly<Record<FotoFiltro, string>> = {
  com: 'Com foto',
  sem: 'Sem foto',
};

export const ORDEM_CATALOGO_VALUES = [
  'recentes',
  'antigas',
  'equipe_az',
] as const;
export type OrdemCatalogo = (typeof ORDEM_CATALOGO_VALUES)[number];

export const ORDEM_CATALOGO_LABELS: Readonly<Record<OrdemCatalogo, string>> = {
  recentes: 'Mais recentes',
  antigas: 'Mais antigas',
  equipe_az: 'Equipe (A–Z)',
};

export interface CatalogFilters {
  readonly query: string;
  readonly conservacao: Conservacao | '';
  readonly foto: FotoFiltro | '';
  readonly ordem: OrdemCatalogo;
  readonly limit: number;
  readonly offset: number;
}

export const DEFAULT_CATALOG_FILTERS: CatalogFilters = {
  query: '',
  conservacao: '',
  foto: '',
  ordem: 'recentes',
  limit: DEFAULT_PAGE_LIMIT,
  offset: 0,
};

export interface CamisaCreatePayload {
  readonly equipe: string;
  readonly temporada: string;
  readonly modelo: string;
  readonly conservacao: Conservacao;
}

export type CamisaUpdatePayload = CamisaCreatePayload;

export interface CamisaFormDraft {
  readonly equipe: string;
  readonly temporada: string;
  readonly modelo: string;
  readonly conservacao: Conservacao | '';
}

export interface CamisaValidationErrors {
  equipe?: string;
  temporada?: string;
  modelo?: string;
  conservacao?: string;
}

export interface CamisaItem {
  readonly id: number;
  readonly equipe: string;
  readonly temporada: string;
  readonly modelo: string;
  readonly conservacao: Conservacao;
  readonly created_at: string;
  readonly tem_foto: boolean;
}

export interface CamisaListPage {
  readonly items: ReadonlyArray<CamisaItem>;
  readonly total: number;
  readonly limit: number;
  readonly offset: number;
}

export type CamisasServiceErrorKind =
  | 'db_unavailable'
  | 'validation_error'
  | 'not_found'
  | 'http_error'
  | 'invalid_payload'
  | 'timeout'
  | 'network_error';

export type CamisasServiceResponse<T> =
  | { readonly ok: true; readonly data: T; readonly httpStatus: number }
  | {
      readonly ok: false;
      readonly kind: CamisasServiceErrorKind;
      readonly httpStatus: number | null;
      readonly message: string;
    };

export interface FotoUploadResponse {
  readonly camisa_id: number;
  readonly content_type: FotoMimeType;
  readonly bytes: number;
}

export interface PreparedFotoFile {
  readonly blob: Blob;
  readonly contentType: FotoMimeType;
  readonly bytes: number;
  readonly originalBytes: number;
  readonly width: number;
  readonly height: number;
  readonly compressedLocally: boolean;
  readonly fileName: string;
}

export type FotosServiceErrorKind =
  | 'db_unavailable'
  | 'payload_too_large'
  | 'unsupported_media_type'
  | 'validation_error'
  | 'not_found'
  | 'http_error'
  | 'invalid_payload'
  | 'timeout'
  | 'network_error';

export type FotosServiceResponse<T> =
  | { readonly ok: true; readonly data: T; readonly httpStatus: number }
  | {
      readonly ok: false;
      readonly kind: FotosServiceErrorKind;
      readonly httpStatus: number | null;
      readonly message: string;
    };
