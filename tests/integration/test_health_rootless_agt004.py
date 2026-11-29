"""Teste de integração reproduzível no laboratório Docker rootless do AGT-004.

Exercita GET /health (FastAPI + Psycopg 3 + PostgreSQL 16) usando exclusivamente
recursos efêmeros e dados sintéticos no daemon rootless do usuário agt-004
(unix:///run/user/1002/docker.sock), sem alterar o laboratório do AGT-003 ou a VM.

Execução explícita:
    TKC_RUN_ROOTLESS_AGT004=1 python3 -m unittest -v tests/integration/test_health_rootless_agt004.py
"""
import json
import os
import subprocess
import time
import unittest
import urllib.error
import urllib.request
import uuid

AGT004_UID = os.getenv("TKC_AGT004_UID", "1002")
AGT004_SOCKET = f"unix:///run/user/{AGT004_UID}/docker.sock"
BACKEND_IMAGE = os.getenv("TKC_AGT004_BACKEND_IMAGE", "tkc/agt004-backend:rootless-lab")
POSTGRES_IMAGE = os.getenv("TKC_AGT004_POSTGRES_IMAGE", "postgres:16-alpine")
HOST_PORT = os.getenv("TKC_AGT004_TEST_PORT", "18004")

SYNTH_DB = "tkc_rt001_synth"
SYNTH_USER = "tkc_rt001_user"
SYNTH_SECRET = "tkc-rt001-synth-secret-never-echo"


def _docker_cmd(*args: str, check: bool = True) -> subprocess.CompletedProcess[str]:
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

    return subprocess.run(cmd, check=check, capture_output=True, text=True, timeout=60)


def _http_get_json(url: str, timeout: float = 8.0) -> tuple[int, dict, str]:
    """Executa GET HTTP retornando (status_code, json_body, raw_text)."""
    req = urllib.request.Request(url, method="GET")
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
class TestHealthRootlessAGT004(unittest.TestCase):
    """Ciclo real 200 -> 503 -> 200 sem restart no daemon rootless do AGT-004."""

    def test_health_postgres_failure_and_recovery_without_restart(self) -> None:
        run_id = uuid.uuid4().hex[:8]
        net_name = f"tkc-rt001-net-{run_id}"
        pg_name = f"tkc-rt001-pg-{run_id}"
        be_name = f"tkc-rt001-be-{run_id}"
        health_url = f"http://127.0.0.1:{HOST_PORT}/health"

        try:
            # Garante daemon rootless ativo
            info = _docker_cmd("info", "--format", "{{.SecurityOptions}}")
            self.assertIn("name=rootless", info.stdout)

            # Rede isolada efêmera
            _docker_cmd("network", "create", net_name)

            # PostgreSQL efêmero com dados sintéticos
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

            # Aguarda PostgreSQL pronto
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

            # Backend FastAPI efêmero conectado à rede isolada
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

            # Aguarda /health responder 200
            status, body, raw = 0, {}, ""
            for _ in range(30):
                try:
                    status, body, raw = _http_get_json(health_url)
                    if status == 200:
                        break
                except Exception:
                    time.sleep(0.5)
            self.assertEqual(status, 200, f"Esperado 200 inicial, obtido {status}: {raw}")
            self.assertEqual(body, {"status": "ok", "database": "up"})

            started_before = _docker_cmd(
                "inspect", "--format", "{{.State.StartedAt}}", be_name
            ).stdout.strip()

            # Provoca indisponibilidade controlada do banco
            _docker_cmd("network", "disconnect", net_name, pg_name)
            status_down, body_down, raw_down = _http_get_json(health_url)
            self.assertEqual(status_down, 503)
            self.assertEqual(
                body_down,
                {"status": "unhealthy", "database": "down", "error": "DB_UNAVAILABLE"},
            )
            self.assertNotIn(SYNTH_SECRET, raw_down)

            # Restaura conexão e confirma recuperação sem restart
            _docker_cmd("network", "connect", "--alias", pg_name, net_name, pg_name)
            status_up, body_up, _ = _http_get_json(health_url)
            self.assertEqual(status_up, 200)
            self.assertEqual(body_up, {"status": "ok", "database": "up"})

            started_after = _docker_cmd(
                "inspect", "--format", "{{.State.StartedAt}}", be_name
            ).stdout.strip()
            restart_count = _docker_cmd(
                "inspect", "--format", "{{.RestartCount}}", be_name
            ).stdout.strip()
            self.assertEqual(started_before, started_after)
            self.assertEqual(restart_count, "0")
        finally:
            _docker_cmd("rm", "-f", be_name, check=False)
            _docker_cmd("rm", "-f", pg_name, check=False)
            _docker_cmd("network", "rm", net_name, check=False)


if __name__ == "__main__":
    unittest.main()
