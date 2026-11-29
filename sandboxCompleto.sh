#!/usr/bin/env bash
# TeamKitCollection — laboratório completo de desenvolvimento e testes.
#
# Uso local ou por bootstrap remoto:
#   curl -fsSL <URL-DESTE-SCRIPT> | bash -s -- bootstrap
#   bash sandboxCompleto.sh [bootstrap|start|test|status|logs|stop|reset|help] [agt003|agt004|all]
#
# O script cria dois projetos Docker Compose independentes:
#   tkc-agt003: backend + PostgreSQL, porta HTTP 8003
#   tkc-agt004: backend + PostgreSQL, porta HTTP 8004
#
# O código do projeto é preservado. O reset remove somente os dois projetos,
# volumes e diretório de estado pertencentes ao laboratório TeamKitCollection.
set -Eeuo pipefail

SCRIPT_VERSION="2026.11.29.7"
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
ROOTLESS_USERS=(agt-003 agt-004)
ROOTLESS_IMAGE="hello-world@sha256:d1a8d0a4eeb63aff09f5f34d4d80505e0ba81905f36158cc3970d8e07179e59e"
ROOTLESS_SETUP="/usr/share/docker.io/contrib/dockerd-rootless-setuptool.sh"
ROOTLESS_PATH="/usr/share/docker.io/contrib:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin"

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
  bootstrap  prepara o laboratório selecionado e executa os testes
  start      cria/inicia o laboratório selecionado e aguarda a API saudável
  test       executa health, falha sintética 503 e recuperação 200
  status     mostra daemon rootless, containers e health do laboratório
  logs       mostra logs recentes do laboratório selecionado
  stop       para apenas os containers do laboratório selecionado
  reset      remove apenas o laboratório selecionado (confirmação)
  help       mostra esta ajuda

Alvo opcional (padrão: all):
  agt003     opera somente o daemon/socket e o Compose do AGT-003
  agt004     opera somente o daemon/socket e o Compose do AGT-004
  all        opera os dois laboratórios independentes

Variáveis opcionais:
  TKC_REPO_URL, TKC_REPO_REF, TKC_BASE_DIR, TKC_REPO_DIR, TKC_LAB_DIR
  TKC_AUTO_INSTALL=0  não instala Docker automaticamente
  TKC_AGT003_PORT=8003 TKC_AGT004_PORT=8004

Exemplo de recuperação em uma máquina nova:
  curl -fsSL https://raw.githubusercontent.com/edinhogrubert/TeamKitCollection/main/sandboxCompleto.sh | bash -s -- bootstrap all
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
    local packages=(docker.io docker-compose-v2 uidmap dbus-user-session slirp4netns fuse-overlayfs git curl ca-certificates openssl)
    if apt-cache show docker-compose-v2 >/dev/null 2>&1; then
        packages+=(docker-compose-v2)
    elif apt-cache show docker-compose-plugin >/dev/null 2>&1; then
        packages+=(docker-compose-plugin)
    else
        die 'Nenhum pacote Docker Compose v2 disponível nos repositórios configurados.'
    fi
    run_as_root env DEBIAN_FRONTEND=noninteractive apt-get install -y "${packages[@]}"
    info 'Pacotes Docker instalados; o bootstrap usará somente os daemons rootless dos laboratórios.'
}

run_as_lab_user() {
    local user="$1" uid home
    shift
    uid="$(id -u "$user")"
    home="$(getent passwd "$user" | cut -d: -f6)"
    sudo -n -u "$user" env \
        HOME="$home" USER="$user" LOGNAME="$user" \
        XDG_RUNTIME_DIR="/run/user/$uid" \
        DBUS_SESSION_BUS_ADDRESS="unix:path=/run/user/$uid/bus" \
        PATH="$ROOTLESS_PATH" "$@"
}

rootless_docker() {
    local user="$1" uid
    shift
    uid="$(id -u "$user")"
    run_as_lab_user "$user" env -u DOCKER_CONTEXT -u DOCKER_TLS_VERIFY \
        "DOCKER_HOST=unix:///run/user/$uid/docker.sock" docker "$@"
}

rootless_ready() {
    local user="$1" uid security data_root
    uid="$(id -u "$user")"
    run_as_lab_user "$user" test -S "/run/user/$uid/docker.sock" || return 1
    security="$(rootless_docker "$user" info --format '{{json .SecurityOptions}}' 2>/dev/null || true)"
    data_root="$(rootless_docker "$user" info --format '{{.DockerRootDir}}' 2>/dev/null || true)"
    [[ "$security" == *'"name=rootless"'* ]] && [[ "$data_root" == "/home/$user/"* ]]
}

