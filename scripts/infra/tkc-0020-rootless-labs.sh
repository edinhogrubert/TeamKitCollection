#!/usr/bin/env bash
# TKC-0020 - preparo e teste real de Docker rootless (AGT-003 e AGT-004).
# Ubuntu 26.04 x86_64, maquina mae SOMENTE, NUNCA a VM do projeto.
# --check: somente leitura; --apply: inicia daemons; --pull-smoke: opt-in Docker Hub.
# --allow-rootlesskit-userns: opt-in para perfil AppArmor SOMENTE /usr/bin/rootlesskit.
# Nao instala pacotes, cria usuarios, desliga AppArmor/sysctl ou toca Docker rootful.
set -Eeuo pipefail
umask 077
export LC_ALL=C
MODE="--check"
PULL=0
APPARMOR_OPT=0
if (( $# > 0 )); then MODE="$1"; shift; fi
if [ "$MODE" != "--check" ] && [ "$MODE" != "--apply" ]; then
  printf 'Uso: bash script --check | sudo bash script --apply [--pull-smoke] [--allow-rootlesskit-userns]\n' >&2
  exit 2
fi
for arg in "$@"; do
  case "$arg" in
    --pull-smoke) [ "$MODE" = "--apply" ] && [ "$PULL" -eq 0 ] || exit 2; PULL=1 ;;
    --allow-rootlesskit-userns) [ "$MODE" = "--apply" ] && [ "$APPARMOR_OPT" -eq 0 ] || exit 2; APPARMOR_OPT=1 ;;
    *) echo "Parametro inesperado: $arg" >&2; exit 2 ;;
  esac
