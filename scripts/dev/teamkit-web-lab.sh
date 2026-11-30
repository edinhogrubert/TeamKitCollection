#!/usr/bin/env bash
# TeamKitCollection — inicializador local do frontend da Fase B.
set -Eeuo pipefail

die() { printf '[BLOQUEADO] %s\n' "$*" >&2; exit 1; }
info() { printf '[INFO] %s\n' "$*"; }
ok() { printf '[OK] %s\n' "$*"; }

SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd -P)"
if [[ -n "${TKC_WEB_ROOT:-}" ]]; then
    ROOT_DIR="$(cd -- "$TKC_WEB_ROOT" && pwd -P)"
elif [[ -d "$SCRIPT_DIR/../../src/frontend" ]]; then
    ROOT_DIR="$(cd -- "$SCRIPT_DIR/../.." && pwd -P)"
elif [[ "$(basename -- "$PWD")" == "TeamKitCollection-codex" && -d "$PWD/src/frontend" ]]; then
    ROOT_DIR="$(pwd -P)"
elif [[ -f "$PWD/TeamKitCollection-codex/src/frontend/package-lock.json" ]]; then
    ROOT_DIR="$(cd -- "$PWD/TeamKitCollection-codex" && pwd -P)"
elif [[ -d "$PWD/TeamKitCollection-codex/src/frontend" ]]; then
    ROOT_DIR="$(cd -- "$PWD/TeamKitCollection-codex" && pwd -P)"
else
    die 'Clone AGT-003 não encontrado; execute na raiz TeamKitCollection-codex, no diretório pai com TeamKitCollection-codex/ ou defina TKC_WEB_ROOT.'
fi
FRONTEND_DIR="$ROOT_DIR/src/frontend"
PORT="${TKC_WEB_PORT:-4173}"
STATE_DIR="${TKC_WEB_STATE_DIR:-${XDG_RUNTIME_DIR:-/tmp}/teamkitcollection-web-lab}"
PID_FILE="$STATE_DIR/vite-preview.pid"
LOG_FILE="$STATE_DIR/vite-preview.log"
FRONTEND_SOURCE_FILE="$STATE_DIR/frontend-source.sha"
BACKEND_USER="${TKC_BACKEND_USER:-agt-003}"
BACKEND_UID="${TKC_BACKEND_UID:-1001}"
BACKEND_HOME="${TKC_BACKEND_HOME:-/home/${BACKEND_USER}}"
BACKEND_SOCKET="${TKC_BACKEND_SOCKET:-/run/user/${BACKEND_UID}/docker.sock}"
BACKEND_PORT="${TKC_BACKEND_PORT:-8003}"
BACKEND_PROJECT="${TKC_BACKEND_PROJECT:-tkc-agt003-rootless}"
BACKEND_COMPOSE_FILE="${TKC_BACKEND_COMPOSE_FILE:-${BACKEND_HOME}/.local/share/teamkitcollection-lab/compose.yml}"
BACKEND_IMAGE="${TKC_BACKEND_IMAGE:-tkc/agt003-backend:rootless-lab}"
BACKEND_BUILD_MARKER="$STATE_DIR/backend-source.sha"

[[ -d "$FRONTEND_DIR" ]] || die "Frontend não encontrado: $FRONTEND_DIR"
command -v node >/dev/null 2>&1 || die 'Node.js não está disponível.'
command -v npx >/dev/null 2>&1 || die 'npx não está disponível para selecionar npm 10.9.9.'
command -v curl >/dev/null 2>&1 || die 'curl não está disponível para verificar o serviço local.'

current_npm_major() {
    if ! command -v npm >/dev/null 2>&1; then
        printf '0'
        return
    fi
    npm --version 2>/dev/null | cut -d. -f1
}

run_npm() {
    if [[ "$(current_npm_major)" =~ ^[0-9]+$ ]] && (( $(current_npm_major) >= 10 )); then
        npm "$@"
    else
        npx --yes npm@10.9.9 "$@"
    fi
}

current_source_sha() {
    git -C "$ROOT_DIR" rev-parse HEAD 2>/dev/null || true
}

pid_is_ours() {
    [[ -s "$PID_FILE" ]] || return 1
    local pid cwd cmdline
    pid="$(<"$PID_FILE")"
    [[ "$pid" =~ ^[0-9]+$ ]] || return 1
    kill -0 "$pid" 2>/dev/null || return 1
    cwd="$(readlink -f "/proc/$pid/cwd" 2>/dev/null || true)"
    [[ "$cwd" == "$FRONTEND_DIR" ]] || return 1
    cmdline="$(tr '\0' ' ' <"/proc/$pid/cmdline" 2>/dev/null || true)"
    [[ "$cmdline" == *"$FRONTEND_DIR/node_modules/.bin/vite"* ]] || return 1
    [[ "$cmdline" == *"--port $PORT"* ]]
}

