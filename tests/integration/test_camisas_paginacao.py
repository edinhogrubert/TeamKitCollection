"""Teste de integração real da paginação RF-14 no laboratório rootless AGT-004.

Valida GET /v1/camisas?limit=...&offset=... com >100 registros sintéticos no
PostgreSQL 16, empates em equipe_az, filtros combinados + paginação, varredura
completa sem omissões nem duplicações, página vazia além do total, erros 422 e
indisponibilidade 503/recuperação.

Execução explícita:
    TKC_RUN_ROOTLESS_AGT004=1 python3 -m unittest -v tests/integration/test_camisas_paginacao.py
"""
import json
import os
from pathlib import Path
import subprocess
import time
import unittest
import urllib.error
import urllib.parse
import urllib.request
import uuid

AGT004_UID = os.getenv("TKC_AGT004_UID", "1002")
AGT004_SOCKET = f"unix:///run/user/{AGT004_UID}/docker.sock"
BACKEND_IMAGE = os.getenv("TKC_AGT004_BACKEND_IMAGE", "tkc/agt004-backend:p04-test")
POSTGRES_IMAGE = os.getenv("TKC_AGT004_POSTGRES_IMAGE", "postgres:16-alpine")
HOST_PORT = os.getenv("TKC_AGT004_PAGINACAO_PORT", "18008")
MIGRATIONS_DIR = Path(__file__).resolve().parents[2] / "src" / "backend" / "migrations"
MIGRATION_001 = MIGRATIONS_DIR / "001_camisas.sql"
MIGRATION_002 = MIGRATIONS_DIR / "002_camisa_fotos.sql"

SYNTH_DB = "tkc_paginacao_synth"
SYNTH_USER = "tkc_paginacao_user"
SYNTH_SECRET = "tkc-paginacao-synth-secret-never-echo"

SAMPLE_JPEG = b"\xff\xd8\xff\xe0\x00\x10JFIF\x00\x01\x01\x00\x00\x01\x00\x01\x00\x00\xff\xd9"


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


def _http_put_jpeg(url: str, body: bytes) -> int:
    req = urllib.request.Request(
        url,
        data=body,
        headers={"Content-Type": "image/jpeg"},
        method="PUT",
    )
    with urllib.request.urlopen(req, timeout=8.0) as resp:
        return resp.status


def _wait_for_health(base_url: str, expected_status: int, timeout_s: float = 20.0) -> int:
    deadline = time.monotonic() + timeout_s
    last_status = 0
    while time.monotonic() < deadline:
        try:
            status, _, _ = _http_json("GET", f"{base_url}/health", timeout=3.0)
            last_status = status
            if status == expected_status:
                return status
        except (urllib.error.URLError, ConnectionError, TimeoutError):
            pass
        time.sleep(0.5)
    raise AssertionError(f"Timeout aguardando /health={expected_status}; último={last_status}")


