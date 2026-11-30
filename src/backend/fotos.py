"""Validação e persistência de uma fotografia JPEG/PNG por camisa."""
from dataclasses import dataclass

from fastapi import Request
import psycopg

from src.backend.db import get_connection

MAX_FOTO_BYTES = 2 * 1024 * 1024  # 2 MiB (2.097.152 bytes)
ALLOWED_CONTENT_TYPES = frozenset({"image/jpeg", "image/png"})
_PNG_SIGNATURE = b"\x89PNG\r\n\x1a\n"
_JPEG_SOI = b"\xff\xd8\xff"
_JPEG_EOI = b"\xff\xd9"


class FotoPayloadTooLargeError(Exception):
    """Corpo excede o limite máximo de 2 MiB."""


class FotoUnsupportedMediaError(Exception):
    """Content-Type, tamanho zero ou assinatura binária incompatível."""


@dataclass(frozen=True)
class FotoMetadata:
    camisa_id: int
    content_type: str
    bytes: int


@dataclass(frozen=True)
class FotoConteudo:
    content_type: str
    conteudo: bytes


def normalizar_content_type(header_value: str | None) -> str:
    """Extrai media type normalizado sem parâmetros opcionais."""
    if not header_value:
        return ""
    return header_value.split(";", 1)[0].strip().lower()


def validar_assinatura_imagem(content_type: str, data: bytes) -> None:
    """Valida tamanho > 0 e assinatura mínima real compatível com JPEG ou PNG."""
    if not data:
        raise FotoUnsupportedMediaError("Arquivo de imagem vazio")
    if content_type == "image/png":
        # Assinatura PNG (8 bytes) + tamanho/tipo do chunk inicial IHDR (mín. 24 bytes)
        if len(data) < 24 or not data.startswith(_PNG_SIGNATURE) or data[12:16] != b"IHDR":
            raise FotoUnsupportedMediaError("Assinatura PNG inválida")
        return
    if content_type == "image/jpeg":
        # Assinatura JPEG SOI (\xff\xd8\xff) e marcador final EOI (\xff\xd9)
        if len(data) < 6 or not data.startswith(_JPEG_SOI) or not data.endswith(_JPEG_EOI):
            raise FotoUnsupportedMediaError("Assinatura JPEG inválida")
        return
    raise FotoUnsupportedMediaError("Formato não suportado")


async def ler_e_validar_foto(request: Request) -> tuple[str, bytes]:
    """Valida Content-Type e lê o corpo em fluxo com limite estrito de 2 MiB."""
    content_type = normalizar_content_type(request.headers.get("content-type"))
    if content_type not in ALLOWED_CONTENT_TYPES:
        raise FotoUnsupportedMediaError("Formato aceito: exclusivamente image/jpeg ou image/png")

    content_length = request.headers.get("content-length")
    if content_length is not None:
        try:
            if int(content_length) > MAX_FOTO_BYTES:
                raise FotoPayloadTooLargeError("Imagem excede o limite de 2 MiB")
        except ValueError as exc:
            raise FotoUnsupportedMediaError("Cabeçalho Content-Length inválido") from exc

    chunks: list[bytes] = []
    total = 0
    async for chunk in request.stream():
        if not chunk:
            continue
        total += len(chunk)
        if total > MAX_FOTO_BYTES:
            raise FotoPayloadTooLargeError("Imagem excede o limite de 2 MiB")
        chunks.append(chunk)

    data = b"".join(chunks)
    validar_assinatura_imagem(content_type, data)
    return content_type, data


def salvar_foto(camisa_id: int, content_type: str, conteudo: bytes) -> FotoMetadata | None:
    """Grava ou substitui atomicamente a foto da camisa; retorna None se camisa inexistente."""
    sql = """
        INSERT INTO camisa_fotos (camisa_id, content_type, conteudo, updated_at)
        VALUES (%s, %s, %s, NOW())
        ON CONFLICT (camisa_id) DO UPDATE
        SET content_type = EXCLUDED.content_type,
            conteudo = EXCLUDED.conteudo,
            updated_at = NOW()
        RETURNING camisa_id, content_type, octet_length(conteudo)
    """
    try:
        with get_connection() as conn:
            with conn.cursor() as cursor:
                cursor.execute(sql, (camisa_id, content_type, conteudo))
                row = cursor.fetchone()
    except psycopg.errors.ForeignKeyViolation:
        return None

    if row is None:
        return None
    return FotoMetadata(camisa_id=row[0], content_type=row[1], bytes=row[2])


def obter_foto(camisa_id: int) -> FotoConteudo | None:
    """Recupera content_type e bytes da foto; retorna None se ausente."""
    sql = "SELECT content_type, conteudo FROM camisa_fotos WHERE camisa_id = %s"
    with get_connection() as conn:
        with conn.cursor() as cursor:
            cursor.execute(sql, (camisa_id,))
            row = cursor.fetchone()
    if row is None:
        return None
    return FotoConteudo(content_type=row[0], conteudo=bytes(row[1]))


def remover_foto(camisa_id: int) -> bool:
    """Remove a foto da camisa preservando o registro da camisa; retorna True se removida."""
    sql = "DELETE FROM camisa_fotos WHERE camisa_id = %s RETURNING camisa_id"
    with get_connection() as conn:
        with conn.cursor() as cursor:
            cursor.execute(sql, (camisa_id,))
            row = cursor.fetchone()
    return row is not None
