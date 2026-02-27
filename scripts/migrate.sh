#!/usr/bin/env bash
set -euo pipefail

if [ -z "${DATABASE_URL:-}" ]; then
  : "${POSTGRES_USER:?POSTGRES_USER is required if DATABASE_URL is not set}"
  : "${POSTGRES_PASSWORD:?POSTGRES_PASSWORD is required if DATABASE_URL is not set}"
  : "${POSTGRES_HOST:=localhost}"
  : "${POSTGRES_PORT:=5432}"
  : "${POSTGRES_DB:?POSTGRES_DB is required if DATABASE_URL is not set}"

  export DATABASE_URL="postgres://${POSTGRES_USER}:${POSTGRES_PASSWORD}@${POSTGRES_HOST}:${POSTGRES_PORT}/${POSTGRES_DB}?sslmode=disable"
fi

echo "Applying schema using DATABASE_URL=${DATABASE_URL}"
psql "$DATABASE_URL" -f ../db/schema.sql
