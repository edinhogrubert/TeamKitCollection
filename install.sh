#!/usr/bin/env bash
set -Eeuo pipefail

PRODUCT_ID="teamkitcollection-release-v1"
REPOSITORY="edinhogrubert/TeamKitCollection"
DEFAULT_INSTALL_ROOT="${HOME}/.local/share/teamkitcollection-release"
MIN_DOCKER_VERSION="27.0.0"
MIN_COMPOSE_VERSION="2.24.0"
DOCKER_GPG_FINGERPRINT="9DC858229FC7DD38854AE2D88D81803C0EBFCD88"

COMMAND="${1:-}"
[[ -n "$COMMAND" ]] && shift || true
INSTALL_ROOT="$DEFAULT_INSTALL_ROOT"
RELEASE_REF=""
TO_REF=""
MANIFEST_FILE=""
INSTALLER_SHA256=""
MANIFEST_SHA256=""
GATEWAY_PORT=4173
BOOTSTRAP_DOCKER=0
ACCEPT_ZERO_COST=0
USE_SUDO=0
STAGE_DIR=""

usage() {
  cat <<'EOF'
TeamKitCollection release installer

Instalação/atualização fixada:
  install.sh install --release-ref <SHA40> --manifest <arquivo.json> \
    --installer-sha256 <SHA256> --manifest-sha256 <SHA256> \
    --accept-zero-cost [--bootstrap-docker] [--install-root <diretório>]

Operação:
  install.sh status|logs|start|stop|restart|verify [--install-root <diretório>]
  install.sh rollback --to-ref <SHA40> [--install-root <diretório>]

--bootstrap-docker autoriza o procedimento humano futuro a instalar Docker
Engine/Compose do repositório oficial. Não atualiza instalação existente,
não adiciona usuário ao grupo docker e não altera firewall.
EOF
}

die() {
  printf '[ERRO] %s\n' "$*" >&2
  exit 1
}

info() {
  printf '[INFO] %s\n' "$*"
}

ok() {
  printf '[OK] %s\n' "$*"
}

cleanup_stage() {
  if [[ -n "$STAGE_DIR" && -d "$STAGE_DIR" ]]; then
    case "$STAGE_DIR" in
      "$INSTALL_ROOT"/.stage.*) rm -rf -- "$STAGE_DIR" ;;
      *) printf '[AVISO] Diretório temporário não removido por validação de caminho: %s\n' "$STAGE_DIR" >&2 ;;
    esac
  fi
}
trap cleanup_stage EXIT

while (($#)); do
  case "$1" in
    --install-root) INSTALL_ROOT="${2:?}"; shift 2 ;;
    --release-ref) RELEASE_REF="${2:?}"; shift 2 ;;
    --to-ref) TO_REF="${2:?}"; shift 2 ;;
    --manifest) MANIFEST_FILE="${2:?}"; shift 2 ;;
    --installer-sha256) INSTALLER_SHA256="${2:?}"; shift 2 ;;
    --manifest-sha256) MANIFEST_SHA256="${2:?}"; shift 2 ;;
    --gateway-port) GATEWAY_PORT="${2:?}"; shift 2 ;;
    --bootstrap-docker) BOOTSTRAP_DOCKER=1; shift ;;
    --accept-zero-cost) ACCEPT_ZERO_COST=1; shift ;;
    -h|--help) usage; exit 0 ;;
    *) die "Opção desconhecida: $1" ;;
  esac
done

