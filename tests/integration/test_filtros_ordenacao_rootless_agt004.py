"""Teste de integração real de filtros combinados e ordenação no laboratório rootless AGT-004.

Exercita GET /v1/camisas?q=...&conservacao=...&foto=...&ordem=... (FastAPI + Pydantic +
Psycopg 3 + PostgreSQL 16) com amostra >105 registros sintéticos, filtros individuais e
combinados antes do LIMIT 100, três ordenações estáveis, erro 422, comportamento
controlado sem e com migração 002, indisponibilidade 503 e recuperação 200.

Execução explícita:
    TKC_RUN_ROOTLESS_AGT004=1 python3 -m unittest -v tests/integration/test_filtros_ordenacao_rootless_agt004.py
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
BACKEND_IMAGE = os.getenv("TKC_AGT004_BACKEND_IMAGE", "tkc/agt004-backend:filtros-test")
POSTGRES_IMAGE = os.getenv("TKC_AGT004_POSTGRES_IMAGE", "postgres:16-alpine")
HOST_PORT = os.getenv("TKC_AGT004_FILTROS_PORT", "18007")
MIGRATIONS_DIR = Path(__file__).resolve().parents[2] / "src" / "backend" / "migrations"
MIGRATION_001 = MIGRATIONS_DIR / "001_camisas.sql"
MIGRATION_002 = MIGRATIONS_DIR / "002_camisa_fotos.sql"

SYNTH_DB = "tkc_filtros_synth"
SYNTH_USER = "tkc_filtros_user"
SYNTH_SECRET = "tkc-filtros-synth-secret-never-echo"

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
class TestFiltrosOrdenacaoRootlessAGT004(unittest.TestCase):
    """Valida filtros combinados, ordenações, >105 registros, 422 e 503 em /v1/camisas."""

    def test_filtros_combinados_ordenacao_e_limite_105(self) -> None:
        run_id = uuid.uuid4().hex[:8]
        net_name = f"tkc-filtros-net-{run_id}"
        pg_name = f"tkc-filtros-pg-{run_id}"
        be_name = f"tkc-filtros-be-{run_id}"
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

            # Aplica apenas 001 inicialmente para validar comportamento pré-002.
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

            # Sem tabela 002: GET sem filtro de foto funciona; GET com filtro de foto falha de forma controlada (503).
            st_pre, body_pre, _ = _http_json("GET", f"{base_url}/v1/camisas?conservacao=nova&ordem=equipe_az")
            self.assertEqual(st_pre, 200)
            self.assertEqual(
                body_pre, {"items": [], "total": 0, "limit": 100, "offset": 0}
            )

            for foto_val in ("com", "sem"):
                st_nofoto, body_nofoto, raw_nofoto = _http_json(
                    "GET", f"{base_url}/v1/camisas?foto={foto_val}"
                )
                self.assertEqual(st_nofoto, 503)
                assert body_nofoto is not None
                self.assertEqual(body_nofoto.get("error"), "DB_UNAVAILABLE")
                self.assertNotIn(SYNTH_SECRET, raw_nofoto)

            # Aplica 002 de forma idempotente (2x).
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
                    input_text=mig002_sql,
                )

            # Cria 4 camisas alvo (IDs mais baixos) + 102 camisas filler (IDs mais altos) = 106 registros.
            seed_specs = [
                ("Alpha FC", "2024", "Titular", "nova", True),
                ("alpha fc", "2025", "Reserva", "excelente", False),
                ("Beta SC", "2023", "Terceira", "boa", True),
                ("Gamma EC", "2026", "Especial", "nova", False),
            ]
            created_targets: list[dict] = []
            for equipe, temporada, modelo, conservacao, with_photo in seed_specs:
                st, item, raw = _http_json(
                    "POST",
                    f"{base_url}/v1/camisas",
                    {
                        "equipe": equipe,
                        "temporada": temporada,
                        "modelo": modelo,
                        "conservacao": conservacao,
                    },
                )
                self.assertEqual(st, 201, msg=raw)
                assert item is not None
                if with_photo:
                    self.assertEqual(
                        _http_put_jpeg(f"{base_url}/v1/camisas/{item['id']}/foto", SAMPLE_JPEG),
                        200,
                    )
                created_targets.append(item)

            filler_ids: list[int] = []
            for idx in range(102):
                st, item, raw = _http_json(
                    "POST",
                    f"{base_url}/v1/camisas",
                    {
                        "equipe": f"Zebra Filler {idx:03d}",
                        "temporada": "2022",
                        "modelo": "Treino",
                        "conservacao": "regular",
                    },
                )
                self.assertEqual(st, 201, msg=raw)
                assert item is not None
                filler_ids.append(item["id"])

            # Lista padrão (recentes) limita em 100 e não inclui os 4 alvos iniciais.
            st, body_default, _ = _http_json("GET", f"{base_url}/v1/camisas")
            self.assertEqual(st, 200)
            assert body_default is not None
            self.assertEqual(len(body_default["items"]), 100)
            self.assertEqual(body_default["items"][0]["id"], filler_ids[-1])

            # Ordenação antigas alcança os alvos além do 100º registro.
            st, body_antigas, _ = _http_json("GET", f"{base_url}/v1/camisas?ordem=antigas")
            self.assertEqual(st, 200)
            assert body_antigas is not None
            self.assertEqual(len(body_antigas["items"]), 100)
            self.assertEqual(
                [x["id"] for x in body_antigas["items"][:4]],
                [x["id"] for x in created_targets],
            )

            # Ordenação equipe_az: case-insensitive com desempate estável id DESC ("alpha fc" antes de "Alpha FC").
            st, body_az, _ = _http_json("GET", f"{base_url}/v1/camisas?ordem=equipe_az")
            self.assertEqual(st, 200)
            assert body_az is not None
            self.assertEqual(
                [x["id"] for x in body_az["items"][:4]],
                [
                    created_targets[1]["id"],  # alpha fc (id maior)
                    created_targets[0]["id"],  # Alpha FC (id menor)
                    created_targets[2]["id"],  # Beta SC
                    created_targets[3]["id"],  # Gamma EC
                ],
            )

            # Filtros individuais: conservacao e foto (alcançando além do 100º).
            st, body_nova, _ = _http_json("GET", f"{base_url}/v1/camisas?conservacao=nova&ordem=antigas")
            self.assertEqual(st, 200)
            assert body_nova is not None
            self.assertEqual(
                [x["id"] for x in body_nova["items"]],
                [created_targets[0]["id"], created_targets[3]["id"]],
            )

            st, body_com, _ = _http_json("GET", f"{base_url}/v1/camisas?foto=com&ordem=recentes")
            self.assertEqual(st, 200)
            assert body_com is not None
            self.assertEqual(
                [x["id"] for x in body_com["items"]],
                [created_targets[2]["id"], created_targets[0]["id"]],
            )
            self.assertTrue(all(x["tem_foto"] is True for x in body_com["items"]))

            st, body_sem, _ = _http_json("GET", f"{base_url}/v1/camisas?foto=sem&ordem=antigas")
            self.assertEqual(st, 200)
            assert body_sem is not None
            self.assertEqual(len(body_sem["items"]), 100)
            self.assertEqual(
                [x["id"] for x in body_sem["items"][:2]],
                [created_targets[1]["id"], created_targets[3]["id"]],
            )
            self.assertTrue(all(x["tem_foto"] is False for x in body_sem["items"]))

            # Filtros combinados (q + conservacao + foto + ordem) aplicados por AND antes de LIMIT 100.
            query = urllib.parse.urlencode(
                {"q": "alpha", "conservacao": "nova", "foto": "com", "ordem": "equipe_az"}
            )
            st, body_combo, _ = _http_json("GET", f"{base_url}/v1/camisas?{query}")
            self.assertEqual(st, 200)
            assert body_combo is not None
            self.assertEqual([x["id"] for x in body_combo["items"]], [created_targets[0]["id"]])
            self.assertIs(body_combo["items"][0]["tem_foto"], True)

            # Combinação sem correspondência -> 200 com lista vazia.
            st, body_none, _ = _http_json(
                "GET",
                f"{base_url}/v1/camisas?q=Gamma&conservacao=nova&foto=com",
            )
            self.assertEqual(st, 200)
            self.assertEqual(
                body_none, {"items": [], "total": 0, "limit": 100, "offset": 0}
            )

            # Valores inválidos retornam 422 estruturado.
            for invalid_qs in (
                "conservacao=desgastada",
                "conservacao=",
                "foto=talvez",
                "foto=",
                "ordem=aleatoria",
                "ordem=",
                f"q={'x' * 81}",
            ):
                st_422, body_422, _ = _http_json("GET", f"{base_url}/v1/camisas?{invalid_qs}")
                self.assertEqual(st_422, 422, msg=f"Esperado 422 para {invalid_qs}, obteve {st_422}")
                assert body_422 is not None
                self.assertIn("detail", body_422)

            # Indisponibilidade controlada do banco -> 503 sem vazar segredo + recuperação 200.
            _docker_cmd("network", "disconnect", net_name, pg_name)
            st_503, body_503, raw_503 = _http_json(
                "GET", f"{base_url}/v1/camisas?conservacao=nova&foto=com&ordem=equipe_az"
            )
            self.assertEqual(st_503, 503)
            assert body_503 is not None
            self.assertEqual(body_503.get("error"), "DB_UNAVAILABLE")
            self.assertNotIn(SYNTH_SECRET, raw_503)

            _docker_cmd("network", "connect", "--alias", "postgres", net_name, pg_name)
            self.assertEqual(_wait_for_health(base_url, 200), 200)

            st_rec, body_rec, _ = _http_json(
                "GET", f"{base_url}/v1/camisas?{query}"
            )
            self.assertEqual(st_rec, 200)
            assert body_rec is not None
            self.assertEqual([x["id"] for x in body_rec["items"]], [created_targets[0]["id"]])
        finally:
            _docker_cmd("rm", "-f", be_name, check=False)
            _docker_cmd("rm", "-f", pg_name, check=False)
            _docker_cmd("network", "rm", net_name, check=False)


if __name__ == "__main__":
    unittest.main()