ensure_lab_user() {
    local user="$1" label="$2" start="$3" uid
    if ! getent passwd "$user" >/dev/null 2>&1; then
        run_as_root useradd --create-home --shell /bin/bash --comment "$label" "$user"
    fi
    uid="$(id -u "$user")"
    [[ "$uid" -ge 1000 ]] || die "Usuário de laboratório inesperadamente privilegiado: $user"
    id -nG "$user" | tr ' ' '\n' | grep -Eq '^(sudo|docker|root)$' &&
        die "Usuário de laboratório pertence a grupo privilegiado: $user"
    if ! awk -F: -v name="$user" '$1 == name && $3 >= 65536 { ok=1 } END { exit !ok }' /etc/subuid 2>/dev/null; then
        run_as_root usermod --add-subuids "$start-$((start + 65535))" "$user"
    fi
    if ! awk -F: -v name="$user" '$1 == name && $3 >= 65536 { ok=1 } END { exit !ok }' /etc/subgid 2>/dev/null; then
        run_as_root usermod --add-subgids "$start-$((start + 65535))" "$user"
    fi
    run_as_root loginctl enable-linger "$user"
    run_as_root systemctl start "user@$uid.service"
    [[ -S "/run/user/$uid/bus" ]] || die "Bus de usuário não disponível para $user"
}

rootless_smoke_one() {
    local user="$1" label="$2" name cid spec wait_code output
    if ! rootless_ready "$user"; then
        if [[ -x "$ROOTLESS_SETUP" ]]; then
            run_as_lab_user "$user" env PATH="$ROOTLESS_PATH" "$ROOTLESS_SETUP" --force install >/dev/null 2>&1 || true
        fi
        run_as_lab_user "$user" systemctl --user enable --now docker.service >/dev/null 2>&1 || true
    fi
    for _ in {1..30}; do rootless_ready "$user" && break; sleep 1; done
    rootless_ready "$user" || die "$label: daemon Docker rootless não ficou disponível"

    if ! rootless_docker "$user" image inspect "$ROOTLESS_IMAGE" >/dev/null 2>&1; then
        info "$label: baixando hello-world fixado por digest para o teste rootless"
        rootless_docker "$user" image pull --platform linux/amd64 "$ROOTLESS_IMAGE" >/dev/null
    fi
    name="tkc-${user}-smoke-$(date +%s)-$$"
    cid="$(rootless_docker "$user" container create --pull=never --platform linux/amd64 \
        --name "$name" --network none --read-only --cap-drop ALL \
        --security-opt no-new-privileges --user 65534:65534 \
        --memory 128m --cpus 0.5 --pids-limit "$PIDS_LIMIT" "$ROOTLESS_IMAGE")" ||
        die "$label: falha ao criar contêiner rootless"
    spec="$(rootless_docker "$user" container inspect -f \
        '{{.HostConfig.NetworkMode}}|{{.HostConfig.ReadonlyRootfs}}|{{.Config.User}}|{{.HostConfig.Memory}}|{{.HostConfig.NanoCpus}}|{{.HostConfig.PidsLimit}}|{{json .HostConfig.CapDrop}}' "$cid")"
    [[ "$spec" == 'none|true|65534:65534|134217728|500000000|128|["ALL"]' ]] || {
        rootless_docker "$user" container rm -f "$cid" >/dev/null 2>&1 || true
        die "$label: configuração de isolamento/limites não conferiu: $spec"
    }
    rootless_docker "$user" container start "$cid" >/dev/null
    wait_code="$(rootless_docker "$user" container wait "$cid")"
    output="$(rootless_docker "$user" container logs "$cid" 2>/dev/null || true)"
    rootless_docker "$user" container rm "$cid" >/dev/null
    if [[ "$wait_code" != 0 || "$output" != *'Hello from Docker!'* ]] ||
       rootless_docker "$user" container inspect "$cid" >/dev/null 2>&1; then
        die "$label: teste rootless ou limpeza falhou"
    fi
    ok "$label: Docker rootless, socket próprio, limites, contêiner descartável e limpeza comprovados"
}

