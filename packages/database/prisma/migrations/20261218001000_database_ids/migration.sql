-- Generate IDs at PostgreSQL, including native upserts on composite relations.
ALTER TABLE "JobPosting" ALTER COLUMN "id" SET DEFAULT gen_random_uuid()::text;
ALTER TABLE "PostingRevision" ALTER COLUMN "id" SET DEFAULT gen_random_uuid()::text;
ALTER TABLE "Policy" ALTER COLUMN "id" SET DEFAULT gen_random_uuid()::text;
ALTER TABLE "PolicyVersion" ALTER COLUMN "id" SET DEFAULT gen_random_uuid()::text;
ALTER TABLE "PolicySection" ALTER COLUMN "id" SET DEFAULT gen_random_uuid()::text;
ALTER TABLE "ModelConfiguration" ALTER COLUMN "id" SET DEFAULT gen_random_uuid()::text;
ALTER TABLE "ProcessingJob" ALTER COLUMN "id" SET DEFAULT gen_random_uuid()::text;
ALTER TABLE "ClassificationAttempt" ALTER COLUMN "id" SET DEFAULT gen_random_uuid()::text;
ALTER TABLE "ClassificationResult" ALTER COLUMN "id" SET DEFAULT gen_random_uuid()::text;
ALTER TABLE "EvaluationRun" ALTER COLUMN "id" SET DEFAULT gen_random_uuid()::text;
ALTER TABLE "EvaluationResult" ALTER COLUMN "id" SET DEFAULT gen_random_uuid()::text;
