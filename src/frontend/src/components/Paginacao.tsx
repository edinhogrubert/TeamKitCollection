import { getPaginationMetrics } from '../services/camisas';
import { PAGE_LIMIT_OPTIONS } from '../types/camisas';
import './Paginacao.css';

interface PaginacaoProps {
  readonly total: number;
  readonly limit: number;
  readonly offset: number;
  readonly itemCount: number;
  readonly disabled: boolean;
  readonly onOffsetChange: (nextOffset: number) => void;
  readonly onLimitChange: (nextLimit: number) => void;
}

export default function Paginacao({
  total,
  limit,
  offset,
  itemCount,
  disabled,
  onOffsetChange,
  onLimitChange,
}: PaginacaoProps) {
  if (total <= 0) {
    return null;
  }

  const { totalPages, currentPage, rangeStart, rangeEnd, hasPrev, hasNext } =
    getPaginationMetrics(total, limit, offset, itemCount);
  const lastPageOffset = (totalPages - 1) * limit;

  return (
    <nav className="catalog-pagination" aria-label="Paginação do catálogo">
      <div className="pagination-meta">
        <p className="pagination-summary tabular-value">
          Mostrando {rangeStart}–{rangeEnd} de {total}{' '}
          {total === 1 ? 'registro' : 'registros'} · Página {currentPage} de{' '}
          {totalPages}
        </p>
        <div className="pagination-limit-control">
          <label
            htmlFor="catalogo-itens-por-pagina"
            className="pagination-limit-label"
          >
            Itens por página
          </label>
          <select
            id="catalogo-itens-por-pagina"
            name="limit"
            className="form-select pagination-limit-select tabular-value"
            value={limit}
            onChange={(event) => onLimitChange(Number(event.target.value))}
            disabled={disabled}
          >
            {PAGE_LIMIT_OPTIONS.map((option) => (
              <option key={option} value={option}>
                {option}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div
        className="pagination-controls"
        role="group"
        aria-label="Navegação entre páginas do catálogo"
      >
        <button
          type="button"
          className="btn-secondary pagination-btn"
          onClick={() => onOffsetChange(0)}
          disabled={disabled || !hasPrev}
        >
          Primeira
        </button>
        <button
          type="button"
          className="btn-secondary pagination-btn"
          onClick={() => onOffsetChange(Math.max(0, offset - limit))}
          disabled={disabled || !hasPrev}
        >
          Anterior
        </button>
        <span
          className="pagination-page-indicator tabular-value"
          aria-current="page"
        >
          Página {currentPage}/{totalPages}
        </span>
        <button
          type="button"
          className="btn-secondary pagination-btn"
          onClick={() => onOffsetChange(offset + limit)}
          disabled={disabled || !hasNext}
        >
          Próxima
        </button>
        <button
          type="button"
          className="btn-secondary pagination-btn"
          onClick={() => onOffsetChange(lastPageOffset)}
          disabled={disabled || !hasNext}
        >
          Última
        </button>
      </div>
    </nav>
  );
}