pid_is_alive() {
    pid_is_ours
}

served_version_is_current() {
    local source_sha
    source_sha="$(current_source_sha)"
    [[ -n "$source_sha" && -s "$FRONTEND_SOURCE_FILE" ]] || return 1
    [[ "$(<"$FRONTEND_SOURCE_FILE")" == "$source_sha" ]]
}

http_status() {
    curl --silent --show-error --max-time 5 --output /dev/null --write-out '%{http_code}' "http://127.0.0.1:${PORT}/"
}

backend_docker() {
    sudo -n -u "$BACKEND_USER" env \
        HOME="$BACKEND_HOME" \
        XDG_RUNTIME_DIR="/run/user/$BACKEND_UID" \
        DOCKER_HOST="unix://$BACKEND_SOCKET" \
        docker "$@"
}

backend_health_status() {
    curl --silent --show-error --max-time 5 --output /dev/null --write-out '%{http_code}' \
        "http://127.0.0.1:${BACKEND_PORT}/health"
}

backend_wait_health() {
    local code
    for _ in {1..30}; do
        code="$(backend_health_status 2>/dev/null || true)"
        [[ "$code" == 200 ]] && return 0
        sleep 1
    done
    return 1
}

ensure_backend_image() {
    command -v sudo >/dev/null 2>&1 || die 'sudo não está disponível para acessar o daemon rootless AGT-003.'
    sudo -n -u "$BACKEND_USER" test -f "$BACKEND_COMPOSE_FILE" ||
        die "Compose rootless do AGT-003 não encontrado: $BACKEND_COMPOSE_FILE"
    backend_docker info >/dev/null 2>&1 || die "Daemon rootless AGT-003 indisponível em $BACKEND_SOCKET"
    local source_sha current_image
    source_sha="$(git -C "$ROOT_DIR" rev-parse HEAD 2>/dev/null || true)"
    current_image="$(backend_docker image inspect --format '{{.Id}}' "$BACKEND_IMAGE" 2>/dev/null || true)"
    if [[ -n "$source_sha" && -n "$current_image" && -f "$BACKEND_BUILD_MARKER" ]] &&
        [[ "$(<"$BACKEND_BUILD_MARKER")" == "$source_sha" ]]; then
        return 0
    fi
    info "Construindo backend $BACKEND_IMAGE no daemon rootless AGT-003..."
    backend_docker build --file "$ROOT_DIR/infra/docker/Dockerfile.backend" \
        --tag "$BACKEND_IMAGE" "$ROOT_DIR"
    if [[ -n "$source_sha" ]]; then
        printf '%s\n' "$source_sha" > "$BACKEND_BUILD_MARKER"
    fi
}

backend_start() {
    ensure_backend_image
    backend_docker compose --project-name "$BACKEND_PROJECT" \
        --file "$BACKEND_COMPOSE_FILE" up -d --force-recreate --no-build --no-deps backend
    backend_wait_health || die "Backend AGT-003 não respondeu HTTP 200 em 127.0.0.1:${BACKEND_PORT}."
    ok "Backend AGT-003 ativo em http://127.0.0.1:${BACKEND_PORT}/health"
}

backend_status() {
    local code status
    if ! backend_docker info >/dev/null 2>&1; then
        printf 'backend=status-unavailable socket=%s\n' "$BACKEND_SOCKET"
        return 1
    fi
    status="$(backend_docker inspect -f '{{.State.Status}}' tkc-agt003-rootless-backend-1 2>/dev/null || true)"
    code="$(backend_health_status 2>/dev/null || true)"
    printf 'backend=%s url=http://127.0.0.1:%s/health http=%s socket=%s\n' \
        "${status:-stopped}" "$BACKEND_PORT" "${code:-000}" "$BACKEND_SOCKET"
    [[ "$status" == running && "$code" == 200 ]]
}

backend_stop() {
    if backend_docker info >/dev/null 2>&1 && sudo -n -u "$BACKEND_USER" test -f "$BACKEND_COMPOSE_FILE"; then
        backend_docker compose --project-name "$BACKEND_PROJECT" \
            --file "$BACKEND_COMPOSE_FILE" stop backend >/dev/null
        ok 'Backend AGT-003 parado; PostgreSQL e volume preservados.'
    fi
}

