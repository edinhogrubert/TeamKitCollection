#!/usr/bin/env bash
# TeamKitCollection — laboratório completo de desenvolvimento e testes.
#
# Uso local ou por bootstrap remoto:
#   curl -fsSL <URL-DESTE-SCRIPT> | bash -s -- bootstrap
#   bash sandboxCompleto.sh [bootstrap|start|test|status|logs|stop|reset|help]
#
# O script cria dois projetos Docker Compose independentes:
#   tkc-agt003: backend + PostgreSQL, porta HTTP 8003
#   tkc-agt004: backend + PostgreSQL, porta HTTP 8004
#
# O código do projeto é preservado. O reset remove somente os dois projetos,
# volumes e diretório de estado pertencentes ao laboratório TeamKitCollection.
set -Eeuo pipefail

SCRIPT_VERSION="2026.11.29.5"
REPO_URL="${TKC_REPO_URL:-https://github.com/edinhogrubert/TeamKitCollection.git}"
REPO_REF="${TKC_REPO_REF:-main}"
BASE_DIR="${TKC_BASE_DIR:-${HOME}/TeamKitCollection}"
REPO_DIR="${TKC_REPO_DIR:-${BASE_DIR}/TeamKitCollection}"
LAB_DIR="${TKC_LAB_DIR:-${HOME}/.local/share/teamkitcollection-lab}"
AUTO_INSTALL="${TKC_AUTO_INSTALL:-1}"
PROJECT_PREFIX="tkc"
PIDS_LIMIT="128"

AGENTS=(agt003 agt004)
declare -A PORTS=( [agt003]="${TKC_AGT003_PORT:-8003}" [agt004]="${TKC_AGT004_PORT:-8004}" )
declare -A LABELS=( [agt003]="AGT-003" [agt004]="AGT-004" )

DOCKER=(docker)
QUIET=0
SUDO_KEEPALIVE_PID=""

info() { (( QUIET )) || printf '[INFO] %s\n' "$*"; }
ok() { printf '[OK] %s\n' "$*"; }
warn() { printf '[AVISO] %s\n' "$*" >&2; }
die() { printf '[BLOQUEADO] %s\n' "$*" >&2; exit 1; }

cleanup() {
    if [[ -n "$SUDO_KEEPALIVE_PID" ]]; then
        kill "$SUDO_KEEPALIVE_PID" >/dev/null 2>&1 || true
    fi
}
trap cleanup EXIT

usage() {
    cat <<'USAGE'
TeamKitCollection — laboratório Docker Compose

Comandos:
  bootstrap  prepara Docker, repositório, os dois ambientes e executa testes
  start      cria/inicia os ambientes e aguarda a API saudável
  test       executa health, falha sintética 503 e recuperação 200
  status     mostra versões, containers, redes, volumes e health
  logs       mostra logs recentes dos dois ambientes
  stop       para apenas os containers do laboratório
  reset      remove containers, redes, volumes e estado do laboratório (confirmação)
  help       mostra esta ajuda

Variáveis opcionais:
  TKC_REPO_URL, TKC_REPO_REF, TKC_BASE_DIR, TKC_REPO_DIR, TKC_LAB_DIR
  TKC_AUTO_INSTALL=0  não instala Docker automaticamente
  TKC_AGT003_PORT=8003 TKC_AGT004_PORT=8004

Exemplo de recuperação em uma máquina nova:
  curl -fsSL https://raw.githubusercontent.com/edinhogrubert/TeamKitCollection/main/sandboxCompleto.sh | bash -s -- bootstrap
USAGE
}

is_root() { [[ ${EUID:-$(id -u)} -eq 0 ]]; }

run_as_root() {
    if is_root; then
        "$@"
    else
        command -v sudo >/dev/null 2>&1 || die 'sudo não está disponível para preparar o Docker.'
        sudo -n "$@"
    fi
}

docker_call() { "${DOCKER[@]}" "$@"; }

compose_call() {
    local agent="$1"
    shift
    local project="${PROJECT_PREFIX}-${agent}"
    local compose_file="${LAB_DIR}/${agent}/compose.yml"
    local env_file="${LAB_DIR}/${agent}/.env"
    docker_call compose --project-name "$project" --file "$compose_file" --env-file "$env_file" "$@"
}

has_compose() { docker compose version >/dev/null 2>&1; }

select_docker() {
    command -v docker >/dev/null 2>&1 || return 1
    if docker info >/dev/null 2>&1 && has_compose; then
        DOCKER=(docker)
        return 0
    fi
    if command -v sudo >/dev/null 2>&1 && sudo -n docker info >/dev/null 2>&1 && sudo -n docker compose version >/dev/null 2>&1; then
        DOCKER=(sudo -n docker)
        return 0
    fi
    return 1
}

