#!/usr/bin/env bash
set -Eeuo pipefail

SCRIPT_DIR="$(CDPATH= cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(CDPATH= cd -- "$SCRIPT_DIR/../.." && pwd)"
COMPOSE_FILE="$REPO_ROOT/infra/docker/docker-compose.release.yml"
ENV_FILE=""
DESTINATION=""
RETENTION_COUNT=4
EXTERNAL_CONFIRMATION=""
USE_SUDO=0
TMP_DUMP=""
TMP_MANIFEST=""

usage() {
  cat <<'EOF'
Uso: backup.sh --env-file /caminho/release.env --destination /destino/externo \
       --confirm-external DESTINO_EXTERNO [--retention-count 4] [--docker-sudo]

O destino deve estar fora do volume e da VM de origem. A confirmação é uma
declaração do operador; a independência física precisa ser verificada por ele.
EOF
}

die() {
  printf '[ERRO] %s\n' "$*" >&2
  exit 1
}

ok() {
  printf '[OK] %s\n' "$*"
}

while (($#)); do
  case "$1" in
    --env-file) ENV_FILE="${2:?}"; shift 2 ;;
    --destination) DESTINATION="${2:?}"; shift 2 ;;
    --retention-count) RETENTION_COUNT="${2:?}"; shift 2 ;;
    --compose-file) COMPOSE_FILE="${2:?}"; shift 2 ;;
    --confirm-external) EXTERNAL_CONFIRMATION="${2:?}"; shift 2 ;;
    --docker-sudo) USE_SUDO=1; shift ;;
    -h|--help) usage; exit 0 ;;
    *) die "Opção desconhecida: $1" ;;
  esac
done