selected_agents() {
    case "${1:-all}" in
        all) printf '%s\n' agt003 agt004 ;;
        agt003|agt004) printf '%s\n' "$1" ;;
        *) die "Agente inválido: $1 (use agt003, agt004 ou all)" ;;
    esac
}

rootless_user_for_agent() {
    case "$1" in
        agt003) printf '%s' agt-003 ;;
        agt004) printf '%s' agt-004 ;;
        *) die "Agente inválido: $1" ;;
    esac
}

rootless_home() { getent passwd "$1" | cut -d: -f6; }
rootless_repo() { printf '%s/TeamKitCollection' "$(rootless_home "$1")"; }
rootless_lab_dir() { printf '%s/.local/share/teamkitcollection-lab' "$(rootless_home "$1")"; }

rootless_compose_call() {
    local user="$1" agent="$2" dir project
    shift 2
    dir="$(rootless_lab_dir "$user")"
    project="${PROJECT_PREFIX}-${agent}-rootless"
    run_as_lab_user "$user" env -u DOCKER_CONTEXT -u DOCKER_TLS_VERIFY \
        "DOCKER_HOST=unix:///run/user/$(id -u "$user")/docker.sock" \
        docker compose --project-name "$project" --file "$dir/compose.yml" \
        --env-file "$dir/.env" "$@"
}

rootless_prepare_repo() {
    local user="$1" repo
    repo="$(rootless_repo "$user")"
    if run_as_lab_user "$user" test -f "$repo/src/backend/main.py" &&
       run_as_lab_user "$user" test -f "$repo/infra/docker/Dockerfile.backend"; then
        return 0
    fi
    run_as_lab_user "$user" test ! -e "$repo" ||
        die "Caminho do clone rootless não parece TeamKitCollection: $repo"
    info "Clonando TeamKitCollection para $user ($REPO_REF)"
    run_as_lab_user "$user" git clone --depth 1 --branch "$REPO_REF" -- "$REPO_URL" "$repo"
}

rootless_write_env() {
    local user="$1" agent="$2" dir password
    dir="$(rootless_lab_dir "$user")"
    run_as_lab_user "$user" mkdir -p "$dir"
    if run_as_lab_user "$user" test -f "$dir/.env"; then
        return 0
    fi
    password="$(openssl rand -hex 32)"
    printf 'POSTGRES_USER=tkc_app\nPOSTGRES_DB=teamkitcollection\nPOSTGRES_PASSWORD=%s\nPOSTGRES_HOST=tkc-%s-rootless-postgres-1\nPOSTGRES_PORT=5432\n' \
        "$password" "$agent" | run_as_lab_user "$user" tee "$dir/.env" >/dev/null
    unset password
    run_as_lab_user "$user" chmod 600 "$dir/.env"
}

rootless_write_compose() {
    local user="$1" agent="$2" port="${PORTS[$agent]}" dir repo yaml
    dir="$(rootless_lab_dir "$user")"
    repo="$(rootless_repo "$user")"
    yaml="$(cat <<YAML
services:
  postgres:
    image: postgres:16-alpine
    restart: unless-stopped
    env_file:
      - ./.env
    volumes:
      - tkc-${agent}-rootless-pg-data:/var/lib/postgresql/data
    networks:
      tkc-${agent}-rootless-net:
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
      context: ${repo}
      dockerfile: infra/docker/Dockerfile.backend
    image: tkc/${agent}-backend:rootless-lab
    restart: unless-stopped
    env_file:
      - ./.env
    environment:
      POSTGRES_HOST: tkc-${agent}-rootless-postgres-1
      POSTGRES_PORT: "5432"
    depends_on:
      postgres:
        condition: service_healthy
    ports:
      - "127.0.0.1:${port}:8000"
    networks:
      - tkc-${agent}-rootless-net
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
  tkc-${agent}-rootless-net:
    name: tkc-${agent}-rootless-net

volumes:
  tkc-${agent}-rootless-pg-data:
    name: tkc-${agent}-rootless-pg-data
YAML
    )"
    printf '%s\n' "$yaml" | run_as_lab_user "$user" tee "$dir/compose.yml" >/dev/null
    run_as_lab_user "$user" chmod 600 "$dir/compose.yml"
    rootless_compose_call "$user" "$agent" config --quiet
}

rootless_prepare_one() {
    local user="$1" agent="$2"
    rootless_prepare_repo "$user"
    rootless_write_env "$user" "$agent"
    rootless_write_compose "$user" "$agent"
}

