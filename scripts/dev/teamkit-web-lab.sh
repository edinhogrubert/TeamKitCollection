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
elif [[ -d "$PWD/src/frontend" ]]; then
    ROOT_DIR="$(pwd -P)"
elif [[ -f "$PWD/TeamKitCollection/src/frontend/package-lock.json" ]]; then
    ROOT_DIR="$(cd -- "$PWD/TeamKitCollection" && pwd -P)"
elif [[ -f "$PWD/TeamKitCollection-codex/src/frontend/package-lock.json" ]]; then
    ROOT_DIR="$(cd -- "$PWD/TeamKitCollection-codex" && pwd -P)"
elif [[ -d "$PWD/TeamKitCollection/src/frontend" ]]; then
    ROOT_DIR="$(cd -- "$PWD/TeamKitCollection" && pwd -P)"
elif [[ -d "$PWD/TeamKitCollection-codex/src/frontend" ]]; then
    ROOT_DIR="$(cd -- "$PWD/TeamKitCollection-codex" && pwd -P)"
else
    die 'Frontend não encontrado; execute a partir da raiz do repositório, do diretório pai com TeamKitCollection/ ou defina TKC_WEB_ROOT.'
fi
FRONTEND_DIR="$ROOT_DIR/src/frontend"
PORT="${TKC_WEB_PORT:-4173}"
STATE_DIR="${TKC_WEB_STATE_DIR:-${XDG_RUNTIME_DIR:-/tmp}/teamkitcollection-web-lab}"
PID_FILE="$STATE_DIR/vite-preview.pid"
LOG_FILE="$STATE_DIR/vite-preview.log"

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

pid_is_alive() {
    [[ -s "$PID_FILE" ]] || return 1
    local pid
    pid="$(<"$PID_FILE")"
    [[ "$pid" =~ ^[0-9]+$ ]] || return 1
    kill -0 "$pid" 2>/dev/null
}

http_status() {
    curl --silent --show-error --max-time 5 --output /dev/null --write-out '%{http_code}' "http://127.0.0.1:${PORT}/"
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
    if pid_is_alive; then
        status
        return 0
    fi
    mkdir -p "$STATE_DIR"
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
    ok "Preview ativo: http://127.0.0.1:${PORT}/ (PID $(<"$PID_FILE"))"
}

status() {
    if ! pid_is_alive; then
        printf 'status=stopped\nurl=http://127.0.0.1:%s/\n' "$PORT"
        return 0
    fi
    local code
    code="$(http_status 2>/dev/null || true)"
    printf 'status=running\npid=%s\nurl=http://127.0.0.1:%s/\nhttp=%s\nlog=%s\n' \
        "$(<"$PID_FILE")" "$PORT" "${code:-000}" "$LOG_FILE"
    [[ "$code" == 200 ]]
}

stop() {
    if ! pid_is_alive; then
        rm -f -- "$PID_FILE"
        printf 'status=stopped\n'
        return 0
    fi
    local pid
    pid="$(<"$PID_FILE")"
    kill "$pid" 2>/dev/null || true
    for _ in {1..20}; do
        kill -0 "$pid" 2>/dev/null || break
        sleep 0.25
    done
    kill -0 "$pid" 2>/dev/null && kill -KILL "$pid" 2>/dev/null || true
    rm -f -- "$PID_FILE"
    ok "Preview parado (PID $pid); artefatos do projeto preservados."
}

usage() {
    cat <<'USAGE'
Uso: scripts/dev/teamkit-web-lab.sh {start|status|stop}

O serviço escuta somente em 127.0.0.1:4173 por padrão.
TKC_WEB_PORT pode alterar a porta; TKC_WEB_STATE_DIR pode alterar o estado temporário.
USAGE
}

case "${1:-}" in
    start) start ;;
    status) status ;;
    stop) stop ;;
    help|-h|--help) usage ;;
    *) usage >&2; exit 2 ;;
esac
