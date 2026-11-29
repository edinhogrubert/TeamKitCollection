#!/usr/bin/env bash
# TKC-0018 / TKC-AUT-0020-P05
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
readonly ATTEMPT_ID="$(date -u +%Y%m%dT%H%M%SZ)-${BASHPID}"
readonly CONTAINER_NAME="tkc-0018-inventory-${ATTEMPT_ID}"
mkdir -- "$DOCKER_CONFIG_DIR" "$WORK_DIR/home"
# Até existir um recurso Docker, o único cleanup necessário é o diretório
# temporário privado deste job; não há trap que possa selecionar containers.
trap 'rm -rf -- "$WORK_DIR"' EXIT

# Elimina DOCKER_HOST/CONTEXT/TLS/configuração herdados e fixa o socket Unix local.
readonly -a DOCKER=(env -i \
  PATH=/usr/bin:/bin \
  HOME="$WORK_DIR/home" \
  DOCKER_CONFIG="$DOCKER_CONFIG_DIR" \
  "$DOCKER_BIN" --host=unix:///var/run/docker.sock)

readonly INVENTORY_FILE="$WORK_DIR/inventory.json"
readonly DOCKER_ERR="$WORK_DIR/docker.err"
OWNED_CONTAINER=0
CONTAINER_ID=""

docker_bounded() {
  timeout --foreground --kill-after=5s "${TIMEOUT_SECONDS}s" "${DOCKER[@]}" "$@"
}

# Este cleanup só é instalado depois de a identidade e o ID do container próprio
# serem confirmados. Recurso cuja posse não foi confirmada nunca é removido.
cleanup() {
  local exit_code=$?
  local cleanup_code=0
  local running=""
  local remaining=""

  if [[ "$OWNED_CONTAINER" == 1 && -n "$CONTAINER_ID" ]]; then
    if running="$(docker_bounded container inspect --format '{{.State.Running}}' "$CONTAINER_ID" 2>/dev/null)"; then
      if [[ "$running" == "true" ]]; then
        docker_bounded container stop --time 5 "$CONTAINER_ID" >/dev/null 2>&1 || cleanup_code=1
      fi
      docker_bounded container rm "$CONTAINER_ID" >/dev/null 2>&1 || cleanup_code=1
    else
      # A falha de inspect pode ser daemon/timeout; não a trate como ausência.
      cleanup_code=1
    fi
    if remaining="$(docker_bounded container ls -aq --no-trunc --filter "id=$CONTAINER_ID" 2>/dev/null)"; then
      [[ -z "$remaining" ]] || cleanup_code=1
    else
      cleanup_code=1
    fi
  fi

  rm -rf -- "$WORK_DIR" || cleanup_code=1
  if (( cleanup_code != 0 )); then
    printf 'STOP: limpeza do recurso próprio não confirmada\n' >&2
    (( exit_code == 0 )) && exit_code=3
  fi
  exit "$exit_code"
}

# Confirma ausência antes de criar qualquer recurso. Uma consulta que falha é
# erro de daemon/timeout, nunca evidência de ausência.
docker_bounded info --format '{{.ServerVersion}}' >/dev/null 2>"$DOCKER_ERR" || \
  die "daemon Docker local indisponível ou consulta excedeu o limite"

existing_ids=""
if ! existing_ids="$(docker_bounded container ls -aq --no-trunc \
  --filter "name=^/${CONTAINER_NAME}$" --format '{{.ID}}' 2>"$DOCKER_ERR")"; then
  die "não foi possível confirmar ausência do nome de container"
fi
[[ -z "$existing_ids" ]] || die "nome de container já existe; não remover recurso preexistente"

readonly IMAGE_ID="$(docker_bounded image inspect --format '{{.Id}}' "$IMAGE_REF" 2>"$DOCKER_ERR")" || \
  die "imagem ausente ou consulta da imagem falhou"
[[ "$IMAGE_ID" == "$EXPECTED_ID" ]] || die "imagem ausente ou ID divergente; esperado $EXPECTED_ID"
readonly IMAGE_PLATFORM="$(docker_bounded image inspect --format '{{.Os}}/{{.Architecture}}' "$IMAGE_ID" 2>"$DOCKER_ERR")" || \
  die "plataforma da imagem indisponível"
[[ "$IMAGE_PLATFORM" =~ ^[A-Za-z0-9._/-]+$ && -n "$IMAGE_PLATFORM" ]] || die "plataforma da imagem inválida"
readonly IMAGE_VOLUMES="$(docker_bounded image inspect --format '{{json .Config.Volumes}}' "$IMAGE_ID" 2>"$DOCKER_ERR")" || \
  die "volumes da imagem indisponíveis"
[[ -z "$IMAGE_VOLUMES" || "$IMAGE_VOLUMES" == "null" ]] || die "imagem declara volumes; decisão humana necessária"
readonly COLLECTED_AT_UTC="$(date -u +%Y-%m-%dT%H:%M:%SZ)"

# Cria primeiro e guarda o ID retornado pelo daemon. O label contém a tentativa
# exclusiva, mas a decisão de posse exige também nome, ID e labels confirmados.
if ! CONTAINER_ID="$(docker_bounded container create --name "$CONTAINER_NAME" \
  --label "com.teamkit.task=$TASK_LABEL" \
  --label "com.teamkit.attempt=$ATTEMPT_ID" \
  --network=none --read-only --tmpfs /tmp:rw,noexec,nosuid,nodev,size=64m \
  --cap-drop=ALL --security-opt=no-new-privileges \
  --user=10001:10001 --pids-limit=128 --memory=512m --cpus=1 \
  --stop-timeout=5 --no-healthcheck --log-driver=none \
  --entrypoint=env "$IMAGE_ID" -i HOME=/tmp PATH=/usr/local/bin:/usr/bin:/bin \
  PYTHONNOUSERSITE=1 PYTHONDONTWRITEBYTECODE=1 python - 2>"$DOCKER_ERR")"; then
  die "criação do container falhou ou excedeu o limite"
fi
[[ "$CONTAINER_ID" =~ ^[0-9a-fA-F]{12,64}$ ]] || die "ID de container inválido; recurso não será removido sem posse confirmada"

ownership=""
if ! ownership="$(docker_bounded container inspect --format '{{.Name}}|{{.Id}}|{{index .Config.Labels "com.teamkit.task"}}|{{index .Config.Labels "com.teamkit.attempt"}}' "$CONTAINER_ID" 2>"$DOCKER_ERR")"; then
  die "não foi possível confirmar identidade do container criado"
fi
expected_ownership="/$CONTAINER_NAME|$CONTAINER_ID|$TASK_LABEL|$ATTEMPT_ID"
[[ "$ownership" == "$expected_ownership" ]] || die "identidade do recurso não corresponde à tentativa; não remover"
OWNED_CONTAINER=1
trap - EXIT
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

# O container não recebe mounts, portas, rede, volumes ou segredos do host.
# O código entra por stdin no start -ai; stdout é o único artefato publicado.
if ! docker_bounded container start -ai "$CONTAINER_ID" >"$INVENTORY_FILE" 2>"$DOCKER_ERR" <<'PY'
import importlib.metadata as metadata
import json
import platform
import re
import subprocess
import sys
import sysconfig


SAFE_VALUE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9 ._+()/,:;@=-]*$")
SAFE_MARKER = re.compile(r'''^[A-Za-z0-9 ._+()/,:;@=<>!*\-"']+$''')
SAFE_VERSION = re.compile(r"^[A-Za-z0-9][A-Za-z0-9.!+_-]*$")
SAFE_TAG = re.compile(r"^[A-Za-z0-9_.-]+$")
NORMALIZED_NAME = re.compile(r"^[a-z0-9]+(?:-[a-z0-9]+)*$")


