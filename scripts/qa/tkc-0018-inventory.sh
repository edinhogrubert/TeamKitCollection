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
mkdir -- "$DOCKER_CONFIG_DIR"

# Elimina DOCKER_HOST/CONTEXT/TLS/configuração herdados e fixa o socket Unix local.
readonly -a DOCKER=(env -i \
  PATH=/usr/bin:/bin \
  HOME="$WORK_DIR/home" \
  DOCKER_CONFIG="$DOCKER_CONFIG_DIR" \
  "$DOCKER_BIN" --host=unix:///var/run/docker.sock)

cleanup() {
  if "${DOCKER[@]}" container inspect "$CONTAINER_NAME" >/dev/null 2>&1; then
    local label
    label="$("${DOCKER[@]}" container inspect --format '{{index .Config.Labels "com.teamkit.task"}}' "$CONTAINER_NAME" 2>/dev/null || true)"
    if [[ "$label" == "$TASK_LABEL" ]]; then
      "${DOCKER[@]}" rm -f "$CONTAINER_NAME" >/dev/null 2>&1 || true
    fi
  fi
  rm -rf -- "$WORK_DIR"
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
  --env HOME=/tmp --env PYTHONNOUSERSITE=1 --env PYTHONDONTWRITEBYTECODE=1 \
  --entrypoint=python -i "$IMAGE_ID" - <<'PY' >"$INVENTORY_FILE" 2>"$DOCKER_ERR"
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
    "status": "PARTIAL",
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

try:
    import pip
    result["pip"]["version"] = safe_text(getattr(pip, "__version__", "unknown"), 64)
    check = subprocess.run([sys.executable, "-m", "pip", "check"], capture_output=True, text=True, timeout=20)
    result["pip"]["check"]["rc"] = check.returncode
    result["pip"]["check"]["status"] = "passed" if check.returncode == 0 else "failed"
    result["pip"]["check"]["conflicts"] = len([line for line in check.stdout.splitlines() if line.strip()])
except subprocess.TimeoutExpired:
    result["pip"]["check"]["status"] = "timeout"
    result["gaps"].append("pip-check-timeout")
except Exception:
    result["gaps"].append("pip-unavailable-or-check-error")

try:
    for dist in sorted(metadata.distributions(), key=lambda item: (item.metadata.get("Name") or "").lower()):
        result["distributions"].append({
            "name": safe_text(dist.metadata.get("Name"), 160),
            "version": safe_text(dist.version, 160),
            "installer": safe_text(dist.metadata.get("Installer"), 80),
            "requires_python": safe_text(dist.metadata.get("Requires-Python"), 256),
            "requires_dist": [requirement(item) for item in (dist.metadata.get_all("Requires-Dist") or [])],
            "provides_extra": [safe_text(item, 160) for item in (dist.metadata.get_all("Provides-Extra") or [])],
        })
except Exception:
    result["gaps"].append("distribution-metadata-error")

if not result["gaps"]:
    result["status"] = "COLLECTED"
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
if value.get("status") not in {"COLLECTED", "PARTIAL"}:
    raise SystemExit("status de inventário inválido")
PY

printf 'collector=TKC-0018\n'
printf 'image_ref=%s\n' "$IMAGE_REF"
printf 'image_id=%s\n' "$IMAGE_ID"
printf 'image_platform=%s\n' "$IMAGE_PLATFORM"
printf 'cost_zero_confirmation=accepted_by_explicit_flag\n'
printf 'collected_at_utc=%s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)"
printf 'inventory_sha256=%s\n' "$(sha256sum "$INVENTORY_FILE" | awk '{print $1}')"
cat -- "$INVENTORY_FILE"
printf '\nstatus=SANITIZED_JSON_EMITTED\n'
