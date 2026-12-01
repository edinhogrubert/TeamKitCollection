#!/usr/bin/env bash
set -Eeuo pipefail

SCRIPT_DIR="$(CDPATH= cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(CDPATH= cd -- "$SCRIPT_DIR/../.." && pwd)"
COMPOSE_FILE="$REPO_ROOT/infra/docker/docker-compose.release.yml"
VERIFY_SCRIPT="$SCRIPT_DIR/verify.sh"
BACKUP_FILE=""
BACKUP_MANIFEST=""
TARGET_ROOT=""
TARGET_PROJECT=""
TARGET_PORT=4273
CONFIRMATION=""
USE_SUDO=0

usage() {
  cat <<'EOF'
Uso: restore.sh --backup /destino/arquivo.dump \
       --target-root /caminho/novo --target-project teamkitcollection-restore-ensaio \
       --target-port 4273 --confirm RESTAURAR [--docker-sudo]

O alvo deve ser novo. O script recusa projeto/diretório existente e nunca toca
no projeto principal teamkitcollection-release.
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
    --backup) BACKUP_FILE="${2:?}"; shift 2 ;;
    --manifest) BACKUP_MANIFEST="${2:?}"; shift 2 ;;
    --target-root) TARGET_ROOT="${2:?}"; shift 2 ;;
    --target-project) TARGET_PROJECT="${2:?}"; shift 2 ;;
    --target-port) TARGET_PORT="${2:?}"; shift 2 ;;
    --compose-file) COMPOSE_FILE="${2:?}"; shift 2 ;;
    --confirm) CONFIRMATION="${2:?}"; shift 2 ;;
    --docker-sudo) USE_SUDO=1; shift ;;
    -h|--help) usage; exit 0 ;;
    *) die "Opção desconhecida: $1" ;;
  esac
done