@unittest.skipUnless(
    os.getenv("TKC_RUN_ROOTLESS_AGT004") == "1",
    "Execução explícita de integração rootless AGT-004 desabilitada",
)
class TestCamisasPaginacaoRootlessAGT004(unittest.TestCase):
    """Valida paginação RF-14 (>100 itens, empates, filtros, página vazia, 422 e 503)."""

    def test_paginacao_completa_sem_omissoes_ou_duplicacoes(self) -> None:
        run_id = uuid.uuid4().hex[:8]
        net_name = f"tkc-pag-net-{run_id}"
        pg_name = f"tkc-pag-pg-{run_id}"
        be_name = f"tkc-pag-be-{run_id}"
        base_url = f"http://127.0.0.1:{HOST_PORT}"

        mig001_sql = MIGRATION_001.read_text(encoding="utf-8")
        mig002_sql = MIGRATION_002.read_text(encoding="utf-8")

        try:
            _docker_cmd("network", "create", net_name)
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

            for mig in (mig001_sql, mig002_sql):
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
                    input_text=mig,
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

            self.assertEqual(_wait_for_health(base_url, 200), 200)

            # Cria 105 camisas sintéticas, incluindo empates de nome para testar desempate estável.
            created_ids: list[int] = []
            tie_ids: list[int] = []
            for idx in range(105):
                if idx in (0, 25, 50, 75, 104):
                    equipe = "Empate FC"
                    conservacao = "nova"
                else:
                    equipe = f"Clube Pag {idx:03d}"
                    conservacao = "boa" if idx % 2 == 0 else "regular"
                st, item, raw = _http_json(
                    "POST",
                    f"{base_url}/v1/camisas",
                    {
                        "equipe": equipe,
                        "temporada": "2026",
                        "modelo": f"Modelo {idx:03d}",
                        "conservacao": conservacao,
                    },
                )
                self.assertEqual(st, 201, msg=raw)
                assert item is not None
                created_ids.append(item["id"])
                if equipe == "Empate FC":
                    tie_ids.append(item["id"])
                    if idx in (0, 50, 104):
                        self.assertEqual(
                            _http_put_jpeg(f"{base_url}/v1/camisas/{item['id']}/foto", SAMPLE_JPEG),
                            200,
                        )

            # Percorre todas as páginas de 20 itens em ordem equipe_az -> 105 itens únicos sem omissões.
            collected_ids: list[int] = []
            for offset in range(0, 105, 20):
                st, page, _ = _http_json(
                    "GET",
                    f"{base_url}/v1/camisas?ordem=equipe_az&limit=20&offset={offset}",
                )
                self.assertEqual(st, 200)
                assert page is not None
                self.assertEqual(page["total"], 105)
                self.assertEqual(page["limit"], 20)
                self.assertEqual(page["offset"], offset)
                collected_ids.extend(item["id"] for item in page["items"])

            self.assertEqual(len(collected_ids), 105)
            self.assertEqual(set(collected_ids), set(created_ids))

            # Empates em equipe_az ordenam por id DESC dentro de "Empate FC".
            st, tie_page, _ = _http_json(
                "GET",
                f"{base_url}/v1/camisas?q=Empate&ordem=equipe_az&limit=2&offset=1",
            )
            self.assertEqual(st, 200)
            assert tie_page is not None
            self.assertEqual(tie_page["total"], 5)
            expected_ties_desc = list(reversed(tie_ids))
            self.assertEqual(
                [x["id"] for x in tie_page["items"]],
                expected_ties_desc[1:3],
            )

            # Filtros combinados + paginação + total consistente.
            st, filtered_page, _ = _http_json(
                "GET",
                f"{base_url}/v1/camisas?q=Empate&conservacao=nova&foto=com&limit=2&offset=1",
            )
            self.assertEqual(st, 200)
            assert filtered_page is not None
            self.assertEqual(filtered_page["total"], 3)
            self.assertEqual(len(filtered_page["items"]), 2)
            self.assertTrue(all(x["tem_foto"] is True for x in filtered_page["items"]))

            # Página vazia além do total mantém total correto.
            st, empty_page, _ = _http_json(
                "GET",
                f"{base_url}/v1/camisas?limit=20&offset=200",
            )
            self.assertEqual(st, 200)
            assert empty_page is not None
            self.assertEqual(
                empty_page,
                {"items": [], "total": 105, "limit": 20, "offset": 200},
            )

            # Limites inválidos retornam 422.
            for bad_qs in ("limit=0", "limit=101", "offset=-1", "limit=abc", "offset=xyz"):
                st_422, body_422, _ = _http_json("GET", f"{base_url}/v1/camisas?{bad_qs}")
                self.assertEqual(st_422, 422)
                assert body_422 is not None
                self.assertIn("detail", body_422)

            # 503 sem segredo e recuperação 200.
            _docker_cmd("network", "disconnect", net_name, pg_name)
            st_503, body_503, raw_503 = _http_json(
                "GET", f"{base_url}/v1/camisas?limit=20&offset=0"
            )
            self.assertEqual(st_503, 503)
            assert body_503 is not None
            self.assertEqual(body_503.get("error"), "DB_UNAVAILABLE")
            self.assertNotIn(SYNTH_SECRET, raw_503)

            _docker_cmd("network", "connect", "--alias", "postgres", net_name, pg_name)
            self.assertEqual(_wait_for_health(base_url, 200), 200)
        finally:
            _docker_cmd("rm", "-f", be_name, check=False)
            _docker_cmd("rm", "-f", pg_name, check=False)
            _docker_cmd("network", "rm", net_name, check=False)


if __name__ == "__main__":
    unittest.main()
