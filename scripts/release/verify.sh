#!/usr/bin/env bash
set -Eeuo pipefail

SCRIPT_DIR="$(CDPATH= cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(CDPATH= cd -- "$SCRIPT_DIR/../.." && pwd)"
COMPOSE_FILE="$REPO_ROOT/infra/docker/docker-compose.release.yml"
ENV_FILE=""
MODE="${1:-}"
CONFIRM_SYNTHETIC=""
USE_SUDO=0
TMP_DIR=""
IDS_FILE=""

usage() {
  cat <<'EOF'
Uso:
  verify.sh readiness --env-file /caminho/release.env [--docker-sudo]
  verify.sh functional --env-file /caminho/release.env --confirm-synthetic TESTAR [--docker-sudo]

readiness não altera dados. functional cria e remove somente registros sintéticos
identificados por um prefixo exclusivo desta execução.
EOF
}

die() {
  printf '[ERRO] %s\n' "$*" >&2
  exit 1
}

ok() {
  printf '[OK] %s\n' "$*"
}

[[ "$MODE" == "readiness" || "$MODE" == "functional" ]] || {
  usage >&2
  exit 2
}
shift

while (($#)); do
  case "$1" in
    --env-file)
      [[ $# -ge 2 ]] || die '--env-file requer valor.'
      ENV_FILE="$2"
      shift 2
      ;;
    --compose-file)
      [[ $# -ge 2 ]] || die '--compose-file requer valor.'
      COMPOSE_FILE="$2"
      shift 2
      ;;
    --confirm-synthetic)
      [[ $# -ge 2 ]] || die '--confirm-synthetic requer valor.'
      CONFIRM_SYNTHETIC="$2"
      shift 2
      ;;
    --docker-sudo)
      USE_SUDO=1
      shift
      ;;
    -h|--help)
      usage
      exit 0
      ;;
    *) die "Opção desconhecida: $1" ;;
  esac
done

[[ -f "$ENV_FILE" ]] || die 'Arquivo de ambiente protegido não encontrado.'
[[ -f "$COMPOSE_FILE" ]] || die 'Compose de release não encontrado.'
for command_name in curl jq sha256sum mktemp awk base64 head seq; do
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
PORT="$(env_value TKC_GATEWAY_PORT)" || die 'TKC_GATEWAY_PORT ausente ou duplicado.'
IMAGE_TAG="$(env_value TKC_RELEASE_IMAGE_TAG)" || die 'TKC_RELEASE_IMAGE_TAG ausente ou duplicado.'
SOURCE_COMMIT="$(env_value TKC_SOURCE_COMMIT)" || die 'TKC_SOURCE_COMMIT ausente ou duplicado.'
POSTGRES_USER_VALUE="$(env_value POSTGRES_USER)" || die 'POSTGRES_USER ausente ou duplicado.'
POSTGRES_DB_VALUE="$(env_value POSTGRES_DB)" || die 'POSTGRES_DB ausente ou duplicado.'

[[ "$PROJECT" =~ ^[a-z0-9][a-z0-9_-]{2,62}$ ]] || die 'COMPOSE_PROJECT_NAME inválido.'
[[ "$PORT" =~ ^[0-9]+$ ]] && ((PORT >= 1024 && PORT <= 65535)) || die 'TKC_GATEWAY_PORT inválida.'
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
    "${DOCKER[@]}" compose \
      --project-name "$PROJECT" \
      --env-file "$ENV_FILE" \
      --file "$COMPOSE_FILE" \
      "$@"
}

http_status() {
  local method="$1"
  local url="$2"
  local output="$3"
  shift 3
  curl --silent --show-error --output "$output" --write-out '%{http_code}' \
    --request "$method" "$@" "$url"
}

readiness() {
  local response binding status schema attempt container_id
  TMP_DIR="${TMP_DIR:-$(mktemp -d)}"
  response="$TMP_DIR/health.json"

  status="000"
  for attempt in $(seq 1 60); do
    if status="$(http_status GET "http://127.0.0.1:$PORT/api/health" "$response" 2>/dev/null)" \
      && [[ "$status" == "200" ]]; then
      break
    fi
    sleep 1
  done
  [[ "$status" == "200" ]] || die "GET /api/health retornou HTTP $status."
  jq -e '.status == "ok" and .database == "up"' "$response" >/dev/null \
    || die 'Contrato de /api/health divergente.'
  ok 'Gateway, API e banco responderam ao contrato de health.'

  schema="$(compose exec -T postgres psql \
    --no-psqlrc --tuples-only --no-align --set=ON_ERROR_STOP=1 \
    --username="$POSTGRES_USER_VALUE" --dbname="$POSTGRES_DB_VALUE" \
    --command="SELECT (to_regclass('public.camisas') IS NOT NULL AND to_regclass('public.camisa_fotos') IS NOT NULL)::text;")"
  [[ "$schema" == "true" ]] || die 'Readiness de schema não confirmou as tabelas 001/002.'
  ok 'Schema 001/002 confirmado no PostgreSQL.'

  container_id="$(compose ps -q backend)"
  [[ -n "$container_id" ]] || die 'Contêiner backend não encontrado.'
  "${DOCKER[@]}" inspect "$container_id" \
    | jq -e '.[0].HostConfig.PortBindings | ([.[]?] | all(. == null))' >/dev/null \
    || die 'Backend publicado indevidamente no host.'
  container_id="$(compose ps -q postgres)"
  [[ -n "$container_id" ]] || die 'Contêiner PostgreSQL não encontrado.'
  "${DOCKER[@]}" inspect "$container_id" \
    | jq -e '.[0].HostConfig.PortBindings | ([.[]?] | all(. == null))' >/dev/null \
    || die 'PostgreSQL publicado indevidamente no host.'
  binding="$(compose port gateway 8080)"
  [[ "$binding" == "127.0.0.1:$PORT" ]] || die "Binding do gateway divergente: ${binding:-ausente}"
  ok "Somente o gateway está publicado em 127.0.0.1:$PORT."

  status="$(http_status GET "http://127.0.0.1:$PORT/api/rota-inexistente" "$response")"
  [[ "$status" == "404" ]] || die "Rota /api desconhecida retornou HTTP $status."
  jq -e '.error == "NOT_FOUND"' "$response" >/dev/null \
    || die 'Rota /api desconhecida não retornou JSON controlado.'
  ok 'Fallback SPA não intercepta rotas /api desconhecidas.'
}

cleanup_synthetic() {
  local id
  [[ -n "$IDS_FILE" && -f "$IDS_FILE" ]] || return 0
  while IFS= read -r id; do
    [[ "$id" =~ ^[1-9][0-9]*$ ]] || continue
    curl --silent --show-error --output /dev/null \
      --request DELETE "http://127.0.0.1:$PORT/api/v1/camisas/$id" || true
  done < "$IDS_FILE"
}

functional() {
  local prefix response status payload id first_id i total hash_before hash_after
  [[ "$CONFIRM_SYNTHETIC" == "TESTAR" ]] \
    || die 'Modo funcional exige --confirm-synthetic TESTAR.'

  TMP_DIR="$(mktemp -d)"
  IDS_FILE="$TMP_DIR/ids"
  : > "$IDS_FILE"
  trap 'cleanup_synthetic; [[ -n "$TMP_DIR" ]] && rm -rf -- "$TMP_DIR"' EXIT
  readiness

  prefix="TKC-P06-$(date -u +%Y%m%dT%H%M%SZ)-$$"
  response="$TMP_DIR/response.json"

  payload="$(jq -nc --arg equipe "$prefix-001" '{equipe:$equipe,temporada:"2026",modelo:"Teste sintético",conservacao:"nova"}')"
  status="$(http_status POST "http://127.0.0.1:$PORT/api/v1/camisas" "$response" \
    --header 'Content-Type: application/json' --data "$payload")"
  [[ "$status" == "201" ]] || die "Cadastro sintético retornou HTTP $status."
  first_id="$(jq -er '.id | select(type == "number")' "$response")"
  printf '%s\n' "$first_id" >> "$IDS_FILE"

  payload='{"equipe":"","temporada":"2026","modelo":"Inválido","conservacao":"nova"}'
  status="$(http_status POST "http://127.0.0.1:$PORT/api/v1/camisas" "$response" \
    --header 'Content-Type: application/json' --data "$payload")"
  [[ "$status" == "422" ]] || die "Validação de cadastro inválido retornou HTTP $status."

  for i in $(seq 2 105); do
    payload="$(jq -nc --arg equipe "$(printf '%s-%03d' "$prefix" "$i")" \
      --arg conservacao "$([[ $((i % 2)) -eq 0 ]] && printf boa || printf excelente)" \
      '{equipe:$equipe,temporada:"2026",modelo:"Teste sintético",conservacao:$conservacao}')"
    status="$(http_status POST "http://127.0.0.1:$PORT/api/v1/camisas" "$response" \
      --header 'Content-Type: application/json' --data "$payload")"
    [[ "$status" == "201" ]] || die "Cadastro sintético $i retornou HTTP $status."
    id="$(jq -er '.id | select(type == "number")' "$response")"
    printf '%s\n' "$id" >> "$IDS_FILE"
  done

  status="$(http_status GET "http://127.0.0.1:$PORT/api/v1/camisas?q=$prefix&ordem=equipe_az&limit=100&offset=0" "$response")"
  [[ "$status" == "200" ]] || die "Primeira página retornou HTTP $status."
  jq -e '.total == 105 and .limit == 100 and .offset == 0 and (.items | length) == 100' "$response" >/dev/null \
    || die 'Paginação da primeira página divergente.'

  status="$(http_status GET "http://127.0.0.1:$PORT/api/v1/camisas?q=$prefix&limit=100&offset=100" "$response")"
  [[ "$status" == "200" ]] || die "Segunda página retornou HTTP $status."
  jq -e '.total == 105 and .offset == 100 and (.items | length) == 5' "$response" >/dev/null \
    || die 'Paginação acima de 100 itens divergente.'

  status="$(http_status GET "http://127.0.0.1:$PORT/api/v1/camisas?q=$prefix&conservacao=boa&ordem=antigas&limit=100&offset=0" "$response")"
  [[ "$status" == "200" ]] || die "Filtros combinados retornaram HTTP $status."
  jq -e '.total == 52 and ([.items[].conservacao] | all(. == "boa"))' "$response" >/dev/null \
    || die 'Pesquisa, filtro e ordenação combinados divergiram.'

  payload="$(jq -nc --arg equipe "$prefix-EDITADA" '{equipe:$equipe,temporada:"2027",modelo:"Edição sintética",conservacao:"regular"}')"
  status="$(http_status PUT "http://127.0.0.1:$PORT/api/v1/camisas/$first_id" "$response" \
    --header 'Content-Type: application/json' --data "$payload")"
  [[ "$status" == "200" ]] || die "Edição retornou HTTP $status."
  jq -e --argjson id "$first_id" '.id == $id and (.equipe | endswith("-EDITADA"))' "$response" >/dev/null \
    || die 'Edição não preservou identidade/campos esperados.'

  printf '%s' 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=' \
    | base64 --decode > "$TMP_DIR/photo.png"
  status="$(http_status PUT "http://127.0.0.1:$PORT/api/v1/camisas/$first_id/foto" "$response" \
    --header 'Content-Type: image/png' --data-binary "@$TMP_DIR/photo.png")"
  [[ "$status" == "200" ]] || die "Envio de PNG retornou HTTP $status."

  status="$(http_status GET "http://127.0.0.1:$PORT/api/v1/camisas/$first_id/foto" "$TMP_DIR/photo-returned.png")"
  [[ "$status" == "200" ]] || die "Leitura de foto retornou HTTP $status."
  hash_before="$(sha256sum "$TMP_DIR/photo-returned.png" | awk '{print $1}')"

  printf 'nao-e-jpeg' > "$TMP_DIR/invalid.jpg"
  status="$(http_status PUT "http://127.0.0.1:$PORT/api/v1/camisas/$first_id/foto" "$response" \
    --header 'Content-Type: image/jpeg' --data-binary "@$TMP_DIR/invalid.jpg")"
  [[ "$status" == "415" ]] || die "Foto inválida retornou HTTP $status em vez de 415."
  status="$(http_status GET "http://127.0.0.1:$PORT/api/v1/camisas/$first_id/foto" "$TMP_DIR/photo-after-invalid.png")"
  [[ "$status" == "200" ]] || die 'Foto anterior deixou de existir após rejeição.'
  hash_after="$(sha256sum "$TMP_DIR/photo-after-invalid.png" | awk '{print $1}')"
  [[ "$hash_before" == "$hash_after" ]] || die 'Foto anterior mudou após envio inválido.'

  head -c 2097153 /dev/zero > "$TMP_DIR/oversize.bin"
  status="$(http_status PUT "http://127.0.0.1:$PORT/api/v1/camisas/$first_id/foto" "$response" \
    --header 'Content-Type: image/png' --data-binary "@$TMP_DIR/oversize.bin")"
  [[ "$status" == "413" ]] || die "Foto acima de 2 MiB retornou HTTP $status em vez de 413."

  status="$(http_status DELETE "http://127.0.0.1:$PORT/api/v1/camisas/$first_id/foto" "$response")"
  [[ "$status" == "204" ]] || die "Remoção de foto retornou HTTP $status."

  status="$(http_status GET "http://127.0.0.1:$PORT/api/v1/camisas?q=${prefix}-INEXISTENTE&limit=20&offset=0" "$response")"
  [[ "$status" == "200" ]] || die "Estado vazio retornou HTTP $status."
  jq -e '.total == 0 and (.items | length) == 0' "$response" >/dev/null \
    || die 'Estado vazio divergente.'

  cleanup_synthetic
  : > "$IDS_FILE"
  status="$(http_status GET "http://127.0.0.1:$PORT/api/v1/camisas?q=$prefix&limit=20&offset=0" "$response")"
  [[ "$status" == "200" ]] || die 'Consulta pós-limpeza falhou.'
  total="$(jq -er '.total' "$response")"
  [[ "$total" == "0" ]] || die 'A limpeza não removeu todos os registros sintéticos próprios.'
  ok 'CRUD, validação, paginação >100, filtros, foto válida/inválida/oversize e limpeza sintética passaram.'
}

if [[ "$MODE" == "readiness" ]]; then
  TMP_DIR="$(mktemp -d)"
  trap 'rm -rf -- "$TMP_DIR"' EXIT
  readiness
else
  functional
fi
