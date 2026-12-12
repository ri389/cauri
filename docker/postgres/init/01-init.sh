#!/bin/sh
# Runs once, when the PostgreSQL volume is created.
# - cauri_app: restricted role used by the API at runtime. Table privileges are
#   granted by the migrations (and UPDATE/DELETE on audit_events are withheld).
# - cauri_test: separate database for integration tests.
set -eu

psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" <<EOSQL
CREATE ROLE cauri_app LOGIN PASSWORD '${APP_DB_PASSWORD:-cauri_app}';
GRANT CONNECT ON DATABASE "$POSTGRES_DB" TO cauri_app;
CREATE DATABASE cauri_test;
GRANT CONNECT ON DATABASE cauri_test TO cauri_app;
EOSQL