[[ "$COMMAND" =~ ^(install|update|status|logs|start|stop|restart|verify|rollback)$ ]] || {
  usage >&2
  exit 2
}
[[ "$INSTALL_ROOT" == /* && "$INSTALL_ROOT" != "/" ]] || die 'Install root deve ser absoluto e diferente de /.'
[[ ! -L "$INSTALL_ROOT" ]] || die 'Install root não pode ser link simbólico.'
((EUID != 0)) || die 'Execute como usuário normal; o bootstrap usa sudo somente nas etapas explícitas.'

version_at_least() {
  local actual="$1" minimum="$2"
  [[ "$(printf '%s\n%s\n' "$minimum" "$actual" | sort -V | head -n1)" == "$minimum" ]]
}

require_commands() {
  local name
  for name in "$@"; do
    command -v "$name" >/dev/null 2>&1 || die "Comando obrigatório ausente: $name"
  done
}

validate_host() {
  [[ -r /etc/os-release ]] || die '/etc/os-release não encontrado.'
  # shellcheck disable=SC1091
  . /etc/os-release
  [[ "${ID:-}" == "ubuntu" && "${VERSION_ID:-}" == "24.04" ]] \
    || die "Alvo suportado: Ubuntu 24.04; detectado ${ID:-desconhecido} ${VERSION_ID:-desconhecido}."
  [[ "$(uname -m)" == "x86_64" ]] || die 'Alvo suportado: amd64/x86_64.'

  local cpus mem_kib disk_kib disk_probe
  cpus="$(nproc)"
  mem_kib="$(awk '/^MemTotal:/ {print $2}' /proc/meminfo)"
  disk_probe="$HOME"
  [[ -d "$(dirname "$INSTALL_ROOT")" ]] && disk_probe="$(dirname "$INSTALL_ROOT")"
  disk_kib="$(df -Pk "$disk_probe" | awk 'NR==2 {print $4}')"
  ((cpus >= 2)) || die 'São necessários pelo menos 2 CPUs para build; runtime usa limites menores.'
  ((mem_kib >= 3670016)) || die 'São necessários pelo menos 3.5 GiB de RAM para build e operação.'
  ((disk_kib >= 10485760)) || die 'São necessários pelo menos 10 GiB livres.'
  [[ "$GATEWAY_PORT" =~ ^[0-9]+$ ]] && ((GATEWAY_PORT >= 1024 && GATEWAY_PORT <= 65535)) \
    || die 'Gateway port inválida.'
  ok 'Preflight de SO, arquitetura, CPU, memória e disco aprovado.'
}

bootstrap_docker_official() {
  local tmp key_file actual_fingerprint expected_repo
  ((BOOTSTRAP_DOCKER == 1)) || die 'Docker ausente. Nova execução exige autorização humana e --bootstrap-docker.'
  command -v docker >/dev/null 2>&1 && die 'Docker parcial/incompatível detectado; atualização automática recusada.'

  info 'Bootstrap explícito: Ubuntu oficial + repositório oficial Docker; serviço Docker será habilitado/iniciado.'
  sudo -v
  sudo apt-get update
  sudo apt-get install -y ca-certificates curl gnupg jq

  tmp="$(mktemp -d /tmp/tkc-docker-bootstrap.XXXXXX)"
  key_file="$tmp/docker.asc"
  curl --proto '=https' --tlsv1.2 --fail --location --silent --show-error \
    https://download.docker.com/linux/ubuntu/gpg -o "$key_file"
  actual_fingerprint="$(gpg --show-keys --with-colons "$key_file" | awk -F: '$1 == "fpr" {print $10; exit}')"
  [[ "$actual_fingerprint" == "$DOCKER_GPG_FINGERPRINT" ]] || die 'Fingerprint da chave oficial Docker divergente.'

  sudo install -m 0755 -d /etc/apt/keyrings
  if [[ -e /etc/apt/keyrings/docker.gpg ]]; then
    actual_fingerprint="$(gpg --show-keys --with-colons /etc/apt/keyrings/docker.gpg | awk -F: '$1 == "fpr" {print $10; exit}')"
    [[ "$actual_fingerprint" == "$DOCKER_GPG_FINGERPRINT" ]] \
      || die 'Keyring Docker existente é incompatível; nenhuma substituição automática foi feita.'
  else
    gpg --dearmor < "$key_file" | sudo tee /etc/apt/keyrings/docker.gpg >/dev/null
    sudo chmod a+r /etc/apt/keyrings/docker.gpg
  fi

  expected_repo='deb [arch=amd64 signed-by=/etc/apt/keyrings/docker.gpg] https://download.docker.com/linux/ubuntu noble stable'
  if [[ -e /etc/apt/sources.list.d/docker.list ]]; then
    grep -Fxq "$expected_repo" /etc/apt/sources.list.d/docker.list \
      || die 'Repositório Docker existente é incompatível; nenhuma substituição automática foi feita.'
  else
    printf '%s\n' "$expected_repo" | sudo tee /etc/apt/sources.list.d/docker.list >/dev/null
  fi

  sudo apt-get update
  apt-cache policy docker-ce | grep -F 'https://download.docker.com/linux/ubuntu' >/dev/null \
    || die 'Origem oficial Docker não apareceu na política APT.'
  sudo apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
  sudo systemctl enable --now docker
  rm -rf -- "$tmp"
  ok 'Docker Engine e Compose instalados da origem oficial; grupo docker e firewall preservados.'
}

select_docker() {
  local docker_version compose_version
  if ! command -v docker >/dev/null 2>&1; then
    bootstrap_docker_official
  elif ! docker compose version >/dev/null 2>&1; then
    die 'Docker existente sem Compose plugin compatível; atualização automática recusada.'
  fi

  if docker info >/dev/null 2>&1; then
    DOCKER=(docker)
    USE_SUDO=0
  elif sudo docker info >/dev/null 2>&1; then
    DOCKER=(sudo docker)
    USE_SUDO=1
  else
    die 'Docker Engine instalado, porém daemon/permissão não está operacional.'
  fi

  docker_version="$("${DOCKER[@]}" version --format '{{.Server.Version}}')"
  compose_version="$("${DOCKER[@]}" compose version --short)"
  version_at_least "$docker_version" "$MIN_DOCKER_VERSION" \
    || die "Docker $docker_version abaixo do mínimo $MIN_DOCKER_VERSION; nenhuma atualização automática."
  version_at_least "$compose_version" "$MIN_COMPOSE_VERSION" \
    || die "Compose $compose_version abaixo do mínimo $MIN_COMPOSE_VERSION; nenhuma atualização automática."
  ok "Docker $docker_version e Compose $compose_version operacionais."
}

ensure_install_root() {
  if [[ -e "$INSTALL_ROOT" ]]; then
    [[ -d "$INSTALL_ROOT" && ! -L "$INSTALL_ROOT" ]] || die 'Install root existente não é diretório regular.'
    if [[ -e "$INSTALL_ROOT/.teamkitcollection-release-root" ]]; then
      grep -Fxq "$PRODUCT_ID" "$INSTALL_ROOT/.teamkitcollection-release-root" \
        || die 'Marcador do install root é incompatível.'
    elif find "$INSTALL_ROOT" -mindepth 1 -maxdepth 1 -print -quit | grep -q .; then
      die 'Install root existente não pertence ao TeamKitCollection.'
    else
      printf '%s\n' "$PRODUCT_ID" > "$INSTALL_ROOT/.teamkitcollection-release-root"
    fi
  else
    mkdir -m 700 -p -- "$INSTALL_ROOT"
    printf '%s\n' "$PRODUCT_ID" > "$INSTALL_ROOT/.teamkitcollection-release-root"
  fi
  chmod 700 "$INSTALL_ROOT"
  mkdir -m 700 -p -- "$INSTALL_ROOT/releases" "$INSTALL_ROOT/config"
  chmod 600 "$INSTALL_ROOT/.teamkitcollection-release-root"
}

env_value() {
  local file="$1" key="$2"
  awk -v key="$key" '
    index($0, key "=") == 1 { print substr($0, length(key) + 2); found++ }
    END { if (found != 1) exit 1 }
  ' "$file"
}

set_env_value() {
  local file="$1" key="$2" value="$3" tmp
  tmp="$(mktemp "$INSTALL_ROOT/config/.env.XXXXXX")"
  awk -v key="$key" -v value="$value" '
    BEGIN { changed = 0 }
    index($0, key "=") == 1 { print key "=" value; changed = 1; next }
    { print }
    END { if (!changed) print key "=" value }
  ' "$file" > "$tmp"
  chmod 600 "$tmp"
  mv -- "$tmp" "$file"
}

create_or_validate_env() {
  ENV_FILE="$INSTALL_ROOT/config/release.env"
  umask 077
  if [[ ! -e "$ENV_FILE" ]]; then
    local password
    password="$(od -An -N32 -tx1 /dev/urandom | tr -d ' \n')"
    [[ "$password" =~ ^[a-f0-9]{64}$ ]] || die 'Falha ao gerar segredo local.'
    cat > "$ENV_FILE" <<EOF
COMPOSE_PROJECT_NAME=teamkitcollection-release
TKC_GATEWAY_PORT=$GATEWAY_PORT
TKC_RELEASE_IMAGE_TAG=${RELEASE_REF:0:12}
TKC_SOURCE_COMMIT=$RELEASE_REF
POSTGRES_USER=tkc_app
POSTGRES_DB=teamkitcollection
POSTGRES_PASSWORD=$password
EOF
    chmod 600 "$ENV_FILE"
    unset password
  else
    [[ -f "$ENV_FILE" && ! -L "$ENV_FILE" ]] || die 'release.env inválido.'
    [[ "$(stat -c '%a' "$ENV_FILE")" == "600" ]] || die 'release.env deve ter modo 0600.'
    [[ "$(env_value "$ENV_FILE" COMPOSE_PROJECT_NAME)" == "teamkitcollection-release" ]] \
      || die 'Projeto Compose existente é incompatível.'
    GATEWAY_PORT="$(env_value "$ENV_FILE" TKC_GATEWAY_PORT)" || die 'Porta ausente em release.env.'
  fi
}

verify_source_tree() {
  local root="$1" manifest="$2" path expected actual
  jq -e '.schema_version == 1 and .product == "TeamKitCollection" and (.source_integrity.files | length > 0)' "$manifest" >/dev/null \
    || die 'Manifesto de release inválido.'
  while IFS=$'\t' read -r path expected; do
    [[ "$path" != /* && "$path" != *'..'* && "$path" =~ ^[A-Za-z0-9._/-]+$ ]] \
      || die "Caminho inseguro no manifesto: $path"
    [[ "$expected" =~ ^[a-f0-9]{64}$ ]] || die "Hash inválido no manifesto para $path"
    [[ -f "$root/$path" && ! -L "$root/$path" ]] || die "Arquivo crítico ausente: $path"
    actual="$(sha256sum "$root/$path" | awk '{print $1}')"
    [[ "$actual" == "$expected" ]] || die "Integridade divergente: $path"
  done < <(jq -r '.source_integrity.files[] | [.path, .sha256] | @tsv' "$manifest")
}

acquire_release() {
  local release_dir="$INSTALL_ROOT/releases/$RELEASE_REF" archive source_dir extracted_manifest
  if [[ -d "$release_dir" ]]; then
    cmp -s "$MANIFEST_FILE" "$release_dir/infra/docker/release-manifest.json" \
      || die 'Manifesto fornecido não corresponde à release já instalada.'
    verify_source_tree "$release_dir" "$release_dir/infra/docker/release-manifest.json"
    RELEASE_DIR="$release_dir"
    ok 'Release já estava presente e passou novamente pela verificação de integridade.'
    return
  fi
  [[ ! -e "$release_dir" ]] || die 'Caminho da release existe e não é diretório reconhecido.'

  STAGE_DIR="$(mktemp -d "$INSTALL_ROOT/.stage.XXXXXX")"
  archive="$STAGE_DIR/source.tar.gz"
  source_dir="$STAGE_DIR/source"
  mkdir -m 700 "$source_dir"
  curl --proto '=https' --tlsv1.2 --fail --location --silent --show-error \
    "https://github.com/$REPOSITORY/archive/$RELEASE_REF.tar.gz" -o "$archive"
  tar -tzf "$archive" >/dev/null || die 'Arquivo de fontes não é tar.gz válido.'
  tar -xzf "$archive" --strip-components=1 --no-same-owner --no-same-permissions -C "$source_dir"
  extracted_manifest="$source_dir/infra/docker/release-manifest.json"
  [[ -f "$extracted_manifest" ]] || die 'Manifesto ausente nas fontes fixadas.'
  cmp -s "$MANIFEST_FILE" "$extracted_manifest" || die 'Manifesto fornecido não corresponde à mesma revisão das fontes.'
  verify_source_tree "$source_dir" "$extracted_manifest"
  mv -- "$source_dir" "$release_dir"
  RELEASE_DIR="$release_dir"
  ok "Fontes fixadas adquiridas e verificadas: $RELEASE_REF"
}

compose_for() {
  local release_dir="$1" ref="$2"
  shift 2
  TKC_RELEASE_ENV_FILE="$ENV_FILE" \
  TKC_RELEASE_IMAGE_TAG="${ref:0:12}" \
  TKC_SOURCE_COMMIT="$ref" \
    "${DOCKER[@]}" compose \
      --project-name teamkitcollection-release \
      --env-file "$ENV_FILE" \
      --file "$release_dir/infra/docker/docker-compose.release.yml" \
      "$@"
}

wait_postgres() {
  local release_dir="$1" ref="$2"
  for _ in $(seq 1 60); do
    if compose_for "$release_dir" "$ref" exec -T postgres pg_isready --username=tkc_app --dbname=teamkitcollection >/dev/null 2>&1; then
      return 0
    fi
    sleep 2
  done
  return 1
}

verify_release_runtime() {
  local release_dir="$1"
  local args=()
  ((USE_SUDO)) && args+=(--docker-sudo)
  "$release_dir/scripts/release/verify.sh" readiness \
    --env-file "$ENV_FILE" \
    --compose-file "$release_dir/infra/docker/docker-compose.release.yml" \
    "${args[@]}"
}

activate_release() {
  local release_dir="$1" ref="$2" previous_dir="" previous_ref="" env_backup
  if [[ -L "$INSTALL_ROOT/current" ]]; then
    previous_dir="$(readlink -f "$INSTALL_ROOT/current")"
    [[ "$previous_dir" == "$INSTALL_ROOT"/releases/* && -d "$previous_dir" ]] || die 'Link current inválido.'
    previous_ref="$(basename "$previous_dir")"
  elif [[ -e "$INSTALL_ROOT/current" ]]; then
    die 'current existe e não é link simbólico reconhecido.'
  fi

  env_backup="$(mktemp "$INSTALL_ROOT/config/.release.env.before.XXXXXX")"
  cp -- "$ENV_FILE" "$env_backup"
  chmod 600 "$env_backup"
  set_env_value "$ENV_FILE" TKC_RELEASE_IMAGE_TAG "${ref:0:12}"
  set_env_value "$ENV_FILE" TKC_SOURCE_COMMIT "$ref"

  if ! compose_for "$release_dir" "$ref" build --pull backend gateway \
    || ! compose_for "$release_dir" "$ref" up -d postgres \
    || ! wait_postgres "$release_dir" "$ref" \
    || ! compose_for "$release_dir" "$ref" --profile tools run --rm migrate \
    || ! compose_for "$release_dir" "$ref" up -d backend gateway \
    || ! verify_release_runtime "$release_dir"; then
    cp -- "$env_backup" "$ENV_FILE"
    chmod 600 "$ENV_FILE"
    if [[ -n "$previous_dir" && "$previous_ref" =~ ^[a-f0-9]{40}$ ]]; then
      info 'Nova aplicação falhou; tentando retornar aos containers da release anterior compatível.'
      compose_for "$previous_dir" "$previous_ref" up -d --no-build backend gateway || true
    fi
    rm -f -- "$env_backup"
    die 'Ativação falhou; volume PostgreSQL foi preservado. Consulte logs antes de nova tentativa.'
  fi
  rm -f -- "$env_backup"

  ln -s "$release_dir" "$INSTALL_ROOT/.current.new"
  mv -Tf -- "$INSTALL_ROOT/.current.new" "$INSTALL_ROOT/current"
  ok "Release ativa: $ref"
  ok "Acesso local: http://127.0.0.1:$GATEWAY_PORT"
}

load_current() {
  ensure_install_root
  [[ -L "$INSTALL_ROOT/current" ]] || die 'Nenhuma release ativa neste install root.'
  RELEASE_DIR="$(readlink -f "$INSTALL_ROOT/current")"
  [[ "$RELEASE_DIR" == "$INSTALL_ROOT"/releases/* && -d "$RELEASE_DIR" ]] || die 'Link current inválido.'
  RELEASE_REF="$(basename "$RELEASE_DIR")"
  [[ "$RELEASE_REF" =~ ^[a-f0-9]{40}$ ]] || die 'Referência da release ativa inválida.'
  ENV_FILE="$INSTALL_ROOT/config/release.env"
  [[ -f "$ENV_FILE" && "$(stat -c '%a' "$ENV_FILE")" == "600" ]] || die 'release.env ausente ou sem modo 0600.'
  GATEWAY_PORT="$(env_value "$ENV_FILE" TKC_GATEWAY_PORT)"
  select_docker
}

install_release() {
  [[ "$RELEASE_REF" =~ ^[a-f0-9]{40}$ ]] || die '--release-ref deve ser SHA Git integral de 40 caracteres.'
  [[ "$INSTALLER_SHA256" =~ ^[a-f0-9]{64}$ ]] || die '--installer-sha256 inválido.'
  [[ "$MANIFEST_SHA256" =~ ^[a-f0-9]{64}$ ]] || die '--manifest-sha256 inválido.'
  [[ -f "$MANIFEST_FILE" ]] || die '--manifest deve apontar para arquivo local verificado.'
  ((ACCEPT_ZERO_COST == 1)) || die 'Confirme ausência de serviço pago com --accept-zero-cost.'
  require_commands curl tar sha256sum awk sed grep stat df nproc ss od tr sort head find cmp seq
  [[ "$(sha256sum "$0" | awk '{print $1}')" == "$INSTALLER_SHA256" ]] || die 'SHA-256 do instalador divergente.'
  [[ "$(sha256sum "$MANIFEST_FILE" | awk '{print $1}')" == "$MANIFEST_SHA256" ]] || die 'SHA-256 do manifesto divergente.'
  validate_host
  select_docker
  require_commands jq

  if [[ ! -L "$INSTALL_ROOT/current" ]] && ss -H -ltn "sport = :$GATEWAY_PORT" | grep -q .; then
    die "Porta 127.0.0.1:$GATEWAY_PORT já está ocupada antes da primeira instalação."
  fi
  ensure_install_root
  acquire_release
  create_or_validate_env
  activate_release "$RELEASE_DIR" "$RELEASE_REF"
}

case "$COMMAND" in
  install|update)
    install_release
    ;;
  status)
    load_current
    compose_for "$RELEASE_DIR" "$RELEASE_REF" ps
    verify_release_runtime "$RELEASE_DIR"
    ;;
  logs)
    load_current
    compose_for "$RELEASE_DIR" "$RELEASE_REF" logs --tail 200 gateway backend postgres
    ;;
  start)
    load_current
    compose_for "$RELEASE_DIR" "$RELEASE_REF" up -d postgres
    wait_postgres "$RELEASE_DIR" "$RELEASE_REF" || die 'PostgreSQL não ficou pronto.'
    compose_for "$RELEASE_DIR" "$RELEASE_REF" --profile tools run --rm migrate
    compose_for "$RELEASE_DIR" "$RELEASE_REF" up -d backend gateway
    verify_release_runtime "$RELEASE_DIR"
    ;;
  stop)
    load_current
    compose_for "$RELEASE_DIR" "$RELEASE_REF" stop gateway backend postgres
    ok 'Serviços parados; containers, configuração e volume foram preservados.'
    ;;
  restart)
    load_current
    compose_for "$RELEASE_DIR" "$RELEASE_REF" restart postgres
    wait_postgres "$RELEASE_DIR" "$RELEASE_REF" || die 'PostgreSQL não recuperou após restart.'
    compose_for "$RELEASE_DIR" "$RELEASE_REF" --profile tools run --rm migrate
    compose_for "$RELEASE_DIR" "$RELEASE_REF" up -d backend gateway
    verify_release_runtime "$RELEASE_DIR"
    ;;
  verify)
    load_current
    verify_release_runtime "$RELEASE_DIR"
    ;;
  rollback)
    [[ "$TO_REF" =~ ^[a-f0-9]{40}$ ]] || die '--to-ref deve ser SHA integral já instalado.'
    load_current
    TARGET_DIR="$INSTALL_ROOT/releases/$TO_REF"
    [[ -d "$TARGET_DIR" ]] || die 'Release de rollback não está instalada localmente.'
    verify_source_tree "$TARGET_DIR" "$TARGET_DIR/infra/docker/release-manifest.json"
    set_env_value "$ENV_FILE" TKC_RELEASE_IMAGE_TAG "${TO_REF:0:12}"
    set_env_value "$ENV_FILE" TKC_SOURCE_COMMIT "$TO_REF"
    compose_for "$TARGET_DIR" "$TO_REF" up -d --no-build postgres backend gateway
    RELEASE_REF="$TO_REF"
    RELEASE_DIR="$TARGET_DIR"
    verify_release_runtime "$TARGET_DIR"
    ln -s "$TARGET_DIR" "$INSTALL_ROOT/.current.new"
    mv -Tf -- "$INSTALL_ROOT/.current.new" "$INSTALL_ROOT/current"
    ok 'Rollback de aplicação concluído; schema não sofreu downgrade.'
    ;;
esac
