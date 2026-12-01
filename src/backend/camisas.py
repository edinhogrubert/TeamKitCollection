"""Modelos e persistência do catálogo mínimo de camisas."""
from datetime import datetime
from typing import Literal

import psycopg
from pydantic import BaseModel, ConfigDict, Field

from src.backend.db import get_connection

ConservacaoLiteral = Literal["nova", "excelente", "boa", "regular"]
FotoFiltroLiteral = Literal["com", "sem"]
OrdemLiteral = Literal["recentes", "antigas", "equipe_az"]

_ORDER_BY_CLAUSES: dict[OrdemLiteral, str] = {
    "recentes": "c.id DESC",
    "antigas": "c.id ASC",
    "equipe_az": "lower(c.equipe) ASC, c.id DESC",
}


class CamisaCreate(BaseModel):
    """Payload de entrada para cadastro e substituição de camisa."""

    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    equipe: str = Field(min_length=1, max_length=120)
    temporada: str = Field(min_length=1, max_length=24)
    modelo: str = Field(min_length=1, max_length=80)
    conservacao: ConservacaoLiteral


class CamisaItem(BaseModel):
    """Representação pública de uma camisa persistida no PostgreSQL."""

    id: int
    equipe: str
    temporada: str
    modelo: str
    conservacao: ConservacaoLiteral
    created_at: datetime
    tem_foto: bool = False


class CamisaListResponse(BaseModel):
    """Envelope paginado de listagem do catálogo de camisas."""

    items: list[CamisaItem]
    total: int
    limit: int
    offset: int


def _row_to_camisa(row: tuple) -> CamisaItem:
    return CamisaItem(
        id=row[0],
        equipe=row[1],
        temporada=row[2],
        modelo=row[3],
        conservacao=row[4],
        created_at=row[5],
        tem_foto=bool(row[6]),
    )


def criar_camisa(payload: CamisaCreate) -> CamisaItem:
    """Insere uma camisa no PostgreSQL e retorna o registro gerado pelo banco."""
    sql = """
        INSERT INTO camisas (equipe, temporada, modelo, conservacao)
        VALUES (%s, %s, %s, %s)
        RETURNING id, equipe, temporada, modelo, conservacao, created_at, FALSE AS tem_foto
    """
    with get_connection() as conn:
        with conn.cursor() as cursor:
            cursor.execute(
                sql,
                (payload.equipe, payload.temporada, payload.modelo, payload.conservacao),
            )
            row = cursor.fetchone()
            if row is None:
                raise RuntimeError("Falha ao recuperar registro inserido")
    return _row_to_camisa(row)


def _execute_with_optional_fotos_table(
    conn: psycopg.Connection,
    sql_with_fotos: str,
    sql_without_fotos: str,
    params: tuple,
    *,
    fetch_all: bool,
):
    """Executa consulta usando camisa_fotos e faz fallback seguro se a tabela ainda não existir."""
    try:
        with conn.cursor() as cursor:
            cursor.execute(sql_with_fotos, params)
            return cursor.fetchall() if fetch_all else cursor.fetchone()
    except psycopg.errors.UndefinedTable:
        conn.rollback()
        with conn.cursor() as cursor:
            cursor.execute(sql_without_fotos, params)
            return cursor.fetchall() if fetch_all else cursor.fetchone()


def _fetch_paginated(
    conn: psycopg.Connection,
    count_sql: str,
    select_sql: str,
    filter_params: tuple,
    limit: int,
    offset: int,
) -> tuple[int, list[tuple]]:
    """Executa contagem filtrada e página ordenada na mesma transação."""
    with conn.cursor() as cursor:
        cursor.execute(count_sql, filter_params)
        count_row = cursor.fetchone()
        total = int(count_row[0]) if count_row is not None else 0
        cursor.execute(select_sql, (*filter_params, limit, offset))
        rows = cursor.fetchall()
    return total, rows


