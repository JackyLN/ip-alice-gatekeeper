-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "PolicyState" AS ENUM ('DRAFT', 'PUBLISHED');

-- CreateEnum
CREATE TYPE "ProcessingKind" AS ENUM ('INFRASTRUCTURE_SMOKE', 'CLASSIFICATION');

-- CreateEnum
CREATE TYPE "ProcessingStatus" AS ENUM ('PENDING', 'QUEUED', 'RUNNING', 'SUCCEEDED', 'FAILED');

-- CreateEnum
CREATE TYPE "BusinessLabel" AS ENUM ('VIOLATING', 'ALLOWED', 'NEEDS_REVIEW');

-- CreateTable
CREATE TABLE "DatasetImport" (
    "id" TEXT NOT NULL,
    "revision" TEXT NOT NULL,
    "checksum" TEXT NOT NULL,
    "sourceCount" INTEGER NOT NULL,
    "count" INTEGER NOT NULL,
    "importedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DatasetImport_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "JobPosting" (
    "id" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "sourceId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "JobPosting_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PostingRevision" (
    "id" TEXT NOT NULL,
    "postingId" TEXT NOT NULL,
    "revision" INTEGER NOT NULL,
    "fields" JSONB NOT NULL,
    "sourceHash" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PostingRevision_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Policy" (
    "id" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "activeVersionId" TEXT,

    CONSTRAINT "Policy_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PolicyVersion" (
    "id" TEXT NOT NULL,
    "policyId" TEXT NOT NULL,
    "version" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "exceptions" TEXT[],
    "state" "PolicyState" NOT NULL DEFAULT 'DRAFT',
    "draftRevision" INTEGER NOT NULL DEFAULT 1,
    "contentHash" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "publishedAt" TIMESTAMP(3),

    CONSTRAINT "PolicyVersion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PolicySection" (
    "id" TEXT NOT NULL,
    "versionId" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "title" TEXT NOT NULL,
    "rule" TEXT NOT NULL,

    CONSTRAINT "PolicySection_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ModelConfiguration" (
    "id" TEXT NOT NULL,
    "fingerprint" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "model" TEXT NOT NULL,
    "prompt" TEXT NOT NULL,
    "settings" JSONB NOT NULL,

    CONSTRAINT "ModelConfiguration_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProcessingJob" (
    "id" TEXT NOT NULL,
    "kind" "ProcessingKind" NOT NULL,
    "status" "ProcessingStatus" NOT NULL DEFAULT 'PENDING',
    "postingRevisionId" TEXT,
    "policyVersionId" TEXT,
    "configurationId" TEXT,
    "attemptsMade" INTEGER NOT NULL DEFAULT 0,
    "errorCode" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "finishedAt" TIMESTAMP(3),

    CONSTRAINT "ProcessingJob_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ClassificationAttempt" (
    "id" TEXT NOT NULL,
    "jobId" TEXT NOT NULL,
    "number" INTEGER NOT NULL,
    "startedAt" TIMESTAMP(3) NOT NULL,
    "finishedAt" TIMESTAMP(3),
    "latencyMs" INTEGER,
    "inputTokens" INTEGER,
    "outputTokens" INTEGER,
    "costUsd" DECIMAL(12,8),
    "errorCode" TEXT,

    CONSTRAINT "ClassificationAttempt_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ClassificationResult" (
    "id" TEXT NOT NULL,
    "jobId" TEXT NOT NULL,
    "postingRevisionId" TEXT NOT NULL,
    "policyVersionId" TEXT NOT NULL,
    "configurationId" TEXT NOT NULL,
    "label" "BusinessLabel" NOT NULL,
    "policySections" TEXT[],
    "evidence" JSONB NOT NULL,
    "rationale" TEXT NOT NULL,
    "confidence" DOUBLE PRECISION NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ClassificationResult_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EvaluationRun" (
    "id" TEXT NOT NULL,
    "datasetRevision" TEXT NOT NULL,
    "partitionHash" TEXT NOT NULL,
    "codeRevision" TEXT NOT NULL,
    "policyVersionId" TEXT NOT NULL,
    "configurationId" TEXT NOT NULL,
    "status" "ProcessingStatus" NOT NULL DEFAULT 'PENDING',
    "startedAt" TIMESTAMP(3),
    "finishedAt" TIMESTAMP(3),
    "metrics" JSONB,

    CONSTRAINT "EvaluationRun_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EvaluationResult" (
    "id" TEXT NOT NULL,
    "runId" TEXT NOT NULL,
    "sourceId" TEXT NOT NULL,
    "label" "BusinessLabel",
    "errorCode" TEXT,
    "latencyMs" INTEGER,
    "costUsd" DECIMAL(12,8),

    CONSTRAINT "EvaluationResult_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "JobPosting_source_sourceId_key" ON "JobPosting"("source", "sourceId");

-- CreateIndex
CREATE UNIQUE INDEX "PostingRevision_postingId_revision_key" ON "PostingRevision"("postingId", "revision");

-- CreateIndex
CREATE UNIQUE INDEX "PostingRevision_postingId_sourceHash_key" ON "PostingRevision"("postingId", "sourceHash");

-- CreateIndex
CREATE UNIQUE INDEX "Policy_slug_key" ON "Policy"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "Policy_id_activeVersionId_key" ON "Policy"("id", "activeVersionId");

-- CreateIndex
CREATE UNIQUE INDEX "PolicyVersion_policyId_version_key" ON "PolicyVersion"("policyId", "version");

-- CreateIndex
CREATE UNIQUE INDEX "PolicyVersion_policyId_id_key" ON "PolicyVersion"("policyId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "PolicySection_versionId_key_key" ON "PolicySection"("versionId", "key");

-- CreateIndex
CREATE UNIQUE INDEX "PolicySection_versionId_position_key" ON "PolicySection"("versionId", "position");

-- CreateIndex
CREATE UNIQUE INDEX "ModelConfiguration_fingerprint_key" ON "ModelConfiguration"("fingerprint");

-- CreateIndex
CREATE INDEX "ProcessingJob_kind_status_createdAt_idx" ON "ProcessingJob"("kind", "status", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "ProcessingJob_id_postingRevisionId_policyVersionId_configur_key" ON "ProcessingJob"("id", "postingRevisionId", "policyVersionId", "configurationId");

-- CreateIndex
CREATE UNIQUE INDEX "ClassificationAttempt_jobId_number_key" ON "ClassificationAttempt"("jobId", "number");

-- CreateIndex
CREATE UNIQUE INDEX "ClassificationResult_jobId_key" ON "ClassificationResult"("jobId");

-- CreateIndex
CREATE INDEX "ClassificationResult_policyVersionId_label_createdAt_idx" ON "ClassificationResult"("policyVersionId", "label", "createdAt");

-- CreateIndex
CREATE INDEX "ClassificationResult_policySections_idx" ON "ClassificationResult" USING GIN ("policySections");

-- CreateIndex
CREATE UNIQUE INDEX "ClassificationResult_jobId_postingRevisionId_policyVersionI_key" ON "ClassificationResult"("jobId", "postingRevisionId", "policyVersionId", "configurationId");

-- CreateIndex
CREATE UNIQUE INDEX "ClassificationResult_postingRevisionId_policyVersionId_conf_key" ON "ClassificationResult"("postingRevisionId", "policyVersionId", "configurationId");

-- CreateIndex
CREATE UNIQUE INDEX "EvaluationResult_runId_sourceId_key" ON "EvaluationResult"("runId", "sourceId");

-- AddForeignKey
ALTER TABLE "PostingRevision" ADD CONSTRAINT "PostingRevision_postingId_fkey" FOREIGN KEY ("postingId") REFERENCES "JobPosting"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Policy" ADD CONSTRAINT "Policy_id_activeVersionId_fkey" FOREIGN KEY ("id", "activeVersionId") REFERENCES "PolicyVersion"("policyId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "PolicyVersion" ADD CONSTRAINT "PolicyVersion_policyId_fkey" FOREIGN KEY ("policyId") REFERENCES "Policy"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PolicySection" ADD CONSTRAINT "PolicySection_versionId_fkey" FOREIGN KEY ("versionId") REFERENCES "PolicyVersion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProcessingJob" ADD CONSTRAINT "ProcessingJob_postingRevisionId_fkey" FOREIGN KEY ("postingRevisionId") REFERENCES "PostingRevision"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProcessingJob" ADD CONSTRAINT "ProcessingJob_policyVersionId_fkey" FOREIGN KEY ("policyVersionId") REFERENCES "PolicyVersion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProcessingJob" ADD CONSTRAINT "ProcessingJob_configurationId_fkey" FOREIGN KEY ("configurationId") REFERENCES "ModelConfiguration"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClassificationAttempt" ADD CONSTRAINT "ClassificationAttempt_jobId_fkey" FOREIGN KEY ("jobId") REFERENCES "ProcessingJob"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClassificationResult" ADD CONSTRAINT "ClassificationResult_jobId_postingRevisionId_policyVersion_fkey" FOREIGN KEY ("jobId", "postingRevisionId", "policyVersionId", "configurationId") REFERENCES "ProcessingJob"("id", "postingRevisionId", "policyVersionId", "configurationId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClassificationResult" ADD CONSTRAINT "ClassificationResult_postingRevisionId_fkey" FOREIGN KEY ("postingRevisionId") REFERENCES "PostingRevision"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClassificationResult" ADD CONSTRAINT "ClassificationResult_policyVersionId_fkey" FOREIGN KEY ("policyVersionId") REFERENCES "PolicyVersion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClassificationResult" ADD CONSTRAINT "ClassificationResult_configurationId_fkey" FOREIGN KEY ("configurationId") REFERENCES "ModelConfiguration"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EvaluationRun" ADD CONSTRAINT "EvaluationRun_policyVersionId_fkey" FOREIGN KEY ("policyVersionId") REFERENCES "PolicyVersion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EvaluationRun" ADD CONSTRAINT "EvaluationRun_configurationId_fkey" FOREIGN KEY ("configurationId") REFERENCES "ModelConfiguration"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EvaluationResult" ADD CONSTRAINT "EvaluationResult_runId_fkey" FOREIGN KEY ("runId") REFERENCES "EvaluationRun"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Section mutations lock their parent, serializing them with publication.
CREATE FUNCTION guard_policy_section() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  version_key TEXT;
  version_state "PolicyState";
BEGIN
  FOR version_key IN SELECT DISTINCT id FROM unnest(
    CASE TG_OP WHEN 'INSERT' THEN ARRAY[NEW."versionId"]
               WHEN 'DELETE' THEN ARRAY[OLD."versionId"]
               ELSE ARRAY[OLD."versionId", NEW."versionId"] END
  ) AS ids(id) ORDER BY id LOOP
    SELECT "state" INTO version_state FROM "PolicyVersion" WHERE "id" = version_key FOR UPDATE;
    IF version_state = 'PUBLISHED' THEN
      RAISE EXCEPTION 'Published policy sections are immutable';
    END IF;
  END LOOP;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER policy_section_mutation BEFORE INSERT OR UPDATE OR DELETE ON "PolicySection"
FOR EACH ROW EXECUTE FUNCTION guard_policy_section();

ALTER TABLE "PolicyVersion"
ADD CONSTRAINT policy_publication_metadata CHECK (
  ("state" = 'PUBLISHED' AND "publishedAt" IS NOT NULL AND "contentHash" ~ '^[0-9a-f]{64}$' AND "contentHash" IS NOT NULL)
  OR ("state" = 'DRAFT' AND "publishedAt" IS NULL AND "contentHash" IS NULL)
);

CREATE FUNCTION guard_policy_publication() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP <> 'INSERT' AND OLD."state" = 'PUBLISHED' THEN
    RAISE EXCEPTION 'Published policy versions are immutable';
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  IF NEW."state" = 'PUBLISHED' AND NOT EXISTS (
    SELECT 1 FROM "PolicySection" WHERE "versionId" = NEW.id
  ) THEN
    RAISE EXCEPTION 'Published policy versions require sections';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER policy_version_mutation BEFORE INSERT OR UPDATE OR DELETE ON "PolicyVersion"
FOR EACH ROW EXECUTE FUNCTION guard_policy_publication();

CREATE FUNCTION require_published_active_policy() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW."activeVersionId" IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM "PolicyVersion" WHERE "id" = NEW."activeVersionId" AND "policyId" = NEW.id AND "state" = 'PUBLISHED'
  ) THEN
    RAISE EXCEPTION 'An active policy must reference its own published version';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER policy_activation BEFORE INSERT OR UPDATE OF "activeVersionId" ON "Policy"
FOR EACH ROW EXECUTE FUNCTION require_published_active_policy();

CREATE FUNCTION reject_immutable_row_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION '% rows are immutable', TG_TABLE_NAME;
END;
$$;

CREATE TRIGGER posting_revision_immutable BEFORE UPDATE OR DELETE ON "PostingRevision"
FOR EACH ROW EXECUTE FUNCTION reject_immutable_row_change();

CREATE TRIGGER classification_result_immutable BEFORE UPDATE OR DELETE ON "ClassificationResult"
FOR EACH ROW EXECUTE FUNCTION reject_immutable_row_change();

CREATE TRIGGER model_configuration_immutable BEFORE UPDATE OR DELETE ON "ModelConfiguration"
FOR EACH ROW EXECUTE FUNCTION reject_immutable_row_change();

ALTER TABLE "ProcessingJob" ADD CONSTRAINT processing_job_input CHECK (
  ("kind" = 'CLASSIFICATION' AND "postingRevisionId" IS NOT NULL AND "policyVersionId" IS NOT NULL AND "configurationId" IS NOT NULL)
  OR ("kind" = 'INFRASTRUCTURE_SMOKE' AND "postingRevisionId" IS NULL AND "policyVersionId" IS NULL AND "configurationId" IS NULL)
);

ALTER TABLE "ClassificationResult" ADD CONSTRAINT confidence_in_range CHECK ("confidence" BETWEEN 0 AND 1);
