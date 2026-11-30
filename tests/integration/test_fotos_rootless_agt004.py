"""Teste de integração real de fotos de camisas no laboratório rootless AGT-004.

Exercita PUT/GET/DELETE em /v1/camisas/{id}/foto e tem_foto em /v1/camisas
(FastAPI + Pydantic + Psycopg 3 + PostgreSQL 16) com migrações 001/002
idempotentes, dados sintéticos, limites de formato/assinatura/tamanho (415/413),
404/422, indisponibilidade 503 e recuperação, e persistência após reinício
controlado de backend e PostgreSQL preservando o volume, sem alterar o
laboratório do AGT-003.

Execução explícita:
    TKC_RUN_ROOTLESS_AGT004=1 python3 -m unittest -v tests/integration/test_fotos_rootless_agt004.py
"""
import json
import os
from pathlib import Path
import subprocess
import time
import unittest
import urllib.error
import urllib.request
import uuid

AGT004_UID = os.getenv("TKC_AGT004_UID", "1002")
AGT004_SOCKET = f"unix:///run/user/{AGT004_UID}/docker.sock"
BACKEND_IMAGE = os.getenv("TKC_AGT004_BACKEND_IMAGE", "tkc/agt004-backend:fotos-test")
POSTGRES_IMAGE = os.getenv("TKC_AGT004_POSTGRES_IMAGE", "postgres:16-alpine")
HOST_PORT = os.getenv("TKC_AGT004_FOTOS_PORT", "18006")
MIGRATIONS_DIR = Path(__file__).resolve().parents[2] / "src" / "backend" / "migrations"
MIGRATION_001 = MIGRATIONS_DIR / "001_camisas.sql"
MIGRATION_002 = MIGRATIONS_DIR / "002_camisa_fotos.sql"

SYNTH_DB = "tkc_fotos_synth"
SYNTH_USER = "tkc_fotos_user"
SYNTH_SECRET = "tkc-fotos-synth-secret-never-echo"

# Assinaturas mínimas sintéticas (JPEG e PNG) para teste de integração.
SAMPLE_JPEG = b"\xff\xd8\xff\xe0\x00\x10JFIF\x00\x01\x01\x00\x00\x01\x00\x01\x00\x00\xff\xd9"
SAMPLE_PNG = (
    b"\x89PNG\r\n\x1a\n"
    b"\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01\x08\x02\x00\x00\x00\x90wS\xde"
    b"\x00\x00\x00\x00IEND\xaeB`\x82"
)


def _docker_cmd(
    *args: str,
    check: bool = True,
    input_text: str | None = None,
) -> subprocess.CompletedProcess[str]:
    """Executa comando Docker exclusivamente contra o daemon rootless do AGT-004."""
    base_docker = ["docker", f"--host={AGT004_SOCKET}", *args]
    if os.geteuid() != int(AGT004_UID):
        cmd = [
            "sudo",
            "-n",
            "-u",
            "agt-004",
            "env",
            "-u",
            "DOCKER_HOST",
            "-u",
            "DOCKER_CONTEXT",
            "-u",
            "DOCKER_TLS_VERIFY",
            "HOME=/home/agt-004",
            f"XDG_RUNTIME_DIR=/run/user/{AGT004_UID}",
            *base_docker,
        ]
    else:
        cmd = base_docker

    return subprocess.run(
        cmd,
        check=check,
        input=input_text,
        capture_output=True,
        text=True,
        timeout=60,
    )