result = {
    "schema": "tkc-0018-inventory/v2",
    "collector": "TKC-0018",
    "status": "PARCIAL",
    "gate_be001": "BLOQUEADA",
    "python": {"version": platform.python_version(), "implementation": platform.python_implementation(), "soabi": None},
    "platform": {"system": platform.system(), "release": None, "machine": platform.machine(), "libc": {"name": None, "version": None}},
    "os_release": {},
    "wheel_tags": [],
    "pip": {"version": None, "check": {"status": "unavailable", "rc": None, "conflicts": None}},
    "distributions": [],
    "gaps": [],
    "required_direct_dependencies": ["fastapi", "httpx", "psycopg[binary]", "pytest", "uvicorn"],
}


def gap(value):
    if value not in result["gaps"]:
        result["gaps"].append(value)


def field(value, label, pattern=SAFE_VALUE, limit=512):
    if value is None:
        return None
    text = str(value).replace("\x00", "")
    if len(text) > limit or not pattern.fullmatch(text):
        gap(f"unsafe-or-truncated:{label}")
        return "[REDACTED]"
    if re.search(r"(?i)(https?://|file:|token|secret|password|api[_-]?key|authorization|direct_url)", text):
        gap(f"sensitive-value:{label}")
        return "[REDACTED]"
    return text


