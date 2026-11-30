"""Modelos e persistência do catálogo mínimo de camisas."""
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

from src.backend.db import get_connection

ConservacaoLiteral = Literal["nova", "excelente", "boa", "regular"]


class CamisaCreate(BaseModel):
    """Payload de entrada para cadastro de camisa sintética/catálogo inicial."""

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
    return CamisaItem(
        id=row[0],
        equipe=row[1],
        temporada=row[2],
        modelo=row[3],
        conservacao=row[4],
        created_at=row[5],
    )


def listar_camisas(limit: int = 100) -> list[CamisaItem]:
    """Lista camisas ordenadas decrescentemente por id até o limite máximo inicial."""
    sql = """
        SELECT id, equipe, temporada, modelo, conservacao, created_at
        FROM camisas
        ORDER BY id DESC
        LIMIT %s
    """
    with get_connection() as conn:
        with conn.cursor() as cursor:
            cursor.execute(sql, (limit,))
            rows = cursor.fetchall()
    return [
        CamisaItem(
            id=row[0],
            equipe=row[1],
            temporada=row[2],
            modelo=row[3],
            conservacao=row[4],
            created_at=row[5],
        )
        for row in rows
    ]
