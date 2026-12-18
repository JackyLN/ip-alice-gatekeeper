-- CreateEnum
CREATE TYPE "Workload" AS ENUM ('LIVE', 'BATCH', 'BACKFILL');

-- AlterEnum
ALTER TYPE "ProcessingStatus" ADD VALUE 'RETRYING';

-- AlterTable
ALTER TABLE "PolicyVersion" ADD COLUMN     "outputRules" JSONB,
ADD COLUMN     "publishedBy" TEXT;

-- AlterTable
ALTER TABLE "ProcessingJob" ADD COLUMN     "leaseToken" TEXT,
ADD COLUMN     "leaseUntil" TIMESTAMP(3),
ADD COLUMN     "nextDispatchAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "workload" "Workload";

-- AlterTable
ALTER TABLE "ClassificationAttempt" ADD COLUMN     "trace" JSONB;

-- AlterTable
ALTER TABLE "ClassificationResult" ADD COLUMN     "output" JSONB;

-- CreateTable
CREATE TABLE "ClassificationSubmission" (
    "id" TEXT NOT NULL DEFAULT (gen_random_uuid())::text,
    "actor" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "fingerprint" TEXT NOT NULL,
    "reason" TEXT,
    "workload" "Workload" NOT NULL,
    "policyVersionId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ClassificationSubmission_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SubmissionItem" (
    "submissionId" TEXT NOT NULL,
    "jobId" TEXT NOT NULL,

    CONSTRAINT "SubmissionItem_pkey" PRIMARY KEY ("submissionId","jobId")
);

-- CreateTable
CREATE TABLE "ProviderReservation" (
    "id" TEXT NOT NULL DEFAULT (gen_random_uuid())::text,
    "provider" TEXT NOT NULL,
    "budgetId" TEXT NOT NULL,
    "background" BOOLEAN NOT NULL,
    "reservedNano" BIGINT NOT NULL,
    "tokens" INTEGER NOT NULL,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "releasedAt" TIMESTAMP(3),

    CONSTRAINT "ProviderReservation_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ClassificationSubmission_actor_key_key" ON "ClassificationSubmission"("actor", "key");

-- CreateIndex
CREATE INDEX "SubmissionItem_jobId_idx" ON "SubmissionItem"("jobId");

-- CreateIndex
CREATE INDEX "ProviderReservation_provider_startedAt_idx" ON "ProviderReservation"("provider", "startedAt");

-- CreateIndex
CREATE INDEX "ProviderReservation_provider_budgetId_idx" ON "ProviderReservation"("provider", "budgetId");

-- CreateIndex
CREATE INDEX "ProcessingJob_workload_status_nextDispatchAt_idx" ON "ProcessingJob"("workload", "status", "nextDispatchAt");

-- CreateIndex
CREATE INDEX "ProcessingJob_kind_status_leaseUntil_idx" ON "ProcessingJob"("kind", "status", "leaseUntil");

-- CreateIndex
CREATE UNIQUE INDEX "ProcessingJob_postingRevisionId_policyVersionId_configurati_key" ON "ProcessingJob"("postingRevisionId", "policyVersionId", "configurationId");

-- AddForeignKey
ALTER TABLE "ClassificationSubmission" ADD CONSTRAINT "ClassificationSubmission_policyVersionId_fkey" FOREIGN KEY ("policyVersionId") REFERENCES "PolicyVersion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SubmissionItem" ADD CONSTRAINT "SubmissionItem_submissionId_fkey" FOREIGN KEY ("submissionId") REFERENCES "ClassificationSubmission"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SubmissionItem" ADD CONSTRAINT "SubmissionItem_jobId_fkey" FOREIGN KEY ("jobId") REFERENCES "ProcessingJob"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Keep the identities of existing and new jobs fixed after submission.
CREATE FUNCTION guard_job_inputs() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF ROW(OLD."kind", OLD."postingRevisionId", OLD."policyVersionId", OLD."configurationId")
     IS DISTINCT FROM ROW(NEW."kind", NEW."postingRevisionId", NEW."policyVersionId", NEW."configurationId") THEN
    RAISE EXCEPTION 'Processing job inputs are immutable';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER processing_job_pin BEFORE UPDATE ON "ProcessingJob"
FOR EACH ROW EXECUTE FUNCTION guard_job_inputs();
