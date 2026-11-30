"""API HTTP mínima do TeamKitCollection (uso estritamente local, sem autenticação)."""
from fastapi import FastAPI
from fastapi.responses import JSONResponse

from src.backend.camisas import CamisaCreate, CamisaItem, CamisaListResponse, criar_camisa, listar_camisas
from src.backend.db import check_database

app = FastAPI(
    title="TeamKitCollection",
    version="0.1.0",
    description="API de laboratório sem autenticação: uso estritamente local, inadequada para produção.",
)

_DB_UNAVAILABLE_HEALTH = {
    "status": "unhealthy",
    "database": "down",
    "error": "DB_UNAVAILABLE",
}
_DB_UNAVAILABLE_API = {
    "error": "DB_UNAVAILABLE",
    "message": "Banco de dados indisponível",
}
_DB_UNAVAILABLE_503_DOC = {
    "description": "Banco de dados indisponível",
    "content": {
        "application/json": {
            "schema": {
                "type": "object",
                "properties": {
                    "error": {"type": "string", "enum": ["DB_UNAVAILABLE"]},
                    "message": {"type": "string"},
                },
                "required": ["error", "message"],
                "additionalProperties": False,
            },
            "example": _DB_UNAVAILABLE_API,
        }
    },
}


@app.get(
    "/health",
    include_in_schema=True,
    responses={
        503: {
            "description": "Banco de dados indisponível",
            "content": {
                "application/json": {
                    "schema": {
                        "type": "object",
                        "properties": {
                            "status": {"type": "string", "enum": ["unhealthy"]},
                            "database": {"type": "string", "enum": ["down"]},
                            "error": {"type": "string", "enum": ["DB_UNAVAILABLE"]},
                        },
                        "required": ["status", "database", "error"],
                        "additionalProperties": False,
                    },
                    "example": _DB_UNAVAILABLE_HEALTH,
                }
            },
        }
    },
)
def health():
    try:
        check_database()
    except Exception:
        # Não emitir senha, DSN, SQL nem detalhes internos para o cliente.
        return JSONResponse(status_code=503, content=_DB_UNAVAILABLE_HEALTH)
    return {"status": "ok", "database": "up"}


@app.post(
    "/v1/camisas",
    status_code=201,
    response_model=CamisaItem,
    responses={503: _DB_UNAVAILABLE_503_DOC},
)
def post_camisa(payload: CamisaCreate):
    try:
        return criar_camisa(payload)
    except Exception:
        return JSONResponse(status_code=503, content=_DB_UNAVAILABLE_API)


@app.get(
    "/v1/camisas",
    status_code=200,
    response_model=CamisaListResponse,
    responses={503: _DB_UNAVAILABLE_503_DOC},
)
def get_camisas():
    try:
        return CamisaListResponse(items=listar_camisas(limit=100))
    except Exception:
        return JSONResponse(status_code=503, content=_DB_UNAVAILABLE_API)