[[ -f "$ENV_FILE" ]] || die 'Arquivo de ambiente protegido não encontrado.'
[[ -f "$COMPOSE_FILE" ]] || die 'Compose de release não encontrado.'
[[ "$DESTINATION" == /* && "$DESTINATION" != "/" ]] || die 'Destino deve ser caminho absoluto e não pode ser /.'
[[ "$EXTERNAL_CONFIRMATION" == "DESTINO_EXTERNO" ]] || die 'Confirme o destino externo com --confirm-external DESTINO_EXTERNO.'
[[ "$RETENTION_COUNT" =~ ^[0-9]+$ ]] && ((RETENTION_COUNT >= 1 && RETENTION_COUNT <= 365)) \
  || die 'Retenção deve estar entre 1 e 365 backups.'
for command_name in docker jq sha256sum awk find sort date mktemp; do
  command -v "$command_name" >/dev/null 2>&1 || die "Comando obrigatório ausente: $command_name"
done

env_value() {
  local key="$1"
  awk -v key="$key" '
    index($0, key "=") == 1 { print substr($0, length(key) + 2); found++ }
    END { if (found != 1) exit 1 }
  ' "$ENV_FILE"
}

PROJECT="$(env_value COMPOSE_PROJECT_NAME)" || die 'COMPOSE_PROJECT_NAME ausente ou duplicado.'
IMAGE_TAG="$(env_value TKC_RELEASE_IMAGE_TAG)" || die 'TKC_RELEASE_IMAGE_TAG ausente ou duplicado.'
SOURCE_COMMIT="$(env_value TKC_SOURCE_COMMIT)" || die 'TKC_SOURCE_COMMIT ausente ou duplicado.'
POSTGRES_USER_VALUE="$(env_value POSTGRES_USER)" || die 'POSTGRES_USER ausente ou duplicado.'
POSTGRES_DB_VALUE="$(env_value POSTGRES_DB)" || die 'POSTGRES_DB ausente ou duplicado.'

[[ "$PROJECT" =~ ^[a-z0-9][a-z0-9_-]{2,62}$ ]] || die 'COMPOSE_PROJECT_NAME inválido.'
[[ "$IMAGE_TAG" =~ ^[a-f0-9]{12}$ ]] || die 'TKC_RELEASE_IMAGE_TAG inválida.'
[[ "$SOURCE_COMMIT" =~ ^[a-f0-9]{40}$ ]] || die 'TKC_SOURCE_COMMIT inválido.'
[[ "$POSTGRES_USER_VALUE" =~ ^[a-z_][a-z0-9_]{0,62}$ ]] || die 'POSTGRES_USER inválido.'
[[ "$POSTGRES_DB_VALUE" =~ ^[a-z_][a-z0-9_]{0,62}$ ]] || die 'POSTGRES_DB inválido.'

if ((USE_SUDO)); then
  DOCKER=(sudo docker)
else
  DOCKER=(docker)
fi

compose() {
  TKC_RELEASE_ENV_FILE="$ENV_FILE" \
  TKC_RELEASE_IMAGE_TAG="$IMAGE_TAG" \
  TKC_SOURCE_COMMIT="$SOURCE_COMMIT" \
    "${DOCKER[@]}" compose --project-name "$PROJECT" --env-file "$ENV_FILE" --file "$COMPOSE_FILE" "$@"
}

metrics_sql=$(cat <<'SQL'
SELECT jsonb_build_object(
  'camisas_count', (SELECT count(*) FROM public.camisas),
  'fotos_count', (SELECT count(*) FROM public.camisa_fotos),
  'max_camisa_id', COALESCE((SELECT max(id) FROM public.camisas), 0),
  'sequence_last_value', (SELECT last_value FROM public.camisas_id_seq),
  'photo_sha256', COALESCE(
    (SELECT jsonb_agg(
       jsonb_build_object('camisa_id', camisa_id, 'sha256', encode(sha256(conteudo), 'hex'))
       ORDER BY camisa_id
     ) FROM public.camisa_fotos),
    '[]'::jsonb
  )
)::text;
SQL
)

database_metrics() {
  compose exec -T postgres psql \
    --no-psqlrc --tuples-only --no-align --set=ON_ERROR_STOP=1 \
    --username="$POSTGRES_USER_VALUE" --dbname="$POSTGRES_DB_VALUE" \
    --command="$metrics_sql" | jq -c .
}

mkdir -p -- "$DESTINATION"
chmod 700 "$DESTINATION"
MARKER="$DESTINATION/.teamkitcollection-backup-target"
if [[ -e "$MARKER" ]]; then
  [[ -f "$MARKER" ]] || die 'Marcador do destino não é arquivo regular.'
  grep -qx 'teamkitcollection-backup-v1' "$MARKER" || die 'Marcador do destino é incompatível.'
else
  printf 'teamkitcollection-backup-v1\n' > "$MARKER"
  chmod 600 "$MARKER"
fi

timestamp="$(date -u +%Y%m%dT%H%M%SZ)"
backup_name="teamkitcollection-${timestamp}-${SOURCE_COMMIT:0:12}"
final_dump="$DESTINATION/$backup_name.dump"
final_manifest="$final_dump.manifest.json"
[[ ! -e "$final_dump" && ! -e "$final_manifest" ]] || die 'Backup com mesmo identificador já existe.'

TMP_DUMP="$(mktemp "$DESTINATION/.${backup_name}.dump.XXXXXX")"
TMP_MANIFEST="$(mktemp "$DESTINATION/.${backup_name}.manifest.XXXXXX")"
cleanup() {
  [[ -n "$TMP_DUMP" && -e "$TMP_DUMP" ]] && rm -f -- "$TMP_DUMP"
  [[ -n "$TMP_MANIFEST" && -e "$TMP_MANIFEST" ]] && rm -f -- "$TMP_MANIFEST"
}
trap cleanup EXIT
chmod 600 "$TMP_DUMP" "$TMP_MANIFEST"

before_metrics="$(database_metrics)" || die 'Não foi possível obter métricas antes do dump.'

compose exec -T postgres pg_dump \
  --format=custom \
  --compress=6 \
  --no-owner \
  --no-acl \
  --serializable-deferrable \
  --username="$POSTGRES_USER_VALUE" \
  --dbname="$POSTGRES_DB_VALUE" > "$TMP_DUMP"

[[ -s "$TMP_DUMP" ]] || die 'pg_dump produziu arquivo vazio.'
after_metrics="$(database_metrics)" || die 'Não foi possível obter métricas depois do dump.'
[[ "$before_metrics" == "$after_metrics" ]] \
  || die 'Dados mudaram durante a janela; backup descartado. Repita em janela sem escrita.'

dump_sha256="$(sha256sum "$TMP_DUMP" | awk '{print $1}')"
dump_bytes="$(stat -c '%s' "$TMP_DUMP")"

jq -n \
  --arg schema_version '1' \
  --arg product 'TeamKitCollection' \
  --arg created_at_utc "$timestamp" \
  --arg source_commit "$SOURCE_COMMIT" \
  --arg compose_project "$PROJECT" \
  --arg database "$POSTGRES_DB_VALUE" \
  --arg backup_file "$(basename "$final_dump")" \
  --arg backup_sha256 "$dump_sha256" \
  --argjson backup_bytes "$dump_bytes" \
  --argjson database_metrics "$after_metrics" \
  '{
    schema_version: $schema_version,
    product: $product,
    created_at_utc: $created_at_utc,
    source_commit: $source_commit,
    compose_project: $compose_project,
    database: $database,
    format: "pg_dump-custom",
    backup_file: $backup_file,
    backup_sha256: $backup_sha256,
    backup_bytes: $backup_bytes,
    database_metrics: $database_metrics,
    includes: ["schema", "data", "camisa_fotos BYTEA", "identity sequences"],
    external_destination_confirmed_by_operator: true
  }' > "$TMP_MANIFEST"

jq -e '.product == "TeamKitCollection" and (.backup_sha256 | test("^[a-f0-9]{64}$"))' "$TMP_MANIFEST" >/dev/null \
  || die 'Manifesto de backup inválido.'

mv -- "$TMP_DUMP" "$final_dump"
TMP_DUMP=""
mv -- "$TMP_MANIFEST" "$final_manifest"
TMP_MANIFEST=""
chmod 600 "$final_dump" "$final_manifest"

mapfile -t backups < <(find "$DESTINATION" -maxdepth 1 -type f -name 'teamkitcollection-*.dump' -printf '%f\n' | sort -r)
if ((${#backups[@]} > RETENTION_COUNT)); then
  for old_name in "${backups[@]:RETENTION_COUNT}"; do
    [[ "$old_name" =~ ^teamkitcollection-[0-9]{8}T[0-9]{6}Z-[a-f0-9]{12}\.dump$ ]] || continue
    rm -f -- "$DESTINATION/$old_name" "$DESTINATION/$old_name.manifest.json"
  done
fi

ok "Backup consistente criado: $final_dump"
ok "SHA-256: $dump_sha256"
ok "Manifesto: $final_manifest"
