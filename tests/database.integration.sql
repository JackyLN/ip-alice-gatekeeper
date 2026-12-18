\set ON_ERROR_STOP on
BEGIN;

DO $$
DECLARE
  policy_key text;
  published_key text;
  section_key text;
  draft_key text;
BEGIN
  SELECT id, "activeVersionId" INTO STRICT policy_key, published_key
  FROM "Policy" WHERE slug = 'recruitment-fraud';

  SELECT id INTO STRICT section_key FROM "PolicySection"
  WHERE "versionId" = published_key AND key = '§5';

  BEGIN
    UPDATE "PolicyVersion" SET title = 'Changed' WHERE id = published_key;
    RAISE EXCEPTION USING ERRCODE = 'P0004', MESSAGE = 'Published mutation succeeded';
  EXCEPTION WHEN SQLSTATE 'P0001' THEN NULL;
  END;

  BEGIN
    DELETE FROM "PolicySection" WHERE id = section_key;
    RAISE EXCEPTION USING ERRCODE = 'P0004', MESSAGE = 'Published section removal succeeded';
  EXCEPTION WHEN SQLSTATE 'P0001' THEN NULL;
  END;

  INSERT INTO "PolicyVersion" ("policyId", version, title, description, exceptions)
  VALUES (policy_key, 'integration-draft', 'Editable', 'Draft', ARRAY[]::text[])
  RETURNING id INTO draft_key;

  INSERT INTO "PolicySection" ("versionId", key, position, title, rule)
  VALUES (draft_key, '§1', 1, 'Draft section', 'Draft rule');

  UPDATE "PolicySection" SET rule = 'Edited draft rule' WHERE "versionId" = draft_key;

  BEGIN
    UPDATE "Policy" SET "activeVersionId" = draft_key WHERE id = policy_key;
    RAISE EXCEPTION USING ERRCODE = 'P0004', MESSAGE = 'Draft activation succeeded';
  EXCEPTION WHEN SQLSTATE 'P0001' THEN NULL;
  END;

  UPDATE "PolicyVersion" SET state = 'PUBLISHED', "publishedAt" = now(),
    "contentHash" = repeat('a', 64) WHERE id = draft_key;
  UPDATE "Policy" SET "activeVersionId" = draft_key WHERE id = policy_key;
END
$$;

ROLLBACK;