[[ "$CONFIRMATION" == "RESTAURAR" ]] || die 'Confirme com --confirm RESTAURAR.'
[[ -f "$BACKUP_FILE" ]] || die 'Arquivo de backup não encontrado.'
BACKUP_MANIFEST="${BACKUP_MANIFEST:-$BACKUP_FILE.manifest.json}"
[[ -f "$BACKUP_MANIFEST" ]] || die 'Manifesto do backup não encontrado.'
[[ -f "$COMPOSE_FILE" && -x "$VERIFY_SCRIPT" ]] || die 'Pacote de release incompleto.'
[[ "$TARGET_ROOT" == /* && "$TARGET_ROOT" != "/" ]] || die 'Target root deve ser absoluto e diferente de /.'
[[ ! -e "$TARGET_ROOT" ]] || die 'Target root já existe; restauração exige destino novo.'
[[ "$TARGET_PROJECT" =~ ^teamkitcollection-restore-[a-z0-9][a-z0-9-]{2,40}$ ]] \
  || die 'Target project deve seguir teamkitcollection-restore-<identificador>.'
[[ "$TARGET_PROJECT" != "teamkitcollection-release" ]] || die 'Projeto principal não pode ser alvo de restore.'
[[ "$TARGET_PORT" =~ ^[0-9]+$ ]] && ((TARGET_PORT >= 1024 && TARGET_PORT <= 65535)) \
  || die 'Porta de destino inválida.'
for command_name in docker jq sha256sum awk od tr; do
  command -v "$command_name" >/dev/null 2>&1 || die "Comando obrigatório ausente: $command_name"
done

expected_sha="$(jq -er '.backup_sha256 | select(test("^[a-f0-9]{64}$"))' "$BACKUP_MANIFEST")" \
  || die 'SHA-256 ausente no manifesto.'
actual_sha="$(sha256sum "$BACKUP_FILE" | awk '{print $1}')"
[[ "$actual_sha" == "$expected_sha" ]] || die 'SHA-256 do backup divergente.'
SOURCE_COMMIT="$(jq -er '.source_commit | select(test("^[a-f0-9]{40}$"))' "$BACKUP_MANIFEST")" \
  || die 'Commit de origem inválido no manifesto.'
IMAGE_TAG="${SOURCE_COMMIT:0:12}"
expected_metrics="$(jq -S -c '.database_metrics' "$BACKUP_MANIFEST")"
expected_max_id="$(jq -er '.database_metrics.max_camisa_id' "$BACKUP_MANIFEST")"

if ((USE_SUDO)); then
  DOCKER=(sudo docker)
  SUDO_ARG=(--docker-sudo)
else
  DOCKER=(docker)
  SUDO_ARG=()
fi

umask 077
mkdir -m 700 -- "$TARGET_ROOT"
ENV_FILE="$TARGET_ROOT/release.env"
password="$(od -An -N32 -tx1 /dev/urandom | tr -d ' \n')"
[[ "$password" =~ ^[a-f0-9]{64}$ ]] || die 'Falha ao gerar segredo local.'
cat > "$ENV_FILE" <<EOF
COMPOSE_PROJECT_NAME=$TARGET_PROJECT
TKC_GATEWAY_PORT=$TARGET_PORT
TKC_RELEASE_IMAGE_TAG=$IMAGE_TAG
TKC_SOURCE_COMMIT=$SOURCE_COMMIT
POSTGRES_USER=tkc_app
POSTGRES_DB=teamkitcollection
POSTGRES_PASSWORD=$password
EOF
chmod 600 "$ENV_FILE"
unset password
printf 'teamkitcollection-restore-v1\n' > "$TARGET_ROOT/.teamkitcollection-restore-target"
chmod 600 "$TARGET_ROOT/.teamkitcollection-restore-target"

compose() {
  TKC_RELEASE_ENV_FILE="$ENV_FILE" \
  TKC_RELEASE_IMAGE_TAG="$IMAGE_TAG" \
  TKC_SOURCE_COMMIT="$SOURCE_COMMIT" \
    "${DOCKER[@]}" compose --project-name "$TARGET_PROJECT" --env-file "$ENV_FILE" --file "$COMPOSE_FILE" "$@"
}

compose up -d postgres
for _ in $(seq 1 60); do
  if compose exec -T postgres pg_isready --username=tkc_app --dbname=teamkitcollection >/dev/null 2>&1; then
    break
  fi
  sleep 2
done
compose exec -T postgres pg_isready --username=tkc_app --dbname=teamkitcollection >/dev/null \
  || die 'PostgreSQL isolado não ficou pronto.'

existing_schema="$(compose exec -T postgres psql --no-psqlrc --tuples-only --no-align \
  --set=ON_ERROR_STOP=1 --username=tkc_app --dbname=teamkitcollection \
  --command="SELECT (to_regclass('public.camisas') IS NULL AND to_regclass('public.camisa_fotos') IS NULL)::text;")"
[[ "$existing_schema" == "true" ]] || die 'Destino novo já contém schema do produto; restore recusado.'

compose exec -T postgres pg_restore \
  --exit-on-error --no-owner --no-acl \
  --username=tkc_app --dbname=teamkitcollection < "$BACKUP_FILE"

compose --profile tools run --rm migrate
compose build --pull backend gateway
compose up -d backend gateway
"$VERIFY_SCRIPT" readiness --env-file "$ENV_FILE" --compose-file "$COMPOSE_FILE" "${SUDO_ARG[@]}"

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
actual_metrics="$(compose exec -T postgres psql \
  --no-psqlrc --tuples-only --no-align --set=ON_ERROR_STOP=1 \
  --username=tkc_app --dbname=teamkitcollection --command="$metrics_sql" | jq -S -c .)"
[[ "$actual_metrics" == "$expected_metrics" ]] \
  || die 'Contagens, IDs, sequência ou hashes das fotos divergem do manifesto.'

new_id="$(compose exec -T postgres psql \
  --no-psqlrc --tuples-only --no-align --set=ON_ERROR_STOP=1 \
  --username=tkc_app --dbname=teamkitcollection --command="
    WITH inserted AS (
      INSERT INTO public.camisas (equipe, temporada, modelo, conservacao)
      VALUES ('TKC-RESTORE-SEQUENCE-CHECK', '2026', 'Sintético', 'nova')
      RETURNING id
    ), deleted AS (
      DELETE FROM public.camisas WHERE id = (SELECT id FROM inserted) RETURNING id
    )
    SELECT id FROM deleted;")"
[[ "$new_id" =~ ^[1-9][0-9]*$ ]] && ((new_id > expected_max_id)) \
  || die 'Sequência restaurada não gerou ID novo válido.'

jq -n \
  --arg backup_sha256 "$actual_sha" \
  --arg source_commit "$SOURCE_COMMIT" \
  --arg restored_at_utc "$(date -u +%Y%m%dT%H%M%SZ)" \
  --arg project "$TARGET_PROJECT" \
  --argjson sequence_probe_id "$new_id" \
  '{backup_sha256:$backup_sha256,source_commit:$source_commit,restored_at_utc:$restored_at_utc,project:$project,sequence_probe_id:$sequence_probe_id,verified:true}' \
  > "$TARGET_ROOT/restore-result.json"
chmod 600 "$TARGET_ROOT/restore-result.json"

ok 'Backup restaurado em projeto e volume novos, sem sobrescrever a origem.'
ok 'Contagens, IDs, campos, hashes de fotos e sequência foram verificados.'
ok "Inspeção privada: http://127.0.0.1:$TARGET_PORT"
ok "Ambiente isolado preservado para revisão: $TARGET_PROJECT"