prepare_sudo() {
    is_root && return 0
    command -v sudo >/dev/null 2>&1 || die 'sudo não está disponível para operar o Docker do host.'
    if [[ -r /dev/tty ]]; then
        sudo -v </dev/tty || die 'Autenticação sudo não foi concluída.'
    else
        sudo -n -v >/dev/null 2>&1 || die 'Execute o bootstrap em um terminal para autenticar sudo.'
    fi
    if [[ -z "$SUDO_KEEPALIVE_PID" ]]; then
        (
            while sleep 45; do
                sudo -n -v >/dev/null 2>&1 || exit 0
            done
        ) &
        SUDO_KEEPALIVE_PID=$!
    fi
}

install_docker_debian() {
    [[ -r /etc/os-release ]] || die 'SO não possui /etc/os-release; instale Docker manualmente ou use Ubuntu/Debian.'
    # shellcheck disable=SC1091
    . /etc/os-release
    [[ "${ID:-}" == ubuntu || "${ID_LIKE:-}" == *debian* ]] ||
        die "Instalação automática suportada apenas em Ubuntu/Debian (detectado ${ID:-desconhecido})."
    command -v apt-get >/dev/null 2>&1 || die 'apt-get não disponível.'
    is_root || command -v sudo >/dev/null 2>&1 || die 'sudo necessário para instalar Docker.'

    info 'Docker/Compose não estão acessíveis; preparando pacotes do sistema.'
    run_as_root apt-get update
    local packages=(docker.io git curl ca-certificates openssl)
    if apt-cache show docker-compose-v2 >/dev/null 2>&1; then
        packages+=(docker-compose-v2)
    elif apt-cache show docker-compose-plugin >/dev/null 2>&1; then
        packages+=(docker-compose-plugin)
    else
        die 'Nenhum pacote Docker Compose v2 disponível nos repositórios configurados.'
    fi
    run_as_root env DEBIAN_FRONTEND=noninteractive apt-get install -y "${packages[@]}"
    run_as_root systemctl enable --now docker
}

ensure_docker() {
    if ! select_docker; then
        prepare_sudo
    fi
    if ! select_docker; then
        [[ "$AUTO_INSTALL" == 1 ]] || die 'Docker Engine/Compose não acessíveis e TKC_AUTO_INSTALL=0.'
        install_docker_debian
        select_docker || die 'Docker foi instalado, mas o Engine ou Compose ainda não responde.'
    fi
    info "Docker: $(docker_call version --format '{{.Client.Version}}' 2>/dev/null || docker_call --version)"
    info "Compose: $(docker_call compose version --short 2>/dev/null || docker_call compose version)"
    info "Daemon: $(docker_call version --format '{{.Server.Version}}')"
}

ensure_repo() {
    if [[ -f "${REPO_DIR}/src/backend/main.py" && -f "${REPO_DIR}/infra/docker/Dockerfile.backend" ]]; then
        ok "Repositório encontrado: ${REPO_DIR}"
        return 0
    fi
    command -v git >/dev/null 2>&1 || die 'Git não está disponível para obter o repositório.'
    mkdir -p "$(dirname "$REPO_DIR")"
    [[ ! -e "$REPO_DIR" ]] || die "Caminho existe, mas não parece ser TeamKitCollection: $REPO_DIR"
    info "Clonando TeamKitCollection ($REPO_REF) em $REPO_DIR"
    git clone --depth 1 --branch "$REPO_REF" -- "$REPO_URL" "$REPO_DIR"
    [[ -f "${REPO_DIR}/src/backend/main.py" ]] || die 'Clone concluído sem o backend esperado.'
}

write_secret_env() {
    local agent="$1" dir="$LAB_DIR/$1" env_file="$LAB_DIR/$1/.env"
    mkdir -p "$dir"
    chmod 700 "$dir"
    if [[ -f "$env_file" ]]; then
        chmod 600 "$env_file"
        return 0
    fi
    command -v openssl >/dev/null 2>&1 || die 'openssl é necessário para gerar credenciais locais.'
    local password
    password="$(openssl rand -hex 32)"
    umask 077
    {
        printf 'POSTGRES_USER=tkc_app\n'
        printf 'POSTGRES_DB=teamkitcollection\n'
        printf 'POSTGRES_PASSWORD=%s\n' "$password"
        printf 'POSTGRES_HOST=postgres\n'
        printf 'POSTGRES_PORT=5432\n'
    } > "$env_file"
    unset password
    chmod 600 "$env_file"
}