def _http_json(
    method: str,
    url: str,
    payload: dict | None = None,
    timeout: float = 8.0,
) -> tuple[int, dict | None, str]:
    """Executa requisição HTTP JSON retornando (status_code, json_body_ou_None, raw_text)."""
    data = json.dumps(payload).encode("utf-8") if payload is not None else None
    headers = {"Content-Type": "application/json"} if payload is not None else {}
    req = urllib.request.Request(url, data=data, headers=headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            raw = resp.read().decode("utf-8")
            parsed = json.loads(raw) if raw else None
            return resp.status, parsed, raw
    except urllib.error.HTTPError as err:
        with err:
            raw = err.read().decode("utf-8")
            parsed = json.loads(raw) if raw else None
            return err.code, parsed, raw


def _http_bytes(
    method: str,
    url: str,
    body: bytes | None = None,
    headers: dict[str, str] | None = None,
    timeout: float = 15.0,
) -> tuple[int, dict[str, str], bytes]:
    """Executa requisição HTTP binária retornando (status_code, headers_lower, body_bytes)."""
    req = urllib.request.Request(url, data=body, headers=headers or {}, method=method)
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            resp_headers = {k.lower(): v for k, v in resp.headers.items()}
            return resp.status, resp_headers, resp.read()
    except urllib.error.HTTPError as err:
        with err:
            resp_headers = {k.lower(): v for k, v in err.headers.items()}
            return err.code, resp_headers, err.read()


def _wait_for_health(base_url: str, expected_status: int, timeout_s: float = 20.0) -> tuple[int, dict | None]:
    deadline = time.monotonic() + timeout_s
    last_status = 0
    last_body: dict | None = None
    while time.monotonic() < deadline:
        try:
            status, body, _ = _http_json("GET", f"{base_url}/health", timeout=3.0)
            last_status, last_body = status, body
            if status == expected_status:
                return status, body
        except (urllib.error.URLError, ConnectionError, TimeoutError):
            pass
        time.sleep(0.5)
    raise AssertionError(
        f"Timeout aguardando /health={expected_status}; último={last_status} body={last_body}"
    )


@unittest.skipUnless(
    os.getenv("TKC_RUN_ROOTLESS_AGT004") == "1",
    "Execução explícita de integração rootless AGT-004 desabilitada",
)
class TestFotosRootlessAGT004(unittest.TestCase):
    """Valida PUT/GET/DELETE /v1/camisas/{id}/foto, tem_foto, limites e persistência."""

    def test_fotos_crud_limites_falha_e_persistencia_apos_reinicio(self) -> None:
        run_id = uuid.uuid4().hex[:8]
        net_name = f"tkc-fotos-net-{run_id}"
        vol_name = f"tkc-fotos-pgdata-{run_id}"
        pg_name = f"tkc-fotos-pg-{run_id}"
        be_name = f"tkc-fotos-be-{run_id}"
        base_url = f"http://127.0.0.1:{HOST_PORT}"

        mig001_sql = MIGRATION_001.read_text(encoding="utf-8")
        mig002_sql = MIGRATION_002.read_text(encoding="utf-8")

        try:
            _docker_cmd("network", "create", net_name)
            _docker_cmd("volume", "create", vol_name)

            _docker_cmd(
                "run",
                "-d",
                "--pull=never",
                "--name",
                pg_name,
                "--network",
                net_name,
                "--network-alias",
                "postgres",
                "-v",
                f"{vol_name}:/var/lib/postgresql/data",
                "-e",
                f"POSTGRES_DB={SYNTH_DB}",
                "-e",
                f"POSTGRES_USER={SYNTH_USER}",
                "-e",
                f"POSTGRES_PASSWORD={SYNTH_SECRET}",
                POSTGRES_IMAGE,
            )

            pg_ready = False
            for _ in range(30):
                res = _docker_cmd(
                    "exec",
                    pg_name,
                    "pg_isready",
                    "-U",
                    SYNTH_USER,
                    "-d",
                    SYNTH_DB,
                    check=False,
                )
                if res.returncode == 0:
                    pg_ready = True
                    break
                time.sleep(0.5)
            self.assertTrue(pg_ready, "PostgreSQL sintético não ficou pronto a tempo")

            # Aplicação idempotente (2x) das migrações 001 e 002.
            for _ in range(2):
                _docker_cmd(
                    "exec",
                    "-i",
                    pg_name,
                    "psql",
                    "-v",
                    "ON_ERROR_STOP=1",
                    "-U",
                    SYNTH_USER,
                    "-d",
                    SYNTH_DB,
                    input_text=mig001_sql,
                )
                _docker_cmd(
                    "exec",
                    "-i",
                    pg_name,
                    "psql",
                    "-v",
                    "ON_ERROR_STOP=1",
                    "-U",
                    SYNTH_USER,
                    "-d",
                    SYNTH_DB,
                    input_text=mig002_sql,
                )

            _docker_cmd(
                "run",
                "-d",
                "--pull=never",
                "--name",
                be_name,
                "--network",
                net_name,
                "--read-only",
                "--tmpfs",
                "/tmp:rw,noexec,nosuid,nodev,size=64m",
                "--cap-drop=ALL",
                "--security-opt=no-new-privileges",
                "-p",
                f"127.0.0.1:{HOST_PORT}:8000",
                "-e",
                "POSTGRES_HOST=postgres",
                "-e",
                "POSTGRES_PORT=5432",
                "-e",
                f"POSTGRES_DB={SYNTH_DB}",
                "-e",
                f"POSTGRES_USER={SYNTH_USER}",
                "-e",
                f"POSTGRES_PASSWORD={SYNTH_SECRET}",
                BACKEND_IMAGE,
            )

            status, body = _wait_for_health(base_url, 200)
            self.assertEqual(status, 200)
            self.assertEqual(body, {"status": "ok", "database": "up"})

            # 1) Cria camisa sintética -> tem_foto=False e GET /foto -> 404.
            st, created, raw = _http_json(
                "POST",
                f"{base_url}/v1/camisas",
                {
                    "equipe": "Clube Foto Teste",
                    "temporada": "2026",
                    "modelo": "Titular",
                    "conservacao": "nova",
                },
            )
            self.assertEqual(st, 201, msg=raw)
            assert created is not None
            self.assertIs(created["tem_foto"], False)
            camisa_id = created["id"]

            st, _, raw_b = _http_bytes("GET", f"{base_url}/v1/camisas/{camisa_id}/foto")
            self.assertEqual(st, 404)
            self.assertEqual(json.loads(raw_b), {"error": "NOT_FOUND"})

            # 2) Valida 415 para corpo vazio, Content-Type inválido, SVG, HTML e assinatura divergente.
            invalid_cases = [
                (b"", {"Content-Type": "image/jpeg"}),
                (SAMPLE_JPEG, {}),
                (SAMPLE_JPEG, {"Content-Type": "image/gif"}),
                (b"<svg xmlns='http://www.w3.org/2000/svg'></svg>", {"Content-Type": "image/svg+xml"}),
                (b"<html><body>x</body></html>", {"Content-Type": "text/html"}),
                (b"<svg xmlns='http://www.w3.org/2000/svg'></svg>", {"Content-Type": "image/png"}),
                (SAMPLE_PNG, {"Content-Type": "image/jpeg"}),
                (SAMPLE_JPEG, {"Content-Type": "image/png"}),
            ]
            for payload_bytes, hdrs in invalid_cases:
                st, _, err_b = _http_bytes(
                    "PUT",
                    f"{base_url}/v1/camisas/{camisa_id}/foto",
                    body=payload_bytes,
                    headers=hdrs,
                )
                self.assertEqual(st, 415, msg=f"Esperado 415 para headers={hdrs}, obteve {st}: {err_b!r}")
                self.assertEqual(json.loads(err_b)["error"], "UNSUPPORTED_MEDIA_TYPE")

            # 3) Valida limite de 2 MiB: > 2 MiB -> 413; exatamente 2 MiB -> 200.
            too_large = SAMPLE_JPEG + (b"\x00" * (2 * 1024 * 1024 - len(SAMPLE_JPEG) + 1))
            st, _, err_b = _http_bytes(
                "PUT",
                f"{base_url}/v1/camisas/{camisa_id}/foto",
                body=too_large,
                headers={"Content-Type": "image/jpeg"},
            )
            self.assertEqual(st, 413, msg=err_b)
            self.assertEqual(json.loads(err_b)["error"], "PAYLOAD_TOO_LARGE")

            exact_limit = (
                SAMPLE_JPEG[:-2]
                + (b"\x00" * (2 * 1024 * 1024 - len(SAMPLE_JPEG)))
                + b"\xff\xd9"
            )
            st, _, ok_b = _http_bytes(
                "PUT",
                f"{base_url}/v1/camisas/{camisa_id}/foto",
                body=exact_limit,
                headers={"Content-Type": "image/jpeg"},
            )
            self.assertEqual(st, 200, msg=ok_b)
            self.assertEqual(
                json.loads(ok_b),
                {"camisa_id": camisa_id, "content_type": "image/jpeg", "bytes": 2 * 1024 * 1024},
            )

            # 4) Substitui JPEG por PNG menor e verifica GET + headers + tem_foto=True.
            st, _, ok_b = _http_bytes(
                "PUT",
                f"{base_url}/v1/camisas/{camisa_id}/foto",
                body=SAMPLE_PNG,
                headers={"Content-Type": "image/png; charset=binary"},
            )
            self.assertEqual(st, 200, msg=ok_b)
            self.assertEqual(
                json.loads(ok_b),
                {"camisa_id": camisa_id, "content_type": "image/png", "bytes": len(SAMPLE_PNG)},
            )

            st, hdrs, got_bytes = _http_bytes("GET", f"{base_url}/v1/camisas/{camisa_id}/foto")
            self.assertEqual(st, 200)
            self.assertEqual(got_bytes, SAMPLE_PNG)
            self.assertEqual(hdrs.get("content-type"), "image/png")
            self.assertEqual(hdrs.get("x-content-type-options"), "nosniff")
            self.assertEqual(hdrs.get("cache-control"), "no-store")

            # Verifica tem_foto=True em listagem, busca ?q= e PUT /v1/camisas/{id}.
            st, listed, _ = _http_json("GET", f"{base_url}/v1/camisas?q=Foto")
            self.assertEqual(st, 200)
            assert listed is not None
            self.assertEqual(len(listed["items"]), 1)
            self.assertIs(listed["items"][0]["tem_foto"], True)

            st, updated_shirt, _ = _http_json(
                "PUT",
                f"{base_url}/v1/camisas/{camisa_id}",
                {
                    "equipe": "Clube Foto Atualizado",
                    "temporada": "2026",
                    "modelo": "Reserva",
                    "conservacao": "excelente",
                },
            )
            self.assertEqual(st, 200)
            assert updated_shirt is not None
            self.assertIs(updated_shirt["tem_foto"], True)

            # 5) 404 para camisa inexistente e 422 para ID inválido.
            for method in ("GET", "PUT", "DELETE"):
                hdrs_req = {"Content-Type": "image/jpeg"} if method == "PUT" else {}
                body_req = SAMPLE_JPEG if method == "PUT" else None
                st_nf, _, _ = _http_bytes(method, f"{base_url}/v1/camisas/999999/foto", body=body_req, headers=hdrs_req)
                self.assertEqual(st_nf, 404)
                st_inv, _, _ = _http_bytes(method, f"{base_url}/v1/camisas/0/foto", body=body_req, headers=hdrs_req)
                self.assertEqual(st_inv, 422)

            # 6) Indisponibilidade controlada do PostgreSQL -> 503 sem vazar segredo + recuperação 200.
            _docker_cmd("network", "disconnect", net_name, pg_name)
            for method in ("GET", "PUT", "DELETE"):
                hdrs_req = {"Content-Type": "image/jpeg"} if method == "PUT" else {}
                body_req = SAMPLE_JPEG if method == "PUT" else None
                st_503, _, body_503 = _http_bytes(
                    method,
                    f"{base_url}/v1/camisas/{camisa_id}/foto",
                    body=body_req,
                    headers=hdrs_req,
                )
                self.assertEqual(st_503, 503, msg=f"Esperado 503 em {method}, obteve {st_503}: {body_503!r}")
                self.assertEqual(json.loads(body_503).get("error"), "DB_UNAVAILABLE")
                self.assertNotIn(SYNTH_SECRET, body_503.decode("utf-8", errors="replace"))

            _docker_cmd("network", "connect", "--alias", "postgres", net_name, pg_name)
            st, _ = _wait_for_health(base_url, 200)
            self.assertEqual(st, 200)

            # 7) Reinício controlado de PostgreSQL E backend preservando o volume -> foto persiste.
            _docker_cmd("restart", pg_name)
            pg_ready_after = False
            for _ in range(30):
                res = _docker_cmd(
                    "exec",
                    pg_name,
                    "pg_isready",
                    "-U",
                    SYNTH_USER,
                    "-d",
                    SYNTH_DB,
                    check=False,
                )
                if res.returncode == 0:
                    pg_ready_after = True
                    break
                time.sleep(0.5)
            self.assertTrue(pg_ready_after, "PostgreSQL não ficou pronto após restart")

            _docker_cmd("restart", be_name)
            st, _ = _wait_for_health(base_url, 200)
            self.assertEqual(st, 200)

            st, hdrs, persisted_bytes = _http_bytes("GET", f"{base_url}/v1/camisas/{camisa_id}/foto")
            self.assertEqual(st, 200)
            self.assertEqual(persisted_bytes, SAMPLE_PNG)
            self.assertEqual(hdrs.get("content-type"), "image/png")

            # 8) Remoção explícita da foto (DELETE 204) preserva a camisa e zera tem_foto.
            st, _, del_body = _http_bytes("DELETE", f"{base_url}/v1/camisas/{camisa_id}/foto")
            self.assertEqual(st, 204)
            self.assertEqual(del_body, b"")

            st, _, _ = _http_bytes("GET", f"{base_url}/v1/camisas/{camisa_id}/foto")
            self.assertEqual(st, 404)

            st, _, _ = _http_bytes("DELETE", f"{base_url}/v1/camisas/{camisa_id}/foto")
            self.assertEqual(st, 404)

            st, listed_after, _ = _http_json("GET", f"{base_url}/v1/camisas?q=Atualizado")
            self.assertEqual(st, 200)
            assert listed_after is not None
            self.assertEqual(len(listed_after["items"]), 1)
            self.assertIs(listed_after["items"][0]["tem_foto"], False)

            inspect_restarts = _docker_cmd(
                "inspect",
                "--format",
                "{{.RestartCount}}",
                be_name,
            )
            self.assertEqual(inspect_restarts.stdout.strip(), "0")
        finally:
            _docker_cmd("rm", "-f", be_name, check=False)
            _docker_cmd("rm", "-f", pg_name, check=False)
            _docker_cmd("network", "rm", net_name, check=False)
            _docker_cmd("volume", "rm", "-f", vol_name, check=False)


if __name__ == "__main__":
    unittest.main()