rootless_start_one() {
    local user="$1" agent="$2"
    info "Subindo ${LABELS[$agent]} no daemon rootless de $user..."
    mkdir -p "$LAB_DIR/$agent"
    rootless_prepare_one "$user" "$agent"
    rootless_compose_call "$user" "$agent" up -d --build
    wait_health "$agent" 200 || die "${LABELS[$agent]} rootless não ficou saudável."
    ok "${LABELS[$agent]} rootless saudável em http://127.0.0.1:${PORTS[$agent]}/health"
}

rootless_fault_one() {
    local user="$1" agent="$2" net="tkc-${agent}-rootless-net" pg="tkc-${agent}-rootless-postgres-1" body code
    body="${LAB_DIR}/${agent}/rootless-fault.json"
    wait_health "$agent" 200 || die "${LABELS[$agent]} rootless não estava saudável antes do teste."
    info "${LABELS[$agent]}: desconectando somente o PostgreSQL da rede rootless própria."
    rootless_docker "$user" network disconnect "$net" "$pg"
    if ! wait_health "$agent" 503; then
        rootless_docker "$user" network connect "$net" "$pg" >/dev/null 2>&1 || true
        die "${LABELS[$agent]} rootless não produziu HTTP 503."
    fi
    code="$(http_code "${PORTS[$agent]}" "$body")"
    grep -q 'DB_UNAVAILABLE' "$body" || {
        rootless_docker "$user" network connect "$net" "$pg" >/dev/null 2>&1 || true
        die "${LABELS[$agent]} rootless respondeu 503 sem DB_UNAVAILABLE."
    }
    ok "${LABELS[$agent]} rootless falha: HTTP ${code}, DB_UNAVAILABLE."
    rootless_docker "$user" network connect "$net" "$pg"
    wait_health "$agent" 200 || die "${LABELS[$agent]} rootless não recuperou HTTP 200."
    ok "${LABELS[$agent]} rootless recuperação: HTTP 200 com database up."
}

rootless_app_test_all() {
    rootless_app_test_target all
}

rootless_app_test_target() {
    local target="${1:-all}" user agent
    for agent in $(selected_agents "$target"); do
        user="$(rootless_user_for_agent "$agent")"
        rootless_start_one "$user" "$agent"
        rootless_fault_one "$user" "$agent"
    done
    ok "Teste integrado rootless concluído para o alvo $target: health 200, falha 503 e recuperação 200."
}

rootless_start_all() {
    rootless_start_target all
    ok "Laboratório(s) rootless do alvo all estão em execução."
}

rootless_start_target() {
    local target="${1:-all}" agent user
    for agent in $(selected_agents "$target"); do
        user="$(rootless_user_for_agent "$agent")"
        rootless_start_one "$user" "$agent"
    done
}

ensure_rootless_labs() {
    local target="${1:-all}" agent user need_sudo=0
    command -v loginctl >/dev/null 2>&1 || die 'loginctl não está disponível para os daemons rootless.'
    command -v systemctl >/dev/null 2>&1 || die 'systemctl não está disponível para os daemons rootless.'
    command -v sudo >/dev/null 2>&1 || die 'sudo não está disponível para preparar os laboratórios rootless.'
    for agent in $(selected_agents "$target"); do
        user="$(rootless_user_for_agent "$agent")"
        if ! getent passwd "$user" >/dev/null 2>&1 || ! rootless_ready "$user"; then
            need_sudo=1
        fi
    done
    if (( ! need_sudo )); then
        for agent in $(selected_agents "$target"); do
            user="$(rootless_user_for_agent "$agent")"
            rootless_smoke_one "$user" "${LABELS[$agent]}"
        done
        return 0
    fi
    prepare_sudo
    if ! command -v dockerd-rootless.sh >/dev/null 2>&1 && [[ ! -x "$ROOTLESS_SETUP" ]]; then
        [[ "$AUTO_INSTALL" == 1 ]] || die 'Ferramentas Docker rootless ausentes e TKC_AUTO_INSTALL=0.'
        install_docker_debian
    fi
    for agent in $(selected_agents "$target"); do
        user="$(rootless_user_for_agent "$agent")"
        case "$agent" in
            agt003) ensure_lab_user "$user" 'agt-003 Codex Lab' 165536 ;;
            agt004) ensure_lab_user "$user" 'agt-004 Antigravity Lab' 231072 ;;
        esac
        rootless_smoke_one "$user" "${LABELS[$agent]}"
    done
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
    local target="${1:-all}"
    ensure_rootless_labs "$target"
    rootless_app_test_target "$target"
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

