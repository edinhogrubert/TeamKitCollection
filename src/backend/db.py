"""Conexão e verificação explícita de conectividade com PostgreSQL."""
from contextlib import contextmanager
from typing import Iterator

import psycopg

from src.backend.config import database_config


@contextmanager
def get_connection() -> Iterator[psycopg.Connection]:
    """Abre conexão com timeouts explícitos e encerra recursos ao sair do bloco."""
    cfg = database_config()
    with psycopg.connect(
        host=cfg.host,
        port=cfg.port,
        dbname=cfg.dbname,
        user=cfg.user,
        password=cfg.password,
        connect_timeout=3,
        options="-c statement_timeout=3000",
    ) as conn:
        yield conn


def check_database() -> None:
    """Executa consulta mínima de saúde sem alterar esquema ou dados."""
    with get_connection() as conn:
        with conn.cursor() as cursor:
            cursor.execute("SELECT 1")
            if cursor.fetchone() != (1,):
                raise RuntimeError("Resultado inesperado do teste SQL")
