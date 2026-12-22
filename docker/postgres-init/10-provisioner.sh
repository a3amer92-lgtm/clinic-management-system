#!/bin/sh
# Runs once, when the PostgreSQL volume is first initialised, as the bootstrap superuser.
# Creates the three service roles (none is a superuser) and closes PUBLIC access to the platform and
# maintenance databases, so tenant roles cannot connect to them.
#   clinic_migrator    owns the platform database; used only by the `migrate` service
#   clinic_api         the running API; data access only (granted after each migration)
#   clinic_provisioner creates tenant databases and roles (CREATEDB + CREATEROLE)
set -eu
psql -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB" \
  -v mig_pw="$PLATFORM_MIGRATOR_PASSWORD" -v api_pw="$PLATFORM_API_PASSWORD" -v prov_pw="$TENANT_PROVISIONER_PASSWORD" \
  -v platform="$POSTGRES_DB" <<'SQL'
CREATE ROLE clinic_migrator LOGIN PASSWORD :'mig_pw' NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION;
CREATE ROLE clinic_api LOGIN PASSWORD :'api_pw' NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION;
CREATE ROLE clinic_provisioner LOGIN PASSWORD :'prov_pw' NOSUPERUSER CREATEDB CREATEROLE NOREPLICATION;
ALTER DATABASE :"platform" OWNER TO clinic_migrator;
REVOKE CONNECT ON DATABASE :"platform" FROM PUBLIC;
GRANT CONNECT ON DATABASE :"platform" TO clinic_api;
REVOKE CONNECT ON DATABASE postgres FROM PUBLIC;
GRANT CONNECT ON DATABASE postgres TO clinic_provisioner;
SQL