rootless_status_one() {
    local agent="$1" user uid dir body code security data_root
    user="$(rootless_user_for_agent "$agent")"
    uid="$(id -u "$user")"
    dir="$(rootless_lab_dir "$user")"
    printf '\n=== %s (%s, UID %s) ===\n' "${LABELS[$agent]}" "$user" "$uid"
    if ! rootless_ready "$user"; then
        printf 'rootless: indisponível (socket /run/user/%s/docker.sock)\n' "$uid"
        return 0
    fi
    security="$(rootless_docker "$user" info --format '{{json .SecurityOptions}}' 2>/dev/null || true)"
    data_root="$(rootless_docker "$user" info --format '{{.DockerRootDir}}' 2>/dev/null || true)"
    printf 'socket: /run/user/%s/docker.sock\n' "$uid"
    printf 'server: '; rootless_docker "$user" version --format '{{.Server.Version}}' 2>/dev/null || true
    printf 'security: %s\n' "$security"
    printf 'data-root: %s\n' "$data_root"
    if run_as_lab_user "$user" test -f "$dir/compose.yml"; then
        rootless_compose_call "$user" "$agent" ps || true
        body="${LAB_DIR}/${agent}/status-rootless.json"
        mkdir -p "$LAB_DIR/$agent"
        code="$(http_code "${PORTS[$agent]}" "$body")"
        printf 'health: HTTP %s\n' "${code:-000}"
    else
        printf 'compose: não preparado\n'
    fi
}

rootless_status_target() {
    local target="${1:-all}" agent
    printf 'TeamKitCollection rootless lab %s (alvo %s)\n' "$SCRIPT_VERSION" "$target"
    for agent in $(selected_agents "$target"); do
        rootless_status_one "$agent"
    done
}

rootless_logs_target() {
    local target="${1:-all}" agent user dir
    for agent in $(selected_agents "$target"); do
        user="$(rootless_user_for_agent "$agent")"
        dir="$(rootless_lab_dir "$user")"
        run_as_lab_user "$user" test -f "$dir/compose.yml" || continue
        printf '\n===== %s (%s) =====\n' "${LABELS[$agent]}" "$user"
        rootless_compose_call "$user" "$agent" logs --tail 100 || true
    done
}

rootless_stop_target() {
    local target="${1:-all}" agent user dir
    for agent in $(selected_agents "$target"); do
        user="$(rootless_user_for_agent "$agent")"
        dir="$(rootless_lab_dir "$user")"
        run_as_lab_user "$user" test -f "$dir/compose.yml" || continue
        rootless_compose_call "$user" "$agent" stop || true
        ok "${LABELS[$agent]} rootless parado; volumes preservados."
    done
}

rootless_reset_target() {
    local target="${1:-all}" agent user dir answer
    printf 'Isto removerá somente containers, redes, volumes e estado rootless do alvo %s.\n' "$target"
    printf 'Os clones de código não serão removidos. Digite APAGAR-TKC para confirmar: '
    read -r answer || answer=''
    [[ "$answer" == APAGAR-TKC ]] || { info 'Reset cancelado.'; return 0; }
    for agent in $(selected_agents "$target"); do
        user="$(rootless_user_for_agent "$agent")"
        dir="$(rootless_lab_dir "$user")"
        run_as_lab_user "$user" test -f "$dir/compose.yml" || continue
        rootless_compose_call "$user" "$agent" down --remove-orphans --volumes || true
        run_as_lab_user "$user" rm -rf -- "$dir"
        ok "${LABELS[$agent]} rootless removido; clone preservado em $(rootless_repo "$user")."
    done
}

main() {
    local action="${1:-bootstrap}" target="${2:-all}"
    [[ $# -le 2 ]] || die 'Use: comando [agt003|agt004|all].'
    case "$action" in
        bootstrap) test_all "$target" ;;
        start) ensure_rootless_labs "$target"; rootless_start_target "$target" ;;
        test) test_all "$target" ;;
        status) rootless_status_target "$target" ;;
        logs) rootless_logs_target "$target" ;;
        stop) rootless_stop_target "$target" ;;
        reset) rootless_reset_target "$target" ;;
        help|-h|--help) usage ;;
        *) usage >&2; exit 2 ;;
    esac
}

main "$@"