def listar_camisas(
    limit: int = 100,
    offset: int = 0,
    q: str | None = None,
    conservacao: ConservacaoLiteral | None = None,
    foto: FotoFiltroLiteral | None = None,
    ordem: OrdemLiteral = "recentes",
) -> CamisaListResponse:
    """Lista camisas aplicando filtros combinados (AND), ordenação e paginação."""
    order_clause = _ORDER_BY_CLAUSES.get(ordem)
    if order_clause is None:
        raise ValueError("Ordenação inválida")

    base_conditions: list[str] = []
    params: list[object] = []

    filtro = q.strip() if q is not None else ""
    if filtro:
        base_conditions.append(
            "(strpos(lower(c.equipe), lower(%s)) > 0 "
            "OR strpos(lower(c.temporada), lower(%s)) > 0 "
            "OR strpos(lower(c.modelo), lower(%s)) > 0)"
        )
        params.extend((filtro, filtro, filtro))

    if conservacao is not None:
        base_conditions.append("c.conservacao = %s")
        params.append(conservacao)

    fotos_conditions = list(base_conditions)
    if foto == "com":
        fotos_conditions.append("f.camisa_id IS NOT NULL")
    elif foto == "sem":
        fotos_conditions.append("f.camisa_id IS NULL")

    where_fotos = f"WHERE {' AND '.join(fotos_conditions)}" if fotos_conditions else ""
    where_base = f"WHERE {' AND '.join(base_conditions)}" if base_conditions else ""

    count_sql = f"""
        SELECT COUNT(*)
        FROM camisas c
        LEFT JOIN camisa_fotos f ON f.camisa_id = c.id
        {where_fotos}
    """
    sql = f"""
        SELECT
            c.id,
            c.equipe,
            c.temporada,
            c.modelo,
            c.conservacao,
            c.created_at,
            (f.camisa_id IS NOT NULL) AS tem_foto
        FROM camisas c
        LEFT JOIN camisa_fotos f ON f.camisa_id = c.id
        {where_fotos}
        ORDER BY {order_clause}
        LIMIT %s
        OFFSET %s
    """
    count_sql_fallback = f"""
        SELECT COUNT(*)
        FROM camisas c
        {where_base}
    """
    sql_fallback = f"""
        SELECT
            c.id,
            c.equipe,
            c.temporada,
            c.modelo,
            c.conservacao,
            c.created_at,
            FALSE AS tem_foto
        FROM camisas c
        {where_base}
        ORDER BY {order_clause}
        LIMIT %s
        OFFSET %s
    """
    filter_params = tuple(params)

    with get_connection() as conn:
        if foto is not None:
            # Filtro de foto exige tabela camisa_fotos (002); nunca silenciar tabela ausente.
            total, rows = _fetch_paginated(
                conn, count_sql, sql, filter_params, limit, offset
            )
        else:
            try:
                total, rows = _fetch_paginated(
                    conn, count_sql, sql, filter_params, limit, offset
                )
            except psycopg.errors.UndefinedTable:
                conn.rollback()
                total, rows = _fetch_paginated(
                    conn, count_sql_fallback, sql_fallback, filter_params, limit, offset
                )
    return CamisaListResponse(
        items=[_row_to_camisa(row) for row in rows],
        total=total,
        limit=limit,
        offset=offset,
    )


def atualizar_camisa(camisa_id: int, payload: CamisaCreate) -> CamisaItem | None:
    """Substitui os quatro campos de uma camisa existente, preservando id, created_at e tem_foto."""
    sql = """
        UPDATE camisas c
        SET equipe = %s, temporada = %s, modelo = %s, conservacao = %s
        WHERE c.id = %s
        RETURNING
            c.id,
            c.equipe,
            c.temporada,
            c.modelo,
            c.conservacao,
            c.created_at,
            EXISTS (SELECT 1 FROM camisa_fotos f WHERE f.camisa_id = c.id) AS tem_foto
    """
    sql_fallback = """
        UPDATE camisas c
        SET equipe = %s, temporada = %s, modelo = %s, conservacao = %s
        WHERE c.id = %s
        RETURNING
            c.id,
            c.equipe,
            c.temporada,
            c.modelo,
            c.conservacao,
            c.created_at,
            FALSE AS tem_foto
    """
    params = (
        payload.equipe,
        payload.temporada,
        payload.modelo,
        payload.conservacao,
        camisa_id,
    )
    with get_connection() as conn:
        row = _execute_with_optional_fotos_table(
            conn,
            sql,
            sql_fallback,
            params,
            fetch_all=False,
        )
    if row is None:
        return None
    return _row_to_camisa(row)


def excluir_camisa(camisa_id: int) -> bool:
    """Exclui uma camisa individualmente pelo id; retorna True se removida."""
    sql = "DELETE FROM camisas WHERE id = %s RETURNING id"
    with get_connection() as conn:
        with conn.cursor() as cursor:
            cursor.execute(sql, (camisa_id,))
            row = cursor.fetchone()
    return row is not None
