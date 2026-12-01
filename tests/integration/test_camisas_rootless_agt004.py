"""Teste de integração real do catálogo de camisas no laboratório rootless AGT-004.

Exercita POST/GET (com busca ?q=)/PUT/DELETE em /v1/camisas (FastAPI + Pydantic +
Psycopg 3 + PostgreSQL 16) com migração idempotente, dados sintéticos, erro 422/404,
indisponibilidade 503, recuperação 200, busca além do 100º registro e persistência
após reinício controlado do backend, sem alterar o laboratório do AGT-003.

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
import urllib.parse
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


def _http_json(method: str, url: str, payload: dict | None = None, timeout: float = 8.0) -> tuple[int, dict | None, str]:
    """Executa requisição HTTP retornando (status_code, json_body_ou_None, raw_text)."""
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


@unittest.skipUnless(
    os.getenv("TKC_RUN_ROOTLESS_AGT004") == "1",
    "Execução explícita de integração rootless AGT-004 desabilitada",
)
class TestCamisasRootlessAGT004(unittest.TestCase):
    """Valida POST/GET/busca/PUT/DELETE /v1/camisas, 404, 422, 503 e persistência."""

    def test_camisas_crud_busca_falha_e_persistencia_apos_reinicio(self) -> None:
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
            self.assertEqual(
                body_empty, {"items": [], "total": 0, "limit": 100, "offset": 0}
            )

            # Validação 422 no POST e na busca ?q= > 80 chars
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
                self.assertEqual(st_bad, 422, f"Esperado 422, obtido {st_bad}: {raw_bad}")
                self.assertIn("detail", body_bad)
                self.assertNotIn(SYNTH_SECRET, raw_bad)

            st_q_long, _, _ = _http_json(
                "GET", f"{base_url}/v1/camisas?q={'a' * 81}"
            )
            self.assertEqual(st_q_long, 422)

            # Cadastro de camisas sintéticas (inclui caracteres %, _ e \ para testar busca literal)
            st1, item1, _ = _http_json(
                "POST",
                f"{base_url}/v1/camisas",
                {
                    "equipe": "  Atlético 100%_\\Literal  ",
                    "temporada": "2025",
                    "modelo": "titular",
                    "conservacao": "nova",
                },
            )
            self.assertEqual(st1, 201)
            self.assertEqual(item1["equipe"], "Atlético 100%_\\Literal")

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

            # Busca parcial case-insensitive e caracteres literais % / _ / \
            q_literal = urllib.parse.quote("100%_\\lItErAl")
            st_q1, body_q1, _ = _http_json("GET", f"{base_url}/v1/camisas?q={q_literal}")
            self.assertEqual(st_q1, 200)
            self.assertEqual([x["id"] for x in body_q1["items"]], [item1["id"]])

            # Busca com somente espaços equivale a filtro ausente
            st_q_space, body_q_space, _ = _http_json(
                "GET", f"{base_url}/v1/camisas?q=%20%20%20"
            )
            self.assertEqual(st_q_space, 200)
            self.assertEqual([x["id"] for x in body_q_space["items"]], [item2["id"], item1["id"]])

            # PUT 200 preservando id e created_at + 404 + 422
            st_put, put_body, _ = _http_json(
                "PUT",
                f"{base_url}/v1/camisas/{item2['id']}",
                {
                    "equipe": "Seleção Editada",
                    "temporada": "2026",
                    "modelo": "especial",
                    "conservacao": "boa",
                },
            )
            self.assertEqual(st_put, 200)
            self.assertEqual(put_body["id"], item2["id"])
            self.assertEqual(put_body["created_at"], item2["created_at"])
            self.assertEqual(put_body["equipe"], "Seleção Editada")
            self.assertEqual(put_body["conservacao"], "boa")

            st_put_404, body_put_404, _ = _http_json(
                "PUT",
                f"{base_url}/v1/camisas/999999",
                {
                    "equipe": "Inexistente",
                    "temporada": "2026",
                    "modelo": "titular",
                    "conservacao": "nova",
                },
            )
            self.assertEqual(st_put_404, 404)
            self.assertEqual(body_put_404, {"error": "NOT_FOUND"})

            st_put_422, _, _ = _http_json(
                "PUT",
                f"{base_url}/v1/camisas/0",
                {
                    "equipe": "Invalida",
                    "temporada": "2026",
                    "modelo": "titular",
                    "conservacao": "nova",
                },
            )
            self.assertEqual(st_put_422, 422)

            # DELETE 204 (sem corpo) + 404 + 422
            st_del, body_del, raw_del = _http_json(
                "DELETE", f"{base_url}/v1/camisas/{item2['id']}"
            )
            self.assertEqual(st_del, 204)
            self.assertIsNone(body_del)
            self.assertEqual(raw_del, "")

            st_del_404, body_del_404, _ = _http_json(
                "DELETE", f"{base_url}/v1/camisas/{item2['id']}"
            )
            self.assertEqual(st_del_404, 404)
            self.assertEqual(body_del_404, {"error": "NOT_FOUND"})

            st_del_422, _, _ = _http_json("DELETE", f"{base_url}/v1/camisas/0")
            self.assertEqual(st_del_422, 422)

            # Busca além do 100º registro: insere 105 registros extras via SQL sintético
            bulk_sql = (
                "INSERT INTO camisas (equipe, temporada, modelo, conservacao) "
                "SELECT 'Clube Lote ' || g, '2025', 'titular', 'regular' "
                "FROM generate_series(1, 105) AS g;"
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
                input_text=bulk_sql,
            )

            # item1 está além dos primeiros 100 em ORDER BY id DESC, mas a busca deve encontrá-lo
            st_beyond, body_beyond, _ = _http_json(
                "GET", f"{base_url}/v1/camisas?q={q_literal}"
            )
            self.assertEqual(st_beyond, 200)
            self.assertEqual([x["id"] for x in body_beyond["items"]], [item1["id"]])

            # Indisponibilidade controlada do banco -> 503 em GET/POST/PUT/DELETE sem vazar segredo
            _docker_cmd("network", "disconnect", net_name, pg_name)
            for method, path, payload in (
                ("GET", "/v1/camisas?q=lote", None),
                ("POST", "/v1/camisas", {
                    "equipe": "Teste Falha",
                    "temporada": "2026",
                    "modelo": "especial",
                    "conservacao": "boa",
                }),
                ("PUT", f"/v1/camisas/{item1['id']}", {
                    "equipe": "Teste Falha",
                    "temporada": "2026",
                    "modelo": "especial",
                    "conservacao": "boa",
                }),
                ("DELETE", f"/v1/camisas/{item1['id']}", None),
            ):
                st_down, body_down, raw_down = _http_json(
                    method, f"{base_url}{path}", payload
                )
                self.assertEqual(st_down, 503)
                self.assertEqual(body_down.get("error"), "DB_UNAVAILABLE")
                self.assertNotIn(SYNTH_SECRET, raw_down)

            # Recuperação
            _docker_cmd("network", "connect", "--alias", pg_name, net_name, pg_name)
            st_rec, body_rec, _ = _http_json(
                "GET", f"{base_url}/v1/camisas?q={q_literal}"
            )
            self.assertEqual(st_rec, 200)
            self.assertEqual([x["id"] for x in body_rec["items"]], [item1["id"]])

            # Persistência após reinício controlado do backend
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

            st_persist, body_persist, _ = _http_json(
                "GET", f"{base_url}/v1/camisas?q={q_literal}"
            )
            self.assertEqual(st_persist, 200)
            self.assertEqual([x["id"] for x in body_persist["items"]], [item1["id"]])
        finally:
            _docker_cmd("rm", "-f", be_name, check=False)
            _docker_cmd("rm", "-f", pg_name, check=False)
            _docker_cmd("network", "rm", net_name, check=False)


if __name__ == "__main__":
    unittest.main()