write_compose() {
    local agent="$1" port="${PORTS[$1]}" dir="$LAB_DIR/$1"
    mkdir -p "$dir"
    cat >"$dir/compose.yml" <<YAML
services:
  postgres:
    image: postgres:16-alpine
    restart: unless-stopped
    env_file:
      - ./.env
    volumes:
      - tkc-${agent}-pg-data:/var/lib/postgresql/data
    # container_name elimina o alias de serviço implícito; declare-o explicitamente.
    # O backend usa POSTGRES_HOST=postgres.
    networks:
      tkc-${agent}-net:
        aliases:
          - postgres
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U tkc_app -d teamkitcollection"]
      interval: 2s
      timeout: 3s
      retries: 30
    mem_limit: 1g
    cpus: 2.0
    pids_limit: ${PIDS_LIMIT}
    security_opt:
      - no-new-privileges:true

  backend:
    build:
      context: ${REPO_DIR}
      dockerfile: infra/docker/Dockerfile.backend
    image: tkc/${agent}-backend:lab
    restart: unless-stopped
    env_file:
      - ./.env
    environment:
      POSTGRES_HOST: tkc-${agent}-postgres-1
      POSTGRES_PORT: "5432"
    depends_on:
      postgres:
        condition: service_healthy
    ports:
      - "127.0.0.1:${port}:8000"
    networks:
      - tkc-${agent}-net
    read_only: true
    tmpfs:
      - /tmp:size=64m,mode=1777
    mem_limit: 512m
    cpus: 1.0
    pids_limit: ${PIDS_LIMIT}
    cap_drop:
      - ALL
    security_opt:
      - no-new-privileges:true

networks:
  tkc-${agent}-net:
    name: tkc-${agent}-net

volumes:
  tkc-${agent}-pg-data:
    name: tkc-${agent}-pg-data
YAML
}

prepare_files() {
    mkdir -p "$LAB_DIR"
    chmod 700 "$LAB_DIR"
    local agent
    for agent in "${AGENTS[@]}"; do
        write_secret_env "$agent"
        write_compose "$agent"
        compose_call "$agent" config --quiet || die "Compose inválido para $agent."
    done
}

http_code() {
    local port="$1" body_file="$2"
    curl --silent --show-error --max-time 5 --output "$body_file" --write-out '%{http_code}' "http://127.0.0.1:${port}/health" 2>/dev/null || printf '000'
}

wait_health() {
    local agent="$1" expected="$2" port="${PORTS[$1]}" body code attempt
    body="${LAB_DIR}/${agent}/health.json"
    for attempt in {1..45}; do
        code="$(http_code "$port" "$body")"
        if [[ "$code" == "$expected" ]]; then
            if [[ "$expected" == 200 ]] && grep -q '"database":"up"' "$body"; then
                return 0
            elif [[ "$expected" != 200 ]]; then
                return 0
            fi
        fi
        sleep 2
    done
    warn "$agent: esperado HTTP $expected, obtido ${code:-000}"
    return 1
}

prepare_legacy_migration() {
    local agent="$1" project="${PROJECT_PREFIX}-${1}" service legacy label
    legacy=0
    for service in postgres backend; do
        if docker_call container inspect "tkc-${agent}-${service}" >/dev/null 2>&1; then
            label="$(docker_call container inspect -f '{{ index .Config.Labels "com.docker.compose.project" }}' "tkc-${agent}-${service}" 2>/dev/null || true)"
            [[ "$label" == "$project" ]] || die "Container legado tkc-${agent}-${service} não pertence ao laboratório $project."
            legacy=1
        fi
    done
    if (( legacy )); then
        info "Migrando containers nomeados antigos de ${LABELS[$agent]} (volumes preservados)..."
        compose_call "$agent" down --remove-orphans
    fi
}

start_one() {
    local agent="$1"
    info "Subindo ${LABELS[$agent]} (backend + PostgreSQL)..."
    prepare_legacy_migration "$agent"
    compose_call "$agent" up -d --build
    wait_health "$agent" 200 || {
        compose_call "$agent" logs --tail 80 >&2 || true
        die "${LABELS[$agent]} não ficou saudável."
    }
    ok "${LABELS[$agent]} saudável em http://127.0.0.1:${PORTS[$agent]}/health"
}

start_all() {
    ensure_docker
    ensure_repo
    prepare_files
    local agent
    for agent in "${AGENTS[@]}"; do start_one "$agent"; done
    ok 'Os dois ambientes estão em execução.'
}

