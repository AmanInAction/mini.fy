#!/bin/bash
set -e

psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" \
	--set=app_user="$AUTH_DB_USERNAME" \
	--set=app_password="$AUTH_DB_PASSWORD" <<'SQL'
SELECT format(
	'CREATE ROLE %I LOGIN PASSWORD %L',
	:'app_user',
	:'app_password'
)
WHERE NOT EXISTS (
	SELECT FROM pg_roles WHERE rolname = :'app_user'
)\gexec

SELECT format('CREATE DATABASE %I OWNER %I', 'minify_auth', :'app_user')
WHERE NOT EXISTS (
	SELECT FROM pg_database WHERE datname = 'minify_auth'
)\gexec
SQL

psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "minify_auth" \
	--set=app_user="$AUTH_DB_USERNAME" <<'SQL'
CREATE TABLE IF NOT EXISTS users (
	id UUID PRIMARY KEY,
	email VARCHAR(255) NOT NULL UNIQUE,
	password_hash VARCHAR(255) NOT NULL,
	created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
);

ALTER TABLE users OWNER TO :"app_user";
SQL
