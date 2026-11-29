#!/usr/bin/env bash
# TKC-0018 / TKC-AUT-0020-P03
# Fonte de procedimento para execução futura e exclusiva por HUMAN-001.
# Esta edição não autoriza execução, bash -n, Docker, VM ou sondagem.
set -Eeuo pipefail
IFS=$'\n\t'
umask 077

readonly EXPECTED_ID="sha256:1e7eb57d8a847a285130497ea59c6eb5ed21b9cebd79c82449160722f226a72a"
readonly IMAGE_REF="teamkitcollection/backend:lab"
readonly TASK_LABEL="TKC-0018"
readonly TIMEOUT_SECONDS=60

die() { printf 'STOP: %s\n' "$*" >&2; exit 2; }
need() { command -v "$1" >/dev/null 2>&1 || die "comando ausente: $1"; }

[[ "${1:-}" == "--custo-zero-local-confirmado" && $# -eq 1 ]] || \
  die "exige --custo-zero-local-confirmado, confirmado por HUMAN-001"

need docker
need date
need mktemp
need sha256sum
need timeout
need python3

[[ -S /var/run/docker.sock ]] || die "socket Docker local ausente: /var/run/docker.sock"
readonly DOCKER_BIN="$(command -v docker)"
readonly WORK_DIR="$(mktemp -d "${TMPDIR:-/tmp}/tkc-0018.XXXXXX")"
readonly DOCKER_CONFIG_DIR="$WORK_DIR/docker-config"
readonly CONTAINER_NAME="tkc-0018-inventory-${BASHPID}"
mkdir -- "$DOCKER_CONFIG_DIR" "$WORK_DIR/home"

# Elimina DOCKER_HOST/CONTEXT/TLS/configuração herdados e fixa o socket Unix local.
readonly -a DOCKER=(env -i \
  PATH=/usr/bin:/bin \
  HOME="$WORK_DIR/home" \
  DOCKER_CONFIG="$DOCKER_CONFIG_DIR" \
  "$DOCKER_BIN" --host=unix:///var/run/docker.sock)

cleanup() {
  local exit_code=$?
  local cleanup_code=0
  if "${DOCKER[@]}" container inspect "$CONTAINER_NAME" >/dev/null 2>&1; then
    local label
    label="$("${DOCKER[@]}" container inspect --format '{{index .Config.Labels "com.teamkit.task"}}' "$CONTAINER_NAME" 2>/dev/null || true)"
    if [[ "$label" == "$TASK_LABEL" ]]; then
      "${DOCKER[@]}" rm -f "$CONTAINER_NAME" >/dev/null 2>&1 || cleanup_code=1
    else
      cleanup_code=1
    fi
  fi
  if "${DOCKER[@]}" container inspect "$CONTAINER_NAME" >/dev/null 2>&1; then
    cleanup_code=1
  fi
  rm -rf -- "$WORK_DIR" || cleanup_code=1
  if (( cleanup_code != 0 )); then
    printf 'STOP: limpeza do recurso próprio não confirmada\n' >&2
    (( exit_code == 0 )) && exit_code=3
  fi
  exit "$exit_code"
}
trap cleanup EXIT INT TERM

"${DOCKER[@]}" info --format '{{.ServerVersion}}' >/dev/null 2>&1 || die "daemon Docker local indisponível"
if "${DOCKER[@]}" container inspect "$CONTAINER_NAME" >/dev/null 2>&1; then
  die "nome de container já existe; não remover recurso preexistente"
fi

readonly IMAGE_ID="$("${DOCKER[@]}" image inspect --format '{{.Id}}' "$IMAGE_REF" 2>/dev/null || true)"
[[ "$IMAGE_ID" == "$EXPECTED_ID" ]] || die "imagem ausente ou ID divergente; esperado $EXPECTED_ID"
readonly IMAGE_PLATFORM="$("${DOCKER[@]}" image inspect --format '{{.Os}}/{{.Architecture}}' "$IMAGE_ID" 2>/dev/null || true)"
[[ -n "$IMAGE_PLATFORM" ]] || die "plataforma da imagem indisponível"
readonly IMAGE_VOLUMES="$("${DOCKER[@]}" image inspect --format '{{json .Config.Volumes}}' "$IMAGE_ID" 2>/dev/null || true)"
[[ -z "$IMAGE_VOLUMES" || "$IMAGE_VOLUMES" == "null" ]] || die "imagem declara volumes; decisão humana necessária"

readonly INVENTORY_FILE="$WORK_DIR/inventory.json"
readonly DOCKER_ERR="$WORK_DIR/docker.err"

# O container não recebe mounts, portas, rede, volumes ou segredos do host.
# O heredoc entra por -i; o Python emite JSON estruturado em stdout.
if ! timeout --foreground --kill-after=5s "${TIMEOUT_SECONDS}s" \
  "${DOCKER[@]}" run --rm --pull=never --name "$CONTAINER_NAME" \
  --label "com.teamkit.task=$TASK_LABEL" \
  --network=none --read-only --tmpfs /tmp:rw,noexec,nosuid,nodev,size=64m \
  --cap-drop=ALL --security-opt=no-new-privileges \
  --user=10001:10001 --pids-limit=128 --memory=512m --cpus=1 \
  --stop-timeout=5 --no-healthcheck --log-driver=none \
  --entrypoint=env -i "$IMAGE_ID" -i HOME=/tmp PATH=/usr/local/bin:/usr/bin:/bin \
  PYTHONNOUSERSITE=1 PYTHONDONTWRITEBYTECODE=1 python - <<'PY' >"$INVENTORY_FILE" 2>"$DOCKER_ERR"
import importlib.metadata as metadata
import json
import platform
import re
import subprocess
import sys
import sysconfig


def safe_text(value, limit=512):
    if value is None:
        return None
    value = str(value).replace("\x00", "")[:limit]
    value = re.sub(r"(?i)(https?://|file:)[^\s,;]+", "[URL_REDACTED]", value)
    value = re.sub(r"(?i)(token|secret|password|api[_-]?key|authorization|direct_url)[=:][^\s,;]+", r"\1=[REDACTED]", value)
    return value


def requirement(value):
    return safe_text(value, 1024)


result = {
    "collector": "TKC-0018",
    "status": "PARCIAL",
    "gate_be001": "BLOQUEADA",
    "python": {
        "version": platform.python_version(),
        "implementation": platform.python_implementation(),
        "soabi": safe_text(sysconfig.get_config_var("SOABI")),
    },
    "platform": {
        "system": platform.system(),
        "release": safe_text(platform.release()),
        "machine": platform.machine(),
        "libc": platform.libc_ver(),
    },
    "os_release": {},
    "wheel_tags": [],
    "pip": {"version": None, "check": {"status": "unavailable", "rc": None, "conflicts": 0}},
    "distributions": [],
    "gaps": [],
}

try:
    with open("/etc/os-release", encoding="utf-8") as source:
        for line in source:
            key, separator, value = line.rstrip("\n").partition("=")
            if separator and key in {"ID", "VERSION_ID", "NAME", "PRETTY_NAME"}:
                result["os_release"][key] = safe_text(value.strip('"'), 160)
except OSError:
    result["gaps"].append("os-release-unavailable")

try:
    from packaging import tags
    result["wheel_tags"] = [str(tag) for tag in list(tags.sys_tags())[:128]]
except Exception:
    result["gaps"].append("wheel-tags-unavailable")

if result["platform"]["system"] != "Linux" or result["platform"]["machine"] not in {"x86_64", "amd64"}:
    result["gaps"].append("target-linux-amd64-mismatch")
if not result["python"]["version"].startswith("3.12."):
    result["gaps"].append("target-python-3.12-mismatch")
if not result["python"]["soabi"] or not result["platform"]["libc"]:
    result["gaps"].append("abi-or-libc-unavailable")
if not result["wheel_tags"]:
    result["gaps"].append("wheel-tags-empty")

try:
    import pip
    result["pip"]["version"] = safe_text(getattr(pip, "__version__", "unknown"), 64)
    check = subprocess.run([sys.executable, "-m", "pip", "check"], capture_output=True, text=True, timeout=20)
    result["pip"]["check"]["rc"] = check.returncode
    result["pip"]["check"]["status"] = "passed" if check.returncode == 0 else "failed"
    result["pip"]["check"]["conflicts"] = len([line for line in check.stdout.splitlines() if line.strip()])
    if check.returncode != 0:
        result["gaps"].append("pip-check-nonzero")
except subprocess.TimeoutExpired:
    result["pip"]["check"]["status"] = "timeout"
    result["gaps"].append("pip-check-timeout")
except Exception:
    result["gaps"].append("pip-unavailable-or-check-error")

try:
    for dist in sorted(metadata.distributions(), key=lambda item: (item.metadata.get("Name") or "").lower()):
        requirements = [requirement(item) for item in (dist.metadata.get_all("Requires-Dist") or [])]
        if any("[URL_REDACTED]" in item or "[REDACTED]" in item for item in requirements):
            result["gaps"].append("requirement-redacted")
        result["distributions"].append({
            "name": safe_text(dist.metadata.get("Name"), 160),
            "version": safe_text(dist.version, 160),
            "installer": safe_text(dist.metadata.get("Installer"), 80),
            "requires_python": safe_text(dist.metadata.get("Requires-Python"), 256),
            "requires_dist": requirements,
            "provides_extra": [safe_text(item, 160) for item in (dist.metadata.get_all("Provides-Extra") or [])],
        })
except Exception:
    result["gaps"].append("distribution-metadata-error")

names = [item["name"].lower() for item in result["distributions"] if item["name"]]
if len(names) != len(set(names)):
    result["gaps"].append("duplicate-distribution-names")
if any(not item["name"] or not item["version"] for item in result["distributions"]):
    result["gaps"].append("essential-distribution-field-missing")

if not result["gaps"]:
    result["status"] = "COMPLETA"
    result["gate_be001"] = "APTA_PARA_REVISAO"
print(json.dumps(result, ensure_ascii=True, sort_keys=True, separators=(",", ":")))
PY
then
  die "coleta falhou; saída não publicada"
fi

python3 - "$INVENTORY_FILE" <<'PY'
import json
import sys

with open(sys.argv[1], encoding="utf-8") as source:
    value = json.load(source)
if not isinstance(value, dict) or value.get("collector") != "TKC-0018":
    raise SystemExit("inventário inválido")
if value.get("status") not in {"COMPLETA", "PARCIAL"}:
    raise SystemExit("status de inventário inválido")
if value.get("status") == "COMPLETA" and value.get("gate_be001") != "APTA_PARA_REVISAO":
    raise SystemExit("gate BE-001 incoerente")
if value.get("status") == "PARCIAL" and value.get("gate_be001") != "BLOQUEADA":
    raise SystemExit("gate BE-001 incoerente")
PY

INVENTORY_STATUS="$(python3 - "$INVENTORY_FILE" <<'PY'
import json
import sys
with open(sys.argv[1], encoding="utf-8") as source:
    print(json.load(source)["status"])
PY
)" || die "status do inventário indisponível"

HASH_LINE="$(sha256sum "$INVENTORY_FILE")" || die "hash SHA-256 indisponível"
INVENTORY_SHA256="${HASH_LINE%% *}"
[[ "$INVENTORY_SHA256" =~ ^[0-9a-fA-F]{64}$ ]] || die "hash SHA-256 vazio ou inválido"
printf '%s  %s\n' "$INVENTORY_SHA256" "$INVENTORY_FILE" | sha256sum --check --status - || die "hash SHA-256 não verificado"

printf 'collector=TKC-0018\n'
printf 'image_ref=%s\n' "$IMAGE_REF"
printf 'image_id=%s\n' "$IMAGE_ID"
printf 'image_platform=%s\n' "$IMAGE_PLATFORM"
printf 'cost_zero_confirmation=accepted_by_explicit_flag\n'
printf 'collected_at_utc=%s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)"
printf 'inventory_sha256_algorithm=SHA-256\n'
printf 'inventory_sha256=%s\n' "$INVENTORY_SHA256"
cat -- "$INVENTORY_FILE"
printf '\nstatus=%s\n' "$INVENTORY_STATUS"
printf 'gate_be001=%s\n' "$( [[ "$INVENTORY_STATUS" == "COMPLETA" ]] && printf 'APTA_PARA_REVISAO' || printf 'BLOQUEADA' )"