def normalize_name(value, label):
    if value is None:
        gap(f"missing-name:{label}")
        return None
    normalized = re.sub(r"[-_.]+", "-", str(value).lower())
    if not NORMALIZED_NAME.fullmatch(normalized):
        gap(f"invalid-name:{label}")
        return None
    return normalized


def requirement(value):
    try:
        from packaging.requirements import Requirement
        parsed = Requirement(value)
    except Exception:
        gap("pep508-parser-unavailable-or-invalid")
        return {"name": None, "specifier": None, "extras": [], "marker": None, "direct_reference": False}
    name = normalize_name(parsed.name, "requirement")
    direct_reference = parsed.url is not None
    if direct_reference:
        gap("requirement-direct-reference-redacted")
    specifier = field(str(parsed.specifier), "requirement-specifier", SAFE_VALUE, 256)
    marker = field(str(parsed.marker), "requirement-marker", SAFE_MARKER, 512) if parsed.marker else None
    extras = []
    for extra in sorted(parsed.extras):
        normalized_extra = normalize_name(extra, "requirement-extra")
        if normalized_extra:
            extras.append(normalized_extra)
    return {"name": name, "specifier": specifier, "extras": extras, "marker": marker, "direct_reference": direct_reference}


result["python"]["soabi"] = field(sysconfig.get_config_var("SOABI"), "soabi", SAFE_TAG, 128)
result["platform"]["release"] = field(platform.release(), "platform-release", SAFE_VALUE, 256)
libc_name, libc_version = platform.libc_ver()
result["platform"]["libc"] = {"name": field(libc_name, "libc-name", SAFE_TAG, 64), "version": field(libc_version, "libc-version", SAFE_VERSION, 128)}

try:
    with open("/etc/os-release", encoding="utf-8") as source:
        for line in source:
            key, separator, value = line.rstrip("\n").partition("=")
            if separator and key in {"ID", "VERSION_ID", "NAME", "PRETTY_NAME"}:
                result["os_release"][key] = field(value.strip('"'), f"os-release-{key}", SAFE_VALUE, 256)
except OSError:
    gap("os-release-unavailable")

try:
    from packaging import tags
    for tag in tags.sys_tags():
        rendered = str(tag)
        if SAFE_TAG.fullmatch(rendered):
            result["wheel_tags"].append(rendered)
        else:
            gap("invalid-wheel-tag")
except Exception:
    gap("wheel-tags-unavailable")

if result["platform"]["system"] != "Linux" or result["platform"]["machine"] not in {"x86_64", "amd64"}:
    gap("target-linux-amd64-mismatch")
