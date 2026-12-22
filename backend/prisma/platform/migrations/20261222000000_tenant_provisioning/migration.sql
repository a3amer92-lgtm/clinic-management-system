-- Phase 5: tenant provisioning. Additive only: no column, constraint, index, trigger or function is dropped or rewritten.

-- AlterTable
ALTER TABLE "tenant_database_connections"
    ADD COLUMN "owner_user" VARCHAR(63),
    ADD COLUMN "owner_password_enc" TEXT;

-- AlterTable
ALTER TABLE "tenant_provisioning_jobs"
    ADD COLUMN "completed_step" "ProvisioningState" NOT NULL DEFAULT 'pending',
    ADD COLUMN "failed_step" "ProvisioningState",
    ADD COLUMN "max_attempts" INTEGER NOT NULL DEFAULT 5,
    ADD COLUMN "next_attempt_at" TIMESTAMPTZ(6),
    ADD COLUMN "version" INTEGER NOT NULL DEFAULT 1,
    ADD COLUMN "payload" JSONB NOT NULL DEFAULT '{}';

-- CreateTable
CREATE TABLE "tenant_provisioning_events" (
    "id" UUID NOT NULL,
    "job_id" UUID NOT NULL,
    "type" VARCHAR(32) NOT NULL,
    "from_state" "ProvisioningState",
    "to_state" "ProvisioningState" NOT NULL,
    "step" "ProvisioningState",
    "attempt" INTEGER NOT NULL,
    "error_code" VARCHAR(96),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "tenant_provisioning_events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "tenant_provisioning_events_job_id_created_at_idx" ON "tenant_provisioning_events"("job_id", "created_at");

-- AddForeignKey
ALTER TABLE "tenant_provisioning_events" ADD CONSTRAINT "tenant_provisioning_events_job_id_fkey" FOREIGN KEY ("job_id") REFERENCES "tenant_provisioning_jobs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- >>> HAND-AUTHORED ADDITIONS (not generated from schema.prisma) <<<
ALTER TABLE "tenant_database_connections" ADD CONSTRAINT "tenant_database_connections_owner_pair_chk"
  CHECK (("owner_user" IS NULL) = ("owner_password_enc" IS NULL));
ALTER TABLE "tenant_provisioning_jobs" ADD CONSTRAINT "tenant_provisioning_jobs_progress_chk"
  CHECK ("max_attempts" > 0 AND "version" >= 1 AND "completed_step" <> 'failed');

CREATE TRIGGER "tenant_provisioning_events_append_only" BEFORE UPDATE OR DELETE ON "tenant_provisioning_events"
  FOR EACH ROW EXECUTE FUNCTION "platform_reject_mutation"();

-- A tenant can never be live without having completed provisioning. NOT VALID: enforced for every new write
-- without failing the migration on rows that predate it.
ALTER TABLE "tenants" ADD CONSTRAINT "tenants_live_requires_provisioned_chk"
  CHECK ("status" NOT IN ('trial', 'active', 'grace') OR "provisioned_at" IS NOT NULL) NOT VALID;
