"""API HTTP mínima do TeamKitCollection (uso estritamente local, sem autenticação)."""
from fastapi import FastAPI, HTTPException, Path, Query, Request, Response
from fastapi.responses import JSONResponse

from src.backend.camisas import (
    CamisaCreate,
    CamisaItem,
    CamisaListResponse,
    ConservacaoLiteral,
    FotoFiltroLiteral,
    OrdemLiteral,
    atualizar_camisa,
    criar_camisa,
    excluir_camisa,
    listar_camisas,
)
from src.backend.db import check_database
from src.backend.fotos import (
    FotoPayloadTooLargeError,
    FotoUnsupportedMediaError,
    ler_e_validar_foto,
    obter_foto,
    remover_foto,
    salvar_foto,
)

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
_NOT_FOUND_API = {"error": "NOT_FOUND"}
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
_NOT_FOUND_404_DOC = {
    "description": "Registro não encontrado",
    "content": {
        "application/json": {
            "schema": {
                "type": "object",
                "properties": {"error": {"type": "string", "enum": ["NOT_FOUND"]}},
                "required": ["error"],
                "additionalProperties": False,
            },
            "example": _NOT_FOUND_API,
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
def get_camisas(
    q: str | None = Query(default=None),
    conservacao: ConservacaoLiteral | None = Query(default=None),
    foto: FotoFiltroLiteral | None = Query(default=None),
    ordem: OrdemLiteral = Query(default="recentes"),
    limit: int = Query(default=100, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
):
    filtro = q.strip() if q is not None else None
    if filtro is not None and len(filtro) > 80:
        raise HTTPException(
            status_code=422,
            detail=[
                {
                    "loc": ["query", "q"],
                    "msg": "String should have at most 80 characters",
                    "type": "string_too_long",
                }
            ],
        )
    try:
        return listar_camisas(
            limit=limit,
            offset=offset,
            q=filtro or None,
            conservacao=conservacao,
            foto=foto,
            ordem=ordem,
        )
    except Exception:
        return JSONResponse(status_code=503, content=_DB_UNAVAILABLE_API)


@app.put(
    "/v1/camisas/{camisa_id}",
    status_code=200,
    response_model=CamisaItem,
    responses={404: _NOT_FOUND_404_DOC, 503: _DB_UNAVAILABLE_503_DOC},
)
def put_camisa(
    payload: CamisaCreate,
    camisa_id: int = Path(..., ge=1),
):
    try:
        updated = atualizar_camisa(camisa_id, payload)
    except Exception:
        return JSONResponse(status_code=503, content=_DB_UNAVAILABLE_API)
    if updated is None:
        return JSONResponse(status_code=404, content=_NOT_FOUND_API)
    return updated


@app.delete(
    "/v1/camisas/{camisa_id}",
    status_code=204,
    responses={404: _NOT_FOUND_404_DOC, 503: _DB_UNAVAILABLE_503_DOC},
)
def delete_camisa(camisa_id: int = Path(..., ge=1)):
    try:
        deleted = excluir_camisa(camisa_id)
    except Exception:
        return JSONResponse(status_code=503, content=_DB_UNAVAILABLE_API)
    if not deleted:
        return JSONResponse(status_code=404, content=_NOT_FOUND_API)
    return Response(status_code=204)


@app.put(
    "/v1/camisas/{camisa_id}/foto",
    status_code=200,
    responses={404: _NOT_FOUND_404_DOC, 503: _DB_UNAVAILABLE_503_DOC},
)
async def put_camisa_foto(
    request: Request,
    camisa_id: int = Path(..., ge=1),
):
    try:
        content_type, data = await ler_e_validar_foto(request)
    except FotoPayloadTooLargeError as exc:
        return JSONResponse(
            status_code=413,
            content={"error": "PAYLOAD_TOO_LARGE", "message": str(exc)},
        )
    except FotoUnsupportedMediaError as exc:
        return JSONResponse(
            status_code=415,
            content={"error": "UNSUPPORTED_MEDIA_TYPE", "message": str(exc)},
        )

    try:
        saved = salvar_foto(camisa_id, content_type, data)
    except Exception:
        return JSONResponse(status_code=503, content=_DB_UNAVAILABLE_API)

    if saved is None:
        return JSONResponse(status_code=404, content=_NOT_FOUND_API)
    return {
        "camisa_id": saved.camisa_id,
        "content_type": saved.content_type,
        "bytes": saved.bytes,
    }


@app.get(
    "/v1/camisas/{camisa_id}/foto",
    status_code=200,
    responses={404: _NOT_FOUND_404_DOC, 503: _DB_UNAVAILABLE_503_DOC},
)
def get_camisa_foto(camisa_id: int = Path(..., ge=1)):
    try:
        foto = obter_foto(camisa_id)
    except Exception:
        return JSONResponse(status_code=503, content=_DB_UNAVAILABLE_API)
    if foto is None:
        return JSONResponse(status_code=404, content=_NOT_FOUND_API)
    return Response(
        content=foto.conteudo,
        media_type=foto.content_type,
        headers={
            "X-Content-Type-Options": "nosniff",
            "Cache-Control": "no-store",
        },
    )


@app.delete(
    "/v1/camisas/{camisa_id}/foto",
    status_code=204,
    responses={404: _NOT_FOUND_404_DOC, 503: _DB_UNAVAILABLE_503_DOC},
)
def delete_camisa_foto(camisa_id: int = Path(..., ge=1)):
    try:
        deleted = remover_foto(camisa_id)
    except Exception:
        return JSONResponse(status_code=503, content=_DB_UNAVAILABLE_API)
    if not deleted:
        return JSONResponse(status_code=404, content=_NOT_FOUND_API)
    return Response(status_code=204)