if not result["python"]["version"].startswith("3.12."):
    gap("target-python-3.12-mismatch")
if not result["python"]["soabi"] or not result["platform"]["libc"]["name"] or not result["platform"]["libc"]["version"]:
    gap("abi-or-libc-unavailable")
if not result["wheel_tags"]:
    gap("wheel-tags-empty")
if not result["os_release"].get("ID") or not result["os_release"].get("VERSION_ID"):
    gap("os-release-identity-incomplete")

try:
    import pip
    result["pip"]["version"] = field(getattr(pip, "__version__", None), "pip-version", SAFE_VERSION, 64)
    check = subprocess.run([sys.executable, "-m", "pip", "check"], capture_output=True, text=True, timeout=20)
    result["pip"]["check"]["rc"] = check.returncode
    result["pip"]["check"]["status"] = "passed" if check.returncode == 0 else "failed"
    if check.returncode != 0:
        gap("pip-check-nonzero")
except subprocess.TimeoutExpired:
    result["pip"]["check"]["status"] = "timeout"
    gap("pip-check-timeout")
except Exception:
    gap("pip-unavailable-or-check-error")

try:
    for dist in sorted(metadata.distributions(), key=lambda item: (item.metadata.get("Name") or "").lower()):
        name = normalize_name(dist.metadata.get("Name"), "distribution")
        version = field(dist.version, "distribution-version", SAFE_VERSION, 160)
        try:
            from packaging.version import Version
            Version(dist.version)
        except Exception:
            gap("invalid-distribution-version")
        installer = dist.read_text("INSTALLER") if hasattr(dist, "read_text") else None
        installer = field(installer.strip() if installer else None, "installer", SAFE_TAG, 80)
        if not installer:
            gap("installer-metadata-missing")
        requirements = [requirement(item) for item in (dist.metadata.get_all("Requires-Dist") or [])]
        extras = []
        for item in (dist.metadata.get_all("Provides-Extra") or []):
            normalized_extra = normalize_name(item, "provides-extra")
            if normalized_extra:
                extras.append(normalized_extra)
        result["distributions"].append({
            "name": name,
            "version": version,
            "installer": installer,
            "requires_python": field(dist.metadata.get("Requires-Python"), "requires-python", SAFE_VALUE, 256),
            "requires_dist": requirements,
            "provides_extra": extras,
        })
except Exception:
    gap("distribution-metadata-error")

names = [item["name"] for item in result["distributions"] if item["name"]]
if not names:
    gap("inventory-empty")
if len(names) != len(set(names)):
    gap("duplicate-distribution-names")
if any(not item["name"] or not item["version"] for item in result["distributions"]):
    gap("essential-distribution-field-missing")

required = {"fastapi", "uvicorn", "psycopg", "httpx", "pytest"}
installed = set(names)
for dependency in sorted(required - installed):
    gap(f"direct-dependency-missing:{dependency}")
psycopg = next((item for item in result["distributions"] if item["name"] == "psycopg"), None)
if psycopg is not None and "binary" not in set(psycopg["provides_extra"]):
    gap("direct-dependency-extra-missing:psycopg[binary]")

if not result["gaps"]:
    result["status"] = "COMPLETA"
    result["gate_be001"] = "APTA_PARA_REVISAO"
print(json.dumps(result, ensure_ascii=True, sort_keys=True, separators=(",", ":")))
PY
then
  die "coleta falhou; saída não publicada"
fi

# Validação e vinculação no host: o artefato incorpora imagem, plataforma,
# origem e data antes do hash. O rewrite usa somente um temporário do próprio job.
python3 - "$INVENTORY_FILE" "$IMAGE_ID" "$IMAGE_REF" "$IMAGE_PLATFORM" "$COLLECTED_AT_UTC" <<'PY'
import json
import os
import re
import sys