done
IMAGE="hello-world@sha256:d1a8d0a4eeb63aff09f5f34d4d80505e0ba81905f36158cc3970d8e07179e59e"
ROOTLESS_DIR="/usr/share/docker.io/contrib"
SETUP="$ROOTLESS_DIR/dockerd-rootless-setuptool.sh"
ROOTLESS_DOCKERD="$ROOTLESS_DIR/dockerd-rootless.sh"
ALL_OK=1
OWN_USER=""
OWN_CID=""
PROFILE_TMP=""
say() { printf '[TKC-LAB] %s\n' "$*"; }
report() { printf 'TKC_RESULT|agent=%s|fase=%s|status=%s|detalhe=%s\n' "$1" "$2" "$3" "$4"; }
fatal() { say "BLOQUEIO: $*"; exit 2; }
uid_for() { id -u "$1"; }
home_for() { getent passwd "$1" | cut -d: -f6; }
user_cmd() {
  local u="$1" uid home
  shift
  uid="$(uid_for "$u")"; home="$(home_for "$u")"
  runuser -u "$u" -- env -u DOCKER_HOST -u DOCKER_CONTEXT -u DOCKER_TLS_VERIFY \
    HOME="$home" USER="$u" LOGNAME="$u" XDG_RUNTIME_DIR="/run/user/$uid" \
    DBUS_SESSION_BUS_ADDRESS="unix:path=/run/user/$uid/bus" \
    PATH="$ROOTLESS_DIR:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin" "$@"
}
docker_cmd() {
  local u="$1" uid
  shift; uid="$(uid_for "$u")"
  user_cmd "$u" docker --host="unix:///run/user/$uid/docker.sock" "$@"
}
# Perfis customizados NAO sao sobrescritos. Somente o executavel root-owned,
# sem symlink e sem escrita por outros, pode receber a permissao userns.
setup_rootlesskit_apparmor() {
  local profile="/etc/apparmor.d/usr.bin.rootlesskit" mode owner
  if [ ! -x /usr/bin/rootlesskit ] || [ -L /usr/bin/rootlesskit ]; then
    report host APPARMOR FAIL rootlesskit_nao_regular_ou_symlink; return 1
  fi
  owner="$(stat -c %u /usr/bin/rootlesskit 2>/dev/null || true)"
  mode="$(stat -c %a /usr/bin/rootlesskit 2>/dev/null || true)"
  if [ "$owner" != 0 ] || ! [[ "$mode" =~ ^[0-7]+$ ]] || (( (8#$mode & 8#022) != 0 )); then
    report host APPARMOR FAIL rootlesskit_nao_protegido_por_root; return 1
  fi
  if [ -L "$profile" ]; then
    report host APPARMOR FAIL perfil_symlink_recusado; return 1
  fi
  PROFILE_TMP="$(mktemp)"
  cat > "$PROFILE_TMP" <<'TKC_ROOTLESSKIT_PROFILE'
# ref: https://docs.docker.com/engine/security/rootless/troubleshoot/
abi <abi/4.0>,
include <tunables/global>

/usr/bin/rootlesskit flags=(unconfined) {
  userns,
  include if exists <local/usr.bin.rootlesskit>
}
TKC_ROOTLESSKIT_PROFILE

  # Sintaxe valida sem aplicar perfil ao kernel.
  if ! apparmor_parser -Q "$PROFILE_TMP"; then
    report host APPARMOR FAIL parser_sintaxe; return 1
  fi
  if [ -e "$profile" ]; then
    if [ ! -f "$profile" ] || [ "$(stat -c %u "$profile" 2>/dev/null || true)" != 0 ]; then
      report host APPARMOR FAIL perfil_existente_nao_regular_ou_nao_root; return 1
    fi
    # Aceita comentarios e espacos diferentes, mas nenhuma regra extra.
    if ! diff -q \
       <(sed -E 's/[[:space:]]*#.*$//; s/^[[:space:]]+//; s/[[:space:]]+$//; /^$/d' "$profile") \
       <(sed -E 's/[[:space:]]*#.*$//; s/^[[:space:]]+//; s/[[:space:]]+$//; /^$/d' "$PROFILE_TMP") >/dev/null; then
      report host APPARMOR FAIL perfil_existente_divergente_nao_sobrescrito; return 1
    fi
    say "Perfil rootlesskit existente confere; nao sera reescrito."
  else
    if ! install -m 0644 -o root -g root "$PROFILE_TMP" "$profile"; then
      report host APPARMOR FAIL gravacao_perfil; return 1
    fi
    say "Perfil AppArmor criado somente para /usr/bin/rootlesskit."
  fi

  # Recarrega SOMENTE este perfil, sem reiniciar o servico AppArmor global.
  if ! apparmor_parser -r "$profile"; then
    report host APPARMOR FAIL carga_perfil; return 1
  fi
  rm -f -- "$PROFILE_TMP"
  PROFILE_TMP=""
  report host APPARMOR PASS perfil_rootlesskit_recarregado
  return 0
}
cleanup_owned() {
  if [ -n "$OWN_USER" ] && [[ "$OWN_CID" =~ ^[0-9a-f]{64}$ ]]; then
    docker_cmd "$OWN_USER" container stop --time 2 "$OWN_CID" >/dev/null 2>&1 || true
    docker_cmd "$OWN_USER" container rm "$OWN_CID" >/dev/null 2>&1 || true
  fi
}
trap 'cleanup_owned; if [ -n "$PROFILE_TMP" ]; then rm -f -- "$PROFILE_TMP"; fi' EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
[ -r /etc/os-release ] || fatal "sem /etc/os-release"
. /etc/os-release
[ "$ID" = ubuntu ] && [ "$VERSION_ID" = 26.04 ] || fatal "somente Ubuntu 26.04"
[ "$(uname -m)" = x86_64 ] || fatal "somente linux/amd64"
if [ "$MODE" = "--apply" ]; then
  [ "$(id -u)" -eq 0 ] || fatal "--apply exige sudo"
  [ -t 0 ] || fatal "--apply exige terminal interativo"
  say "Host local: $(hostname); nao executar na VM; nenhum Docker principal sera alterado."
  say "Pull Docker Hub por digest: $PULL (0=nao; 1=sim)"
  say "Excecao AppArmor para /usr/bin/rootlesskit: $APPARMOR_OPT (flags=unconfined + userns)."
  say "AppArmor global continua ativo; perfil preexistente divergente NUNCA sera sobrescrito."
  printf 'Digite LAB-LOCAL para confirmar maquina de desenvolvimento: '
  read -r answer
  [ "$answer" = LAB-LOCAL ] || fatal "confirmacao nao recebida"
fi
for cmd in getent id runuser loginctl systemctl docker rootlesskit newuidmap newgidmap slirp4netns timeout awk; do
  command -v "$cmd" >/dev/null 2>&1 || fatal "dependencia ausente: $cmd"
done
if [ "$APPARMOR_OPT" -eq 1 ]; then
  for cmd in apparmor_parser install stat sed diff mktemp; do
    command -v "$cmd" >/dev/null 2>&1 || fatal "pre-requisito AppArmor ausente: $cmd"
  done
fi
[ -x "$SETUP" ] || fatal "instalador rootless ausente: $SETUP"
[ -x "$ROOTLESS_DOCKERD" ] || fatal "daemon rootless ausente: $ROOTLESS_DOCKERD"
# O pacote docker.io do Ubuntu deixa ambos em /usr/share/docker.io/contrib.
# O setuptool consulta dockerd-rootless.sh no PATH do USUARIO do laboratorio.
for u in agt003 agt004; do
  getent passwd "$u" >/dev/null || fatal "usuario nao encontrado: $u"
  uid="$(uid_for "$u")"; home="$(home_for "$u")"
  [ "$uid" -gt 999 ] && [ "$home" = "/home/$u" ] || fatal "identidade/home inesperado: $u"
  if id -nG "$u" | tr ' ' '\n' | grep -Eq '^(sudo|docker|root)$'; then
    fatal "grupo privilegiado detectado para $u"
  fi
  for file in /etc/subuid /etc/subgid; do
    [ -f "$file" ] || fatal "arquivo ausente: $file"
    awk -F: -v name="$u" '$1==name && $2 ~ /^[0-9]+$/ && $3>=65536 {yes=1} END {exit !yes}' "$file" ||
      fatal "faixa subordinada insuficiente: $u em $file"
  done
  if ! user_cmd "$u" bash -c 'command -v dockerd-rootless.sh >/dev/null && test -x "$(command -v dockerd-rootless.sh)"'; then
    fatal "dockerd-rootless.sh nao encontrado no PATH efetivo do usuario $u"
  fi
  say "Preflight $u (UID $uid): OK; dockerd-rootless.sh acessivel ao usuario"
done
if [ "$MODE" = "--check" ]; then
  for u in agt003 agt004; do
    uid="$(uid_for "$u")"
    if [ -S "/run/user/$uid/docker.sock" ]; then
      sec="$(docker_cmd "$u" info --format '{{json .SecurityOptions}}' 2>/dev/null || true)"
      if [[ "$sec" == *'"name=rootless"'* ]]; then
        report "$u" T0 ROOTLESS_OK socket_proprio
      else
        report "$u" T0 BLOQUEADO socket_sem_rootless_validado; ALL_OK=0
      fi
    else
      report "$u" T0 PENDENTE socket_rootless_ausente; ALL_OK=0
    fi
  done
  say "Modo somente leitura; nenhuma mudanca realizada"
  [ "$ALL_OK" -eq 1 ] && exit 0 || exit 4
fi
if [ "$APPARMOR_OPT" -eq 1 ]; then
  if ! setup_rootlesskit_apparmor; then
    say "RESULTADO_FINAL=LAB_BLOQUEADO_APPARMOR; nenhum daemon iniciado por esta tentativa"
    exit 4
  fi
fi
for u in agt003 agt004; do
  uid="$(uid_for "$u")"
  sock="/run/user/$uid/docker.sock"
  say "Preparando $u: gerenciador de usuario e daemon rootless"
  if ! loginctl enable-linger "$u" || ! systemctl start "user@$uid.service"; then
    report "$u" SERVICO FAIL user_manager; ALL_OK=0; continue
  fi
  if [ ! -S "/run/user/$uid/bus" ]; then
    report "$u" SERVICO FAIL bus_usuario_ausente; ALL_OK=0; continue
  fi
  sec=""
  if [ -S "$sock" ]; then
    sec="$(docker_cmd "$u" info --format '{{json .SecurityOptions}}' 2>/dev/null || true)"
    if [ -n "$sec" ] && [[ "$sec" != *'"name=rootless"'* ]]; then
      report "$u" ENGINE FAIL socket_nao_rootless; ALL_OK=0; continue
    fi
  fi
  if [[ "$sec" != *'"name=rootless"'* ]]; then
    if ! user_cmd "$u" timeout 90 "$SETUP" install --force; then
      report "$u" SETUP FAIL instalador_rootless_falhou_ver_mensagem_real_acima; ALL_OK=0; continue
    fi
    if ! user_cmd "$u" timeout 45 systemctl --user enable --now docker.service; then
      report "$u" SERVICO FAIL docker_service_usuario; ALL_OK=0; continue
    fi
  fi
  if [ ! -S "$sock" ] || [ "$(stat -c %u "$sock" 2>/dev/null || true)" != "$uid" ]; then
    report "$u" ENGINE FAIL socket_ausente_ou_dono_incorreto; ALL_OK=0; continue
  fi
  sec="$(docker_cmd "$u" info --format '{{json .SecurityOptions}}' 2>/dev/null || true)"
  dataroot="$(docker_cmd "$u" info --format '{{.DockerRootDir}}' 2>/dev/null || true)"
  if [[ "$sec" != *'"name=rootless"'* ]] || [[ "$dataroot" != "/home/$u/"* ]]; then
    report "$u" ENGINE FAIL rootless_ou_datadir_nao_confirmado; ALL_OK=0; continue
  fi
  report "$u" ENGINE PASS rootless_em_socket_e_home_proprios
  if ! docker_cmd "$u" image inspect "$IMAGE" >/dev/null 2>&1; then
    if [ "$PULL" -ne 1 ]; then
      report "$u" T3 PENDENTE imagem_nao_presente_usar_--pull-smoke; ALL_OK=0; continue
    fi
    say "Pull EXPLICITO de hello-world Linux/amd64 oficial por digest (Docker Hub): $u"
    if ! user_cmd "$u" timeout 120 docker --host="unix://$sock" image pull --platform linux/amd64 "$IMAGE"; then
      report "$u" IMAGE FAIL pull_docker_hub; ALL_OK=0; continue
    fi
  fi
  name="tkc-$u-smoke-$(date +%s)-$$"
  if docker_cmd "$u" container inspect "$name" >/dev/null 2>&1; then
    report "$u" T3 FAIL nome_de_teste_ocupado; ALL_OK=0; continue
  fi
  cid="$(user_cmd "$u" timeout 45 docker --host="unix://$sock" container create \
    --pull=never --platform linux/amd64 --name "$name" --network none --read-only \
    --cap-drop ALL --security-opt no-new-privileges --user 65534:65534 \
    --memory 128m --cpus 0.5 --pids-limit 128 "$IMAGE" 2>&1)" || cid=""
  if ! [[ "$cid" =~ ^[0-9a-f]{64}$ ]]; then
    report "$u" T3 FAIL create_container_ou_cgroups; ALL_OK=0; continue
  fi
  OWN_USER="$u"; OWN_CID="$cid"
  if ! docker_cmd "$u" container start "$cid" >/dev/null 2>&1; then
    report "$u" T3 FAIL start; ALL_OK=0; cleanup_owned; OWN_CID=""; continue
  fi
  rc="$(user_cmd "$u" timeout 45 docker --host="unix://$sock" container wait "$cid" 2>/dev/null)" || rc="TIMEOUT"
  output="$(docker_cmd "$u" container logs "$cid" 2>/dev/null || true)"
  cleanup_owned
  OWN_CID=""
  if [ "$rc" = 0 ] && [[ "$output" == *'Hello from Docker!'* ]] &&
     ! docker_cmd "$u" container inspect "$cid" >/dev/null 2>&1 &&
     docker_cmd "$u" info --format '{{.ID}}' >/dev/null 2>&1; then
    report "$u" T3 PASS hello_world_real_rc0_limpeza_confirmada
  else
    report "$u" T3 FAIL rc_saida_ou_limpeza_verificar_cid_no_log
    say "ID do contêiner proprio que requer checagem (nao apagar outros): $cid"
    ALL_OK=0
  fi
done
if [ "$ALL_OK" -eq 1 ]; then
  say "RESULTADO_FINAL=LABS_OK_DOIS_DAEMONS_E_TESTES_REAIS"
  exit 0
fi
say "RESULTADO_FINAL=LAB_BLOQUEADO_OU_PENDENTE; consulte TKC_RESULT acima"
exit 4
