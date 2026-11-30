"""Teste de integração real do catálogo de camisas no laboratório rootless AGT-004.

Exercita POST /v1/camisas e GET /v1/camisas (FastAPI + Pydantic + Psycopg 3 + PostgreSQL 16)
com migração idempotente, dados sintéticos, erro 422, indisponibilidade 503, recuperação 200
e persistência após reinício controlado do backend, sem alterar o laboratório do AGT-003.

Execução explícita:
    TKC_RUN_ROOTLESS_AGT004=1 python3 -m unittest -v tests/integration/test_camisas_rootless_agt004.py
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
BACKEND_IMAGE = os.getenv("TKC_AGT004_BACKEND_IMAGE", "tkc/agt004-backend:camisas-test")
POSTGRES_IMAGE = os.getenv("TKC_AGT004_POSTGRES_IMAGE", "postgres:16-alpine")
HOST_PORT = os.getenv("TKC_AGT004_CAMISAS_PORT", "18005")
MIGRATION_PATH = Path(__file__).resolve().parents[2] / "src" / "backend" / "migrations" / "001_camisas.sql"

SYNTH_DB = "tkc_camisas_synth"
SYNTH_USER = "tkc_camisas_user"
SYNTH_SECRET = "tkc-camisas-synth-secret-never-echo"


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


def _http_json(method: str, url: str, payload: dict | None = None, timeout: float = 8.0) -> tuple[int, dict, str]:
    """Executa requisição HTTP JSON retornando (status_code, json_body, raw_text)."""
    data = json.dumps(payload).encode("utf-8") if payload is not None else None
    headers = {"Content-Type": "application/json"} if payload is not None else {}
    req = urllib.request.Request(url, data=data, headers=headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            raw = resp.read().decode("utf-8")
            return resp.status, json.loads(raw), raw
    except urllib.error.HTTPError as err:
        with err:
            raw = err.read().decode("utf-8")
            return err.code, json.loads(raw), raw


@unittest.skipUnless(
    os.getenv("TKC_RUN_ROOTLESS_AGT004") == "1",
    "Execução explícita de integração rootless AGT-004 desabilitada",
)
class TestCamisasRootlessAGT004(unittest.TestCase):
    """Valida POST/GET /v1/camisas, 422, 503, recuperação e persistência após reinício."""

    def test_camisas_crud_minimo_falha_e_persistencia_apos_reinicio(self) -> None:
        run_id = uuid.uuid4().hex[:8]
        net_name = f"tkc-camisas-net-{run_id}"
        pg_name = f"tkc-camisas-pg-{run_id}"
        be_name = f"tkc-camisas-be-{run_id}"
        base_url = f"http://127.0.0.1:{HOST_PORT}"
        migration_sql = MIGRATION_PATH.read_text(encoding="utf-8")

        try:
            info = _docker_cmd("info", "--format", "{{.SecurityOptions}}")
            self.assertIn("name=rootless", info.stdout)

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
                pg_name,
                "--cap-drop=ALL",
                "--cap-add=CHOWN",
                "--cap-add=DAC_OVERRIDE",
                "--cap-add=FOWNER",
                "--cap-add=SETGID",
                "--cap-add=SETUID",
                "--security-opt=no-new-privileges",
                "--memory=256m",
                "--cpus=0.5",
                "-e",
                f"POSTGRES_DB={SYNTH_DB}",
                "-e",
                f"POSTGRES_USER={SYNTH_USER}",
                "-e",
                f"POSTGRES_PASSWORD={SYNTH_SECRET}",
                POSTGRES_IMAGE,
            )

            for _ in range(30):
                ready = _docker_cmd(
                    "exec",
                    pg_name,
                    "pg_isready",
                    "-U",
                    SYNTH_USER,
                    "-d",
                    SYNTH_DB,
                    check=False,
                )
                if ready.returncode == 0:
                    break
                time.sleep(0.5)
            else:
                self.fail("PostgreSQL sintético não ficou pronto no tempo esperado")

            # Aplica migração duas vezes para comprovar idempotência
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
                    input_text=migration_sql,
                )

            _docker_cmd(
                "run",
                "-d",
                "--pull=never",
                "--name",
                be_name,
                "--network",
                net_name,
                "--cap-drop=ALL",
                "--security-opt=no-new-privileges",
                "--memory=256m",
                "--cpus=0.5",
                "--pids-limit=128",
                "-p",
                f"127.0.0.1:{HOST_PORT}:8000",
                "-e",
                f"POSTGRES_HOST={pg_name}",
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

            for _ in range(30):
                try:
                    st, _, _ = _http_json("GET", f"{base_url}/health")
                    if st == 200:
                        break
                except Exception:
                    time.sleep(0.5)
            else:
                self.fail("Backend não respondeu /health 200 no tempo esperado")

            # Lista inicial vazia
            st_empty, body_empty, _ = _http_json("GET", f"{base_url}/v1/camisas")
            self.assertEqual(st_empty, 200)
            self.assertEqual(body_empty, {"items": []})

            # Validação 422: campo desconhecido, vazio após trim e conservação inválida
            for bad_payload in (
                {
                    "equipe": "Clube Teste",
                    "temporada": "2025",
                    "modelo": "titular",
                    "conservacao": "nova",
                    "campo_extra": "nao_permitido",
                },
                {
                    "equipe": "   ",
                    "temporada": "2025",
                    "modelo": "titular",
                    "conservacao": "nova",
                },
                {
                    "equipe": "Clube Teste",
                    "temporada": "2025",
                    "modelo": "titular",
                    "conservacao": "desgastada",
                },
            ):
                st_bad, body_bad, raw_bad = _http_json(
                    "POST", f"{base_url}/v1/camisas", bad_payload
                )
                self.assertEqual(st_bad, 422, f"Esperado 422 para {bad_payload}, obtido {st_bad}: {raw_bad}")
                self.assertIn("detail", body_bad)
                self.assertNotIn(SYNTH_SECRET, raw_bad)

            # Cadastro de 2 camisas sintéticas
            st1, item1, _ = _http_json(
                "POST",
                f"{base_url}/v1/camisas",
                {
                    "equipe": "  Atlético Sintético  ",
                    "temporada": "2025",
                    "modelo": "titular",
                    "conservacao": "nova",
                },
            )
            self.assertEqual(st1, 201)
            self.assertEqual(item1["equipe"], "Atlético Sintético")
            self.assertIsInstance(item1["id"], int)
            self.assertIn("created_at", item1)

            st2, item2, _ = _http_json(
                "POST",
                f"{base_url}/v1/camisas",
                {
                    "equipe": "Seleção Laboratório",
                    "temporada": "2025/26",
                    "modelo": "reserva",
                    "conservacao": "excelente",
                },
            )
            self.assertEqual(st2, 201)
            self.assertGreater(item2["id"], item1["id"])

            # Listagem em ordem decrescente de id
            st_list, body_list, _ = _http_json("GET", f"{base_url}/v1/camisas")
            self.assertEqual(st_list, 200)
            self.assertEqual([x["id"] for x in body_list["items"]], [item2["id"], item1["id"]])

            # Indisponibilidade controlada do banco -> 503 sem vazar segredo
            _docker_cmd("network", "disconnect", net_name, pg_name)
            for method, payload in (("GET", None), ("POST", {
                "equipe": "Teste Falha",
                "temporada": "2026",
                "modelo": "especial",
                "conservacao": "boa",
            })):
                st_down, body_down, raw_down = _http_json(method, f"{base_url}/v1/camisas", payload)
                self.assertEqual(st_down, 503)
                self.assertEqual(body_down.get("error"), "DB_UNAVAILABLE")
                self.assertNotIn(SYNTH_SECRET, raw_down)

            # Recuperação
            _docker_cmd("network", "connect", "--alias", pg_name, net_name, pg_name)
            st_rec, body_rec, _ = _http_json("GET", f"{base_url}/v1/camisas")
            self.assertEqual(st_rec, 200)
            self.assertEqual(len(body_rec["items"]), 2)

            # Persistência após reinício controlado do backend (mesmo banco/dados preservados)
            _docker_cmd("restart", be_name)
            for _ in range(30):
                try:
                    st_after, _, _ = _http_json("GET", f"{base_url}/health")
                    if st_after == 200:
                        break
                except Exception:
                    time.sleep(0.5)
            else:
                self.fail("Backend não voltou após reinício controlado")

            st_persist, body_persist, _ = _http_json("GET", f"{base_url}/v1/camisas")
            self.assertEqual(st_persist, 200)
            self.assertEqual([x["id"] for x in body_persist["items"]], [item2["id"], item1["id"]])
            self.assertEqual(body_persist["items"][0]["equipe"], "Seleção Laboratório")
            self.assertEqual(body_persist["items"][1]["equipe"], "Atlético Sintético")
        finally:
            _docker_cmd("rm", "-f", be_name, check=False)
            _docker_cmd("rm", "-f", pg_name, check=False)
            _docker_cmd("network", "rm", net_name, check=False)


if __name__ == "__main__":
    unittest.main()
