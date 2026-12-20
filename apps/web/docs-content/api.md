# API reference

The NestJS API exposes authenticated `/v1` routes. The hosted browser app reaches those routes through the Next.js workspace. This reference is public and read-only.

## Roles

| Minimum role | Access |
| --- | --- |
| Reader | Read postings, policies, jobs and their history. |
| Analyst | Add postings and submit single or batch classifications. |
| Editor | Create and edit policy drafts. |
| Publisher | Publish a policy snapshot and submit a bounded backfill. |

When integrating with a private API instance, send a bearer token issued for the appropriate role. Retrieve the machine-readable OpenAPI 3.1 contract from the authenticated `GET /v1/openapi.json` endpoint.

## Postings and classifications

| Method and path | Purpose |
| --- | --- |
| `GET /v1/postings` | List and filter postings. |
| `POST /v1/postings` | Create a posting with a source ID and posting fields. |
| `POST /v1/postings/{id}/classifications` | Classify one existing posting. |
| `POST /v1/classifications/batch` | Submit up to 100 posting IDs. |
| `GET /v1/submissions/{id}` | Get progress and the jobs in a submission. |
| `GET /v1/classifications/{id}` | Inspect an individual job, attempts, and result. |
| `GET /v1/postings/{id}/classifications` | List versioned decisions for a posting. |

Use an application-generated UUID as the request's `key`. Reuse it with the same payload when retrying after an ambiguous response. A successful submission returns HTTP 202 and a status URL. Follow that status URL through the queue to `SUCCEEDED` or `FAILED`. Read the job result for the terminal decision or technical error.

## Policies and backfills

| Method and path | Purpose |
| --- | --- |
| `GET /v1/policies/{slug}/versions/{version}` | Read a policy snapshot. |
| `POST /v1/policies/{slug}/versions` | Create a draft. |
| `PATCH /v1/policies/{slug}/versions/{version}` | Edit a draft using its current draft revision. |
| `POST /v1/policies/{slug}/versions/{version}/publish` | Publish an immutable version. |
| `POST /v1/backfills` | Classify selected postings under a specified published snapshot. |

A backfill records the target policy version and a reason. Earlier decisions remain available under their original versions.