path, image_id, image_ref, image_platform, collected_at = sys.argv[1:]
with open(path, encoding="utf-8") as source:
    value = json.load(source)

if not isinstance(value, dict) or value.get("schema") != "tkc-0018-inventory/v2" or value.get("collector") != "TKC-0018":
    raise SystemExit("inventário inválido")
status = value.get("status")
gate = value.get("gate_be001")
if status not in {"COMPLETA", "PARCIAL"} or gate not in {"APTA_PARA_REVISAO", "BLOQUEADA"}:
    raise SystemExit("status de inventário inválido")
if (status == "COMPLETA") != (gate == "APTA_PARA_REVISAO"):
    raise SystemExit("gate BE-001 incoerente")
if not isinstance(value.get("gaps"), list) or not all(isinstance(item, str) for item in value["gaps"]):
    raise SystemExit("gaps inválidos")
if status == "COMPLETA" and value["gaps"]:
    raise SystemExit("inventário completo com lacunas")
if not isinstance(value.get("distributions"), list):
    raise SystemExit("distribuições inválidas")
if status == "COMPLETA" and not value["distributions"]:
    raise SystemExit("inventário completo vazio")
names = []
for item in value["distributions"]:
    if not isinstance(item, dict) or not re.fullmatch(r"[a-z0-9]+(?:-[a-z0-9]+)*", item.get("name", "")):
        raise SystemExit("nome de distribuição inválido")
    if not isinstance(item.get("version"), str) or not item["version"]:
        raise SystemExit("versão de distribuição ausente")
    names.append(item["name"])
if len(names) != len(set(names)):
    raise SystemExit("distribuições duplicadas")
pip_check = value.get("pip", {}).get("check", {})
if not isinstance(pip_check, dict) or not isinstance(pip_check.get("rc"), (int, type(None))):
    raise SystemExit("resultado pip check inválido")
if status == "COMPLETA" and pip_check.get("rc") != 0:
    raise SystemExit("pip check incoerente")
if not isinstance(value.get("wheel_tags"), list) or not all(isinstance(item, str) and re.fullmatch(r"[A-Za-z0-9_.-]+", item) for item in value["wheel_tags"]):
    raise SystemExit("tags de wheel inválidas")
if status == "COMPLETA" and not value["wheel_tags"]:
    raise SystemExit("tags de wheel ausentes")
libc = value.get("platform", {}).get("libc", {})
if status == "COMPLETA" and (not libc.get("name") or not libc.get("version")):
    raise SystemExit("libc incompleta")
if not re.fullmatch(r"sha256:[0-9a-f]{64}", image_id):
    raise SystemExit("ID de imagem inválido")
if not re.fullmatch(r"[A-Za-z0-9._/-]+", image_ref) or not re.fullmatch(r"[A-Za-z0-9._/-]+", image_platform):
    raise SystemExit("origem ou plataforma inválida")
if not re.fullmatch(r"[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}Z", collected_at):
    raise SystemExit("data inválida")
value["source"] = {"image_ref": image_ref, "image_id": image_id, "image_platform": image_platform, "collected_at_utc": collected_at}
temporary = path + ".rewrite"
with open(temporary, "w", encoding="utf-8") as target:
    json.dump(value, target, ensure_ascii=True, sort_keys=True, separators=(",", ":"))
    target.write("\n")
os.replace(temporary, path)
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
printf 'collected_at_utc=%s\n' "$COLLECTED_AT_UTC"
printf 'inventory_sha256_algorithm=SHA-256\n'
printf 'inventory_sha256=%s\n' "$INVENTORY_SHA256"
cat -- "$INVENTORY_FILE"
printf '\nstatus=%s\n' "$INVENTORY_STATUS"
printf 'gate_be001=%s\n' "$( [[ "$INVENTORY_STATUS" == "COMPLETA" ]] && printf 'APTA_PARA_REVISAO' || printf 'BLOQUEADA' )"