test_fault_one() {
    local agent="$1" net="tkc-${1}-net" pg="${PROJECT_PREFIX}-${1}-postgres-1" body code
    body="${LAB_DIR}/${agent}/fault.json"
    wait_health "$agent" 200 || die "${LABELS[$agent]} não estava saudável antes do teste."
    info "${LABELS[$agent]}: desconectando somente o PostgreSQL da rede do próprio laboratório."
    docker_call network disconnect "$net" "$pg"
    if ! wait_health "$agent" 503; then
        docker_call network connect "$net" "$pg" >/dev/null 2>&1 || true
        die "${LABELS[$agent]} não produziu HTTP 503 durante a falha sintética."
    fi
    code="$(http_code "${PORTS[$agent]}" "$body")"
    grep -q 'DB_UNAVAILABLE' "$body" || {
        docker_call network connect "$net" "$pg" >/dev/null 2>&1 || true
        die "${LABELS[$agent]} respondeu 503 sem DB_UNAVAILABLE."
    }
    ok "${LABELS[$agent]} falha: HTTP ${code}, DB_UNAVAILABLE."
    docker_call network connect "$net" "$pg"
    wait_health "$agent" 200 || die "${LABELS[$agent]} não recuperou HTTP 200."
    ok "${LABELS[$agent]} recuperação: HTTP 200 com database up."
}

test_all() {
    start_all
    local agent
    for agent in "${AGENTS[@]}"; do test_fault_one "$agent"; done
    ok 'Teste integrado concluído: inicialização, health 200, falha 503 e recuperação 200 nos dois ambientes.'
}

status_one() {
    local agent="$1"
    if [[ -f "$LAB_DIR/$agent/compose.yml" ]]; then
        printf '\n=== %s ===\n' "${LABELS[$agent]}"
        compose_call "$agent" ps || true
        if [[ -f "$LAB_DIR/$agent/.env" ]]; then
            printf 'env: presente (conteúdo oculto; modo %s)\n' "$(stat -c '%a' "$LAB_DIR/$agent/.env" 2>/dev/null || echo '?')"
        fi
        local body="${LAB_DIR}/${agent}/status.json" code
        code="$(http_code "${PORTS[$agent]}" "$body")"
        printf 'health: HTTP %s\n' "${code:-000}"
    else
        printf '%s: não preparado\n' "${LABELS[$agent]}"
    fi
}

status_all() {
    printf 'TeamKitCollection lab bootstrap %s\n' "$SCRIPT_VERSION"
    printf 'repo: %s\n' "$REPO_DIR"
    printf 'lab: %s\n' "$LAB_DIR"
    if select_docker; then
        printf 'docker: '; docker_call version --format '{{.Server.Version}}' 2>/dev/null || true
        printf 'compose: '; docker_call compose version --short 2>/dev/null || true
    else
        printf 'docker: indisponível\n'
    fi
    local agent
    for agent in "${AGENTS[@]}"; do status_one "$agent"; done
}

logs_all() {
    ensure_docker
    local agent
    for agent in "${AGENTS[@]}"; do
        [[ -f "$LAB_DIR/$agent/compose.yml" ]] || continue
        printf '\n===== %s =====\n' "${LABELS[$agent]}"
        compose_call "$agent" logs --tail 100 || true
    done
}

stop_all() {
    ensure_docker
    local agent
    for agent in "${AGENTS[@]}"; do
        [[ -f "$LAB_DIR/$agent/compose.yml" ]] || continue
        compose_call "$agent" stop || true
    done
    ok 'Containers do laboratório parados; volumes preservados.'
}

reset_all() {
    ensure_docker
    [[ -n "$LAB_DIR" && "$LAB_DIR" != "/" && "$LAB_DIR" != "$HOME" && "$LAB_DIR" == */teamkitcollection-lab ]] ||
        die "TKC_LAB_DIR não parece um diretório seguro para reset: $LAB_DIR"
    printf 'Isto removerá somente containers, redes, volumes e estado de tkc-agt003/tkc-agt004.\n'
    printf 'O repositório %s não será removido. Digite APAGAR-TKC para confirmar: ' "$REPO_DIR"
    local answer
    read -r answer || answer=''
    [[ "$answer" == APAGAR-TKC ]] || { info 'Reset cancelado.'; return 0; }
    local agent
    for agent in "${AGENTS[@]}"; do
        [[ -f "$LAB_DIR/$agent/compose.yml" ]] || continue
        compose_call "$agent" down --remove-orphans || true
        docker_call volume rm "tkc-${agent}-pg-data" >/dev/null 2>&1 || true
        docker_call network rm "tkc-${agent}-net" >/dev/null 2>&1 || true
    done
    rm -rf -- "$LAB_DIR"
    ok 'Laboratório TeamKitCollection removido; repositório preservado.'
}

main() {
    local action="${1:-bootstrap}"
    [[ $# -le 1 ]] || die 'Use apenas um comando por execução.'
    case "$action" in
        bootstrap) test_all ;;
        start) start_all ;;
        test) test_all ;;
        status) status_all ;;
        logs) logs_all ;;
        stop) stop_all ;;
        reset) reset_all ;;
        help|-h|--help) usage ;;
        *) usage >&2; exit 2 ;;
    esac
}

main "$@"
