# Gatekeeper backend API

The base Compose file publishes the web service. The test override also exposes the API on a randomly assigned loopback port. Send a bearer token with every `/v1` request. Retrieve the machine-readable OpenAPI 3.1 contract from `GET /v1/openapi.json`. Its schemas come from the same contracts package as the request validators.

## Access

| Minimum role | Actions |
| --- | --- |
| Reader | Postings and revisions, classification status and history, submission progress, policies and OpenAPI |
| Analyst | Reader access, posting creation, single and batch classification, operational counts and evaluation aggregates |
| Editor | Analyst access, policy draft creation and editing |
| Publisher | Editor access, policy publication and policy backfills |

Credentials are configured as a JSON array of named actors with unique roles and token digests in the API's `GATEKEEPER_API_CREDENTIALS` environment variable. Generate each bearer token with `openssl rand -hex 32`, hash it with `printf %s "$token" | shasum -a 256`, and store the token privately. The API receives only the SHA-256 digest. The role is an attribute of each credential. This is a single internal workspace with shared access to submitted postings. Rotate tokens by updating the digest and restarting the API. Use TLS when proxying the API through a network.

Existing foundation endpoints serve the status page and infrastructure checks. They are exposed on the private network by default. The infrastructure smoke path exercises its own queue and cannot invoke inference. The analyst backend accepts bearer credentials explicitly on each request. The browser signs in at `/sign-in` and sends a signed HTTP-only session cookie to Next.js. The cookie contains an actor and expiry. The web service resolves the actor to an individual upstream bearer credential on the server. The Next.js proxy validates the exact origin for mutations and delegates authorization to NestJS. Configure the account mapping and HTTPS origin using [the README](../README.md).

## Paths

| Method and path | Response |
| --- | --- |
| `GET /v1/me`, `GET /v1/execution` | Authenticated actor and role, and the current inference mode and execution configuration. |
| `GET /v1/postings` | Latest source revisions with current decision and processing summaries. Supports `after`, `limit`, `q`, `source`, `label` (including `UNCLASSIFIED`), `section`, `status`, `policyVersionId` and `sort` (`asc` or `desc` by posting ID). Current means the selected or active policy with the current model configuration. |
| `GET /v1/postings/{id}` | Latest source revision |
| `GET /v1/postings/{id}/revisions/{revisionId}` | Exact historical source text for evidence offsets |
| `POST /v1/postings` | 201 for a manual posting. Provide `sourceId` and all 16 source fields as strings. Reusing the same ID with identical content returns the saved posting. Different content returns 409. |
| `POST /v1/postings/{id}/classifications` | 202 with a submission ID, status URL and one job ID |
| `POST /v1/classifications/batch` | 202 with the same receipt and up to 100 job IDs |
| `POST /v1/backfills` | 202 for a publisher's bounded reclassification under an explicit published snapshot |
| `GET /v1/processing-jobs`, `GET /v1/submissions` | Cursor-paged durable job and submission lists, newest first. Jobs support filters by workload, state and posting ID. Submissions support workload filtering. |
| `GET /v1/submissions/{id}` | Counts, item statuses, target snapshot, actor, timestamp and backfill reason |
| `GET /v1/classifications/{id}` | Durable job status, sanitized attempts and result when available |
| `GET /v1/postings/{id}/classifications/current` | A result for the latest revision, active policy and current execution configuration, or `{"result":null}` |
| `GET /v1/postings/{id}/classifications` | Page of immutable results across revisions and policy/model configurations |
| `GET /v1/policies` | Page of policies with active version IDs |
| `GET /v1/policies/{slug}/versions` | Page of policy version metadata |
| `GET /v1/policies/{slug}/versions/{version}` | Version content, or the active version when `version` is `active` |
| `GET /v1/policies/{slug}/compare?from=v1&to=v2` | Both versions with ordered sections and output rules |
| `POST /v1/policies/{slug}/versions` | 201 for a new draft |
| `PATCH /v1/policies/{slug}/versions/{version}` | Replaced draft content with an incremented draft revision |
| `POST /v1/policies/{slug}/versions/{version}/publish` | Immutable snapshot with hash, publisher and publication time |
| `GET /v1/operations` | Classification counts by lane and state, current label counts, active policy version, execution profile and aggregate live-attempt usage |
| `GET /v1/evaluations` | Page of stored run metadata, policy, configuration and aggregate metrics. An empty database returns an empty page. |
| `GET /v1/evaluation-reports` | Aggregate-only official holdout, development, synthetic and routing experiment reports. Analyst access required. |

Status codes include 400 for malformed inputs, 401 for invalid or missing credentials, 403 for insufficient permissions, 404 for absent resources and 409 for conflicting mutations. A submission quota of 120 requested items per actor per rolling minute returns 429 on exhaustion. Idempotent replays of an existing submission return its original receipt. The app uses UUID cursors and returns `next: null` at the end of a page.

## Submit and poll

A single submission body is `{"key":"<new UUID>"}`. Include `policyVersionId` to target a specific published snapshot, or let the API resolve the current active version during the transaction. Batch bodies also include `postingIds`. Backfills require `postingIds`, `policyVersionId` and a short audit `reason`. Send `expectedMode` when confirming inference in the browser. A mode change before a new submission returns 409. The key is scoped to the actor and bound to the request. Reuse it after an ambiguous response. If two receipts cover the same pinned inputs, both refer to the same job, including its terminal state.

Poll `statusUrl` for counts and GET an individual job for diagnostic details. State progresses through `PENDING`, `QUEUED`, `RUNNING`, optional `RETRYING`, and terminal `SUCCEEDED` or `FAILED`. Failed jobs have an error code and a null result. A current result can be absent while an older one is still available in history. Use job IDs for processing status and posting IDs for business output identity. Original dataset source IDs remain in `sourceId`.

For the synthetic policy demo, the v2 job's `result.output` includes `"label":"VIOLATING"`, `"policy_sections":["§6"]` and `"policy_version":"v2"`. Its `result.evidence` points at the exact subscription quote in `description`. The integration fixture puts an emoji and a space before the quote, yielding offset 3 measured in UTF-16 code units. Retrieve source text by the result's `postingRevisionId` and render it as plain text. The same posting's v1 output remains in history with `ALLOWED`. These are deterministic mock outcomes.

## Publish

Creating a draft requires a version name, title, description, exceptions, ordered sections and output rules. Editing requires the current `draftRevision` and replaces the editable content. Publishing requires the expected `draftRevision`. A stale edit, stale publish or edit to a published version returns 409. Each published snapshot pins its output rules. The seeded v1 uses the existing hash-bound §5 review-only rules.
