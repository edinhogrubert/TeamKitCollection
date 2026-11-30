"""Modelos e persistência do catálogo mínimo de camisas."""
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

from src.backend.db import get_connection

ConservacaoLiteral = Literal["nova", "excelente", "boa", "regular"]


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


class CamisaListResponse(BaseModel):
    """Envelope de listagem do catálogo de camisas."""

    items: list[CamisaItem]


def _row_to_camisa(row: tuple) -> CamisaItem:
    return CamisaItem(
        id=row[0],
        equipe=row[1],
        temporada=row[2],
        modelo=row[3],
        conservacao=row[4],
        created_at=row[5],
    )


def criar_camisa(payload: CamisaCreate) -> CamisaItem:
    """Insere uma camisa no PostgreSQL e retorna o registro gerado pelo banco."""
    sql = """
        INSERT INTO camisas (equipe, temporada, modelo, conservacao)
        VALUES (%s, %s, %s, %s)
        RETURNING id, equipe, temporada, modelo, conservacao, created_at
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


def listar_camisas(limit: int = 100, q: str | None = None) -> list[CamisaItem]:
    """Lista camisas ordenadas decrescentemente por id, com filtro literal opcional."""
    filtro = q.strip() if q is not None else ""
    if filtro:
        sql = """
            SELECT id, equipe, temporada, modelo, conservacao, created_at
            FROM camisas
            WHERE strpos(lower(equipe), lower(%s)) > 0
               OR strpos(lower(temporada), lower(%s)) > 0
               OR strpos(lower(modelo), lower(%s)) > 0
            ORDER BY id DESC
            LIMIT %s
        """
        params: tuple = (filtro, filtro, filtro, limit)
    else:
        sql = """
            SELECT id, equipe, temporada, modelo, conservacao, created_at
            FROM camisas
            ORDER BY id DESC
            LIMIT %s
        """
        params = (limit,)

    with get_connection() as conn:
        with conn.cursor() as cursor:
            cursor.execute(sql, params)
            rows = cursor.fetchall()
    return [_row_to_camisa(row) for row in rows]


def atualizar_camisa(camisa_id: int, payload: CamisaCreate) -> CamisaItem | None:
    """Substitui os quatro campos de uma camisa existente, preservando id e created_at."""
    sql = """
        UPDATE camisas
        SET equipe = %s, temporada = %s, modelo = %s, conservacao = %s
        WHERE id = %s
        RETURNING id, equipe, temporada, modelo, conservacao, created_at
    """
    with get_connection() as conn:
        with conn.cursor() as cursor:
            cursor.execute(
                sql,
                (
                    payload.equipe,
                    payload.temporada,
                    payload.modelo,
                    payload.conservacao,
                    camisa_id,
                ),
            )
            row = cursor.fetchone()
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
