export const CAMISAS_ENDPOINT = '/api/v1/camisas' as const;

export const CLIENT_CAMISAS_TIMEOUT_MS = 8000;

export const SEARCH_QUERY_MAX_LENGTH = 80;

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
