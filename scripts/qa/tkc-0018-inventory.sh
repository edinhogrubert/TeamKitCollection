#!/usr/bin/env bash
# TKC-0018 / TKC-AUT-0020
# Coleta somente leitura para execução posterior por HUMAN-001.
# Este arquivo é uma fonte de procedimento; sua criação não autoriza execução.
set -Eeuo pipefail
IFS=$'\n\t'

readonly EXPECTED_ID="sha256:1e7eb57d8a847a285130497ea59c6eb5ed21b9cebd79c82449160722f226a72a"
readonly IMAGE_REF="teamkitcollection/backend:lab"
readonly OUT_DIR="${TKC_INVENTORY_OUT_DIR:-}"

die() { printf 'STOP: %s\n' "$*" >&2; exit 2; }
need() { command -v "$1" >/dev/null 2>&1 || die "comando ausente: $1"; }
safe_line() { printf '%s\n' "$1" | sed -E 's/(TOKEN|SECRET|PASSWORD|KEY|AUTH|SSH|DATABASE_URL|DIRECT_URL)=([^[:space:]]+)/\1=[REDACTED]/Ig'; }

need docker
need date
need mktemp
need sha256sum
need sed

[[ -n "$OUT_DIR" ]] || die "defina TKC_INVENTORY_OUT_DIR para um diretório temporário próprio"
[[ "$OUT_DIR" != "/" && "$OUT_DIR" != *".."* ]] || die "destino temporário inválido"
mkdir -p -- "$OUT_DIR"
chmod 700 -- "$OUT_DIR"
readonly WORK_DIR="$(mktemp -d --tmpdir="$OUT_DIR" tkc-0018.XXXXXX)"
cleanup() { rm -rf -- "$WORK_DIR"; }
trap cleanup EXIT INT TERM

readonly IMAGE_ID="$(docker image inspect --format '{{.Id}}' "$IMAGE_REF" 2>/dev/null || true)"
[[ "$IMAGE_ID" == "$EXPECTED_ID" ]] || die "imagem ausente ou ID divergente; esperado $EXPECTED_ID"

printf 'collector=TKC-0018\n'
printf 'image_ref=%s\n' "$IMAGE_REF"
printf 'image_id=%s\n' "$IMAGE_ID"
printf 'collected_at_utc=%s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)"
printf 'network_policy=none\n'
printf 'pull_policy=never\n'

# Somente metadados selecionados; nunca imprimir docker inspect bruto ou env.
docker image inspect --format \
  'architecture={{.Architecture}} os={{.Os}} variant={{.Variant}} created={{.Created}} size={{.Size}}' \
  "$IMAGE_ID" | safe_line

# O processo é descartável, sem rede, mounts ou privilégios. A saída é filtrada
# dentro do contêiner antes de cruzar a fronteira do coletor.
docker run --rm --pull=never --network=none --read-only \
  --cap-drop=ALL --security-opt=no-new-privileges \
  --user=10001:10001 --pids-limit=128 --memory=512m --cpus=1 \
  "$IMAGE_ID" python - "$WORK_DIR/inventory.json" <<'PY' | sed -E 's#(https?://)[^" ]+#\1[REDACTED]#g; s#(TOKEN|SECRET|PASSWORD|KEY|AUTH|SSH|DATABASE_URL|DIRECT_URL)[^:]*:[^,}]*#\1:[REDACTED]#Ig'
import json
import os
import platform
import sys

out = {
    "python": platform.python_version(),
    "python_implementation": platform.python_implementation(),
    "machine": platform.machine(),
    "system": platform.system(),
    "release": platform.release(),
    "pip": None,
    "packages": [],
    "pip_check": "not-run",
    "gaps": [],
}

try:
    import importlib.metadata as md
    for dist in sorted(md.distributions(), key=lambda d: (d.metadata.get("Name") or "").lower()):
        name = dist.metadata.get("Name") or "UNKNOWN"
        record = {
            "name": name,
            "version": dist.version,
            "requires_python": dist.metadata.get("Requires-Python"),
            "requires_dist": dist.metadata.get_all("Requires-Dist") or [],
            "provides_extra": dist.metadata.get_all("Provides-Extra") or [],
            "tags": [],
        }
        record["requires_dist"] = [x.replace("http://", "[url]:").replace("https://", "[url]:") for x in record["requires_dist"]]
        out["packages"].append(record)
except Exception as exc:
    out["gaps"].append("metadata collection failed: " + type(exc).__name__)

try:
    import pip
    out["pip"] = getattr(pip, "__version__", "unknown")
except Exception:
    out["gaps"].append("pip unavailable")

with open(sys.argv[1], "w", encoding="utf-8") as fh:
    json.dump(out, fh, sort_keys=True, indent=2)
print(json.dumps(out, sort_keys=True, indent=2))
PY

if docker run --rm --pull=never --network=none --read-only \
  --cap-drop=ALL --security-opt=no-new-privileges \
  --user=10001:10001 --pids-limit=128 --memory=512m --cpus=1 \
  "$IMAGE_ID" python -m pip check 2>"$WORK_DIR/pip-check.err"; then
  printf 'pip_check=passed\n'
else
  rc=$?
  printf 'pip_check=failed_or_unavailable rc=%s\n' "$rc"
  sed -E 's#(https?://)[^ ]+#\1[REDACTED]#g; s/(TOKEN|SECRET|PASSWORD|KEY|AUTH|SSH|DATABASE_URL|DIRECT_URL)=([^[:space:]]+)/\1=[REDACTED]/Ig' "$WORK_DIR/pip-check.err"
fi

printf 'sha256_inventory=%s\n' "$(sha256sum "$WORK_DIR/inventory.json" | awk '{print $1}')"
printf 'status=COLLECTED_WITH_SANITIZATION\n'