wait_http() {
    local code
    for _ in {1..30}; do
        code="$(http_status 2>/dev/null || true)"
        [[ "$code" == 200 ]] && return 0
        sleep 1
    done
    return 1
}

stop_frontend() {
    if pid_is_ours; then
        local pid
        pid="$(<"$PID_FILE")"
        kill "$pid" 2>/dev/null || true
        for _ in {1..20}; do
            kill -0 "$pid" 2>/dev/null || break
            sleep 0.25
        done
        kill -0 "$pid" 2>/dev/null && kill -KILL "$pid" 2>/dev/null || true
        ok "Preview parado (PID $pid); artefatos do projeto preservados."
    fi
    rm -f -- "$PID_FILE" "$FRONTEND_SOURCE_FILE"
}

ensure_build() {
    [[ -f "$FRONTEND_DIR/package-lock.json" ]] || die 'package-lock.json ausente; a Fase B exige lock versionado.'
    if [[ ! -x "$FRONTEND_DIR/node_modules/.bin/vite" ]]; then
        info 'Instalando dependências pelo lock, sem scripts de lifecycle...'
        (cd "$FRONTEND_DIR" && run_npm ci --ignore-scripts --no-audit --no-fund)
    fi
    info 'Gerando build de produção local...'
    (cd "$FRONTEND_DIR" && run_npm run build)
}

start() {
    local source_sha
    mkdir -p "$STATE_DIR"
    if pid_is_alive; then
        if served_version_is_current; then
            status
            return $?
        fi
        info 'Preview ativo, mas a versão servida está desatualizada; reiniciando somente o frontend.'
        stop_frontend
    elif [[ -s "$PID_FILE" ]]; then
        info 'PID do preview não pertence a este clone; preservando o processo externo e limpando apenas o estado do AGT-003.'
        rm -f -- "$PID_FILE" "$FRONTEND_SOURCE_FILE"
    fi
    backend_start
    ensure_build
    rm -f -- "$PID_FILE"
    info "Iniciando preview em http://127.0.0.1:${PORT}/"
    (
        cd "$FRONTEND_DIR"
        exec nohup "$FRONTEND_DIR/node_modules/.bin/vite" preview \
            --host 127.0.0.1 --port "$PORT" --strictPort \
            >"$LOG_FILE" 2>&1
    ) < /dev/null &
    printf '%s\n' "$!" >"$PID_FILE"
    if ! wait_http; then
        tail -n 80 "$LOG_FILE" >&2 || true
        stop >/dev/null 2>&1 || true
        die 'Preview não respondeu HTTP 200 em loopback.'
    fi
    source_sha="$(current_source_sha)"
    [[ -n "$source_sha" ]] && printf '%s\n' "$source_sha" > "$FRONTEND_SOURCE_FILE"
    ok "Preview ativo: http://127.0.0.1:${PORT}/ (PID $(<"$PID_FILE"))"
}

status() {
    local backend_rc=0 frontend_rc=0
    backend_status || backend_rc=$?
    if ! pid_is_alive; then
        printf 'status=stopped\nurl=http://127.0.0.1:%s/\n' "$PORT"
        return $((backend_rc || 1))
    fi
    local code version
    code="$(http_status 2>/dev/null || true)"
    version='stale-or-unknown'
    served_version_is_current && version='current'
    printf 'status=running\npid=%s\nurl=http://127.0.0.1:%s/\nhttp=%s\nversion=%s\nlog=%s\n' \
        "$(<"$PID_FILE")" "$PORT" "${code:-000}" "$version" "$LOG_FILE"
    [[ "$code" == 200 && "$version" == current ]] || frontend_rc=1
    return $((backend_rc || frontend_rc))
}

stop() {
    stop_frontend
    backend_stop
    printf 'status=stopped\n'
}

usage() {
    cat <<'USAGE'
Uso: scripts/dev/teamkit-web-lab.sh {start|status|stop}

O frontend escuta somente em 127.0.0.1:4173 e o backend AGT-003 em 127.0.0.1:8003.
TKC_WEB_PORT pode alterar a porta; TKC_WEB_STATE_DIR pode alterar o estado temporário.
TKC_BACKEND_* pode apontar para um laboratório rootless AGT-003 equivalente.
USAGE
}

case "${1:-}" in
    start) start ;;
    status) status ;;
    stop) stop ;;
    help|-h|--help) usage ;;
    *) usage >&2; exit 2 ;;
esac
