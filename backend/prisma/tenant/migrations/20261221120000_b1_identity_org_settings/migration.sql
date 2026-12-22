-- CreateTable
CREATE TABLE "branches" (
    "id" UUID NOT NULL,
    "code" VARCHAR(32) NOT NULL,
    "code_norm" VARCHAR(32) NOT NULL,
    "name" VARCHAR(200) NOT NULL,
    "name_norm" VARCHAR(200) NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    CONSTRAINT "branches_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "users" (
    "id" UUID NOT NULL,
    "username" VARCHAR(64) NOT NULL,
    "username_norm" VARCHAR(64) NOT NULL,
    "display_name" VARCHAR(200) NOT NULL,
    "password_hash" TEXT NOT NULL,
    "employee_id" UUID,
    "main_branch_id" UUID NOT NULL,
    "all_branches" BOOLEAN NOT NULL DEFAULT false,
    "login_allowed" BOOLEAN NOT NULL DEFAULT true,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "max_discount" DECIMAL(5,2) NOT NULL DEFAULT 0,
    "must_change_password" BOOLEAN NOT NULL DEFAULT false,
    "failed_attempts" INTEGER NOT NULL DEFAULT 0,
    "locked_until" TIMESTAMPTZ(6),
    "last_login_at" TIMESTAMPTZ(6),
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "user_branch_access" (
    "user_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "user_branch_access_pkey" PRIMARY KEY ("user_id", "branch_id")
);

-- CreateTable
CREATE TABLE "roles" (
    "id" UUID NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "name_norm" VARCHAR(100) NOT NULL,
    "description" VARCHAR(255),
    "is_system" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    CONSTRAINT "roles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "permissions" (
    "id" UUID NOT NULL,
    "key" VARCHAR(64) NOT NULL,
    "description" VARCHAR(255),
    CONSTRAINT "permissions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "role_permissions" (
    "role_id" UUID NOT NULL,
    "permission_id" UUID NOT NULL,
    CONSTRAINT "role_permissions_pkey" PRIMARY KEY ("role_id", "permission_id")
);

-- CreateTable
CREATE TABLE "user_roles" (
    "user_id" UUID NOT NULL,
    "role_id" UUID NOT NULL,
    CONSTRAINT "user_roles_pkey" PRIMARY KEY ("user_id", "role_id")
);

-- CreateTable
CREATE TABLE "role_screens" (
    "role_id" UUID NOT NULL,
    "screen_path" VARCHAR(255) NOT NULL,
    CONSTRAINT "role_screens_pkey" PRIMARY KEY ("role_id", "screen_path")
);

-- CreateTable
CREATE TABLE "sessions" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "token_hash" VARCHAR(64) NOT NULL,
    "expires_at" TIMESTAMPTZ(6) NOT NULL,
    "idle_expires_at" TIMESTAMPTZ(6) NOT NULL,
    "last_seen_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "ip" VARCHAR(64),
    "user_agent" VARCHAR(255),
    "revoked_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "password_reset_tokens" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "token_hash" VARCHAR(64) NOT NULL,
    "expires_at" TIMESTAMPTZ(6) NOT NULL,
    "used_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "password_reset_tokens_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "audit_logs" (
    "id" UUID NOT NULL,
    "at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actor_user_id" UUID,
    "action" VARCHAR(96) NOT NULL,
    "entity" VARCHAR(64),
    "entity_id" VARCHAR(64),
    "branch_id" UUID,
    "detail" JSONB NOT NULL DEFAULT '{}',
    CONSTRAINT "audit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "settings" (
    "key" VARCHAR(128) NOT NULL,
    "value" JSONB NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "updated_by" UUID,
    CONSTRAINT "settings_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "document_counters" (
    "id" UUID NOT NULL,
    "key" VARCHAR(64) NOT NULL,
    "branch_id" UUID,
    "last_value" BIGINT NOT NULL DEFAULT 0,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    CONSTRAINT "document_counters_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "branches_code_norm_key" ON "branches"("code_norm");

-- CreateIndex
CREATE UNIQUE INDEX "branches_name_norm_key" ON "branches"("name_norm");

-- CreateIndex
CREATE UNIQUE INDEX "users_username_norm_key" ON "users"("username_norm");

-- CreateIndex
CREATE UNIQUE INDEX "users_employee_id_key" ON "users"("employee_id");

-- CreateIndex
CREATE UNIQUE INDEX "roles_name_norm_key" ON "roles"("name_norm");

-- CreateIndex
CREATE UNIQUE INDEX "permissions_key_key" ON "permissions"("key");

-- CreateIndex
CREATE UNIQUE INDEX "sessions_token_hash_key" ON "sessions"("token_hash");

-- CreateIndex
CREATE UNIQUE INDEX "password_reset_tokens_token_hash_key" ON "password_reset_tokens"("token_hash");

-- CreateIndex
CREATE UNIQUE INDEX "document_counters_key_branch_id_key" ON "document_counters"("key", "branch_id");

-- CreateIndex
CREATE INDEX "users_main_branch_id_idx" ON "users"("main_branch_id");

-- CreateIndex
CREATE INDEX "user_branch_access_branch_id_idx" ON "user_branch_access"("branch_id");

-- CreateIndex
CREATE INDEX "role_permissions_permission_id_idx" ON "role_permissions"("permission_id");

-- CreateIndex
CREATE INDEX "user_roles_role_id_idx" ON "user_roles"("role_id");

-- CreateIndex
CREATE INDEX "sessions_user_id_idx" ON "sessions"("user_id");

-- CreateIndex
CREATE INDEX "password_reset_tokens_user_id_idx" ON "password_reset_tokens"("user_id");

-- CreateIndex
CREATE INDEX "audit_logs_at_idx" ON "audit_logs"("at");

-- CreateIndex
CREATE INDEX "audit_logs_actor_user_id_at_idx" ON "audit_logs"("actor_user_id", "at");

-- CreateIndex
CREATE INDEX "audit_logs_entity_entity_id_idx" ON "audit_logs"("entity", "entity_id");

-- AddForeignKey
ALTER TABLE "users" ADD CONSTRAINT "users_main_branch_id_fkey" FOREIGN KEY ("main_branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_branch_access" ADD CONSTRAINT "user_branch_access_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_branch_access" ADD CONSTRAINT "user_branch_access_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "role_permissions" ADD CONSTRAINT "role_permissions_role_id_fkey" FOREIGN KEY ("role_id") REFERENCES "roles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "role_permissions" ADD CONSTRAINT "role_permissions_permission_id_fkey" FOREIGN KEY ("permission_id") REFERENCES "permissions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_roles" ADD CONSTRAINT "user_roles_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_roles" ADD CONSTRAINT "user_roles_role_id_fkey" FOREIGN KEY ("role_id") REFERENCES "roles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "role_screens" ADD CONSTRAINT "role_screens_role_id_fkey" FOREIGN KEY ("role_id") REFERENCES "roles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "password_reset_tokens" ADD CONSTRAINT "password_reset_tokens_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_actor_user_id_fkey" FOREIGN KEY ("actor_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "settings" ADD CONSTRAINT "settings_updated_by_fkey" FOREIGN KEY ("updated_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "document_counters" ADD CONSTRAINT "document_counters_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- >>> HAND-AUTHORED ADDITIONS (not generated from schema.prisma) <<<
-- CHECK constraints, partial unique indexes, triggers and functions that Prisma cannot model.

ALTER TABLE "branches" ADD CONSTRAINT "branches_code_chk" CHECK ("code" !~ '\s' AND "code_norm" <> '' AND btrim("name") <> '');
ALTER TABLE "users" ADD CONSTRAINT "users_username_chk" CHECK ("username" !~ '\s' AND "username" <> '' AND "username_norm" = lower("username"));
ALTER TABLE "users" ADD CONSTRAINT "users_max_discount_chk" CHECK ("max_discount" BETWEEN 0 AND 100);
ALTER TABLE "users" ADD CONSTRAINT "users_counters_chk" CHECK ("failed_attempts" >= 0 AND "version" >= 1);
ALTER TABLE "roles" ADD CONSTRAINT "roles_name_chk" CHECK (btrim("name") <> '' AND "name_norm" <> '');
ALTER TABLE "permissions" ADD CONSTRAINT "permissions_key_chk" CHECK ("key" ~ '^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$');
ALTER TABLE "role_screens" ADD CONSTRAINT "role_screens_path_chk" CHECK ("screen_path" LIKE '/%');
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_expiry_chk" CHECK ("expires_at" > "created_at");
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_action_chk" CHECK (btrim("action") <> '');
ALTER TABLE "settings" ADD CONSTRAINT "settings_key_chk" CHECK ("key" ~ '^[a-z][a-z0-9_.-]*$' AND "version" >= 1);
ALTER TABLE "document_counters" ADD CONSTRAINT "document_counters_chk" CHECK ("last_value" >= 0 AND "key" ~ '^[a-z][a-z0-9_.-]{0,63}$');

-- One global counter per key (branch_id IS NULL); (key, branch_id) uniqueness above only covers non-null branches.
CREATE UNIQUE INDEX "document_counters_key_global_key" ON "document_counters"("key") WHERE "branch_id" IS NULL;

-- Append-only audit trail.
CREATE FUNCTION "tenant_reject_mutation"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION '% is append-only (% not allowed)', TG_TABLE_NAME, TG_OP;
END;
$$;
CREATE TRIGGER "audit_logs_append_only" BEFORE UPDATE OR DELETE ON "audit_logs"
  FOR EACH ROW EXECUTE FUNCTION "tenant_reject_mutation"();

-- System roles cannot be deleted, renamed or un-flagged.
CREATE FUNCTION "tenant_protect_system_roles"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD."is_system" THEN
    IF TG_OP = 'DELETE' THEN
      RAISE EXCEPTION 'system role % cannot be deleted', OLD."name";
    END IF;
    IF NEW."name" IS DISTINCT FROM OLD."name" OR NEW."name_norm" IS DISTINCT FROM OLD."name_norm" OR NEW."is_system" IS DISTINCT FROM OLD."is_system" THEN
      RAISE EXCEPTION 'system role % cannot be renamed or un-flagged', OLD."name";
    END IF;
  END IF;
  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END;
$$;
CREATE TRIGGER "roles_protect_system" BEFORE UPDATE OR DELETE ON "roles"
  FOR EACH ROW EXECUTE FUNCTION "tenant_protect_system_roles"();

-- A user must be able to access its main branch unless it has access to all branches.
-- Deferred to COMMIT so a user and its branch-access rows can be written in one transaction, in any order.
CREATE FUNCTION "tenant_check_user_branch_access"() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  ids uuid[];
  bad uuid;
BEGIN
  IF TG_TABLE_NAME = 'users' THEN
    ids := ARRAY[NEW."id"];
  ELSIF TG_OP = 'DELETE' THEN
    ids := ARRAY[OLD."user_id"];
  ELSE
    ids := ARRAY[OLD."user_id", NEW."user_id"];
  END IF;
  SELECT u."id" INTO bad FROM "users" u
   WHERE u."id" = ANY (ids) AND NOT u."all_branches"
     AND NOT EXISTS (SELECT 1 FROM "user_branch_access" a WHERE a."user_id" = u."id" AND a."branch_id" = u."main_branch_id")
   LIMIT 1;
  IF bad IS NOT NULL THEN
    RAISE EXCEPTION 'user % must have access to its main branch unless it has access to all branches', bad;
  END IF;
  RETURN NULL;
END;
$$;
CREATE CONSTRAINT TRIGGER "users_main_branch_access_chk" AFTER INSERT OR UPDATE OF "main_branch_id", "all_branches" ON "users"
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION "tenant_check_user_branch_access"();
CREATE CONSTRAINT TRIGGER "user_branch_access_main_chk" AFTER UPDATE OR DELETE ON "user_branch_access"
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION "tenant_check_user_branch_access"();

-- Safe numbering. The increment is a single atomic UPSERT: concurrent callers queue on the counter row, no number is
-- issued twice, and a rolled-back caller releases its number (gap-free). Trade-off: callers for the same key serialise.
CREATE FUNCTION "next_document_number"(p_key text, p_branch uuid DEFAULT NULL) RETURNS bigint LANGUAGE plpgsql AS $$
DECLARE
  v bigint;
BEGIN
  IF p_branch IS NULL THEN
    INSERT INTO "document_counters" ("id", "key", "branch_id", "last_value", "updated_at")
      VALUES (gen_random_uuid(), p_key, NULL, 1, now())
      ON CONFLICT ("key") WHERE "branch_id" IS NULL
      DO UPDATE SET "last_value" = "document_counters"."last_value" + 1, "updated_at" = now()
      RETURNING "last_value" INTO v;
  ELSE
    INSERT INTO "document_counters" ("id", "key", "branch_id", "last_value", "updated_at")
      VALUES (gen_random_uuid(), p_key, p_branch, 1, now())
      ON CONFLICT ("key", "branch_id")
      DO UPDATE SET "last_value" = "document_counters"."last_value" + 1, "updated_at" = now()
      RETURNING "last_value" INTO v;
  END IF;
  RETURN v;
END;
$$;

-- Raises a counter to at least p_value (never lowers it). Used when importing legacy data so numbering continues after the highest existing number.
CREATE FUNCTION "bump_document_counter_to"(p_key text, p_value bigint, p_branch uuid DEFAULT NULL) RETURNS bigint LANGUAGE plpgsql AS $$
DECLARE
  v bigint;
BEGIN
  IF p_branch IS NULL THEN
    INSERT INTO "document_counters" ("id", "key", "branch_id", "last_value", "updated_at")
      VALUES (gen_random_uuid(), p_key, NULL, p_value, now())
      ON CONFLICT ("key") WHERE "branch_id" IS NULL
      DO UPDATE SET "last_value" = GREATEST("document_counters"."last_value", EXCLUDED."last_value"), "updated_at" = now()
      RETURNING "last_value" INTO v;
  ELSE
    INSERT INTO "document_counters" ("id", "key", "branch_id", "last_value", "updated_at")
      VALUES (gen_random_uuid(), p_key, p_branch, p_value, now())
      ON CONFLICT ("key", "branch_id")
      DO UPDATE SET "last_value" = GREATEST("document_counters"."last_value", EXCLUDED."last_value"), "updated_at" = now()
      RETURNING "last_value" INTO v;
  END IF;
  RETURN v;
END;
$$;
