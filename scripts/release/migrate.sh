#!/usr/bin/env bash
set -Eeuo pipefail

die() {
  printf '[ERRO] %s\n' "$*" >&2
  exit 1
}

[[ "${1:-}" == "--inside-container" ]] || die 'Este script deve ser chamado pelo serviço migrate do Compose de release.'

: "${POSTGRES_HOST:?POSTGRES_HOST ausente}"
: "${POSTGRES_PORT:?POSTGRES_PORT ausente}"
: "${POSTGRES_USER:?POSTGRES_USER ausente}"
: "${POSTGRES_DB:?POSTGRES_DB ausente}"
: "${POSTGRES_PASSWORD:?POSTGRES_PASSWORD ausente}"

export PGPASSWORD="$POSTGRES_PASSWORD"

psql \
  --host="$POSTGRES_HOST" \
  --port="$POSTGRES_PORT" \
  --username="$POSTGRES_USER" \
  --dbname="$POSTGRES_DB" \
  --no-psqlrc \
  --set=ON_ERROR_STOP=1 <<'SQL'
BEGIN;
SELECT pg_advisory_xact_lock(8473034);
\i /opt/tkc/migrations/001_camisas.sql
\i /opt/tkc/migrations/002_camisa_fotos.sql

DO $verify$
DECLARE
    camisa_columns integer;
    foto_columns integer;
BEGIN
    IF to_regclass('public.camisas') IS NULL THEN
        RAISE EXCEPTION 'schema readiness: tabela public.camisas ausente';
    END IF;
    IF to_regclass('public.camisa_fotos') IS NULL THEN
        RAISE EXCEPTION 'schema readiness: tabela public.camisa_fotos ausente';
    END IF;

    SELECT count(*) INTO camisa_columns
      FROM information_schema.columns
     WHERE table_schema = 'public'
       AND table_name = 'camisas'
       AND column_name IN ('id', 'equipe', 'temporada', 'modelo', 'conservacao', 'created_at');
    IF camisa_columns <> 6 THEN
        RAISE EXCEPTION 'schema readiness: colunas de camisas divergentes';
    END IF;

    SELECT count(*) INTO foto_columns
      FROM information_schema.columns
     WHERE table_schema = 'public'
       AND table_name = 'camisa_fotos'
       AND column_name IN ('camisa_id', 'content_type', 'conteudo', 'updated_at');
    IF foto_columns <> 4 THEN
        RAISE EXCEPTION 'schema readiness: colunas de camisa_fotos divergentes';
    END IF;

    IF pg_get_serial_sequence('public.camisas', 'id') IS NULL THEN
        RAISE EXCEPTION 'schema readiness: sequência de camisas ausente';
    END IF;
END
$verify$;
COMMIT;
SQL

printf '[OK] Migrações 001/002 aplicadas e schema readiness confirmado.\n'
