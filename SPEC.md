# Gatekeeper specification

Gatekeeper helps a Trust & Safety analyst decide whether a job ad complies with the current recruitment fraud policy. The analyst browses and filters postings, investigates exact evidence and uncertainty, and compares the effect of a policy publication. A marketplace caller submits ads and retrieves results. A policy editor drafts and publishes changes, and an operator manages processing and offline evaluations.

The local ALICE assignment is authoritative. P0 rows below are employer requirements unless marked **project**. P1 rows are agreed project scope after the core journey. P2 covers optional enhancements. Phase 1 implements the foundation and Phase 2 implements the standalone harness and provider integration described in [PLANS.md](PLANS.md). The table specifies final acceptance.

## Requirement coverage and acceptance

| ID | Priority | Assignment reference | Acceptance |
| --- | --- | --- | --- |
| A-01 | P0 | p.3 Part A §1–5 | Deliver about 2–4 pages plus diagrams. Explain named services, model placement and data flow, peak and 10× scaling, first bottleneck, backfill isolation, per-1,000 and monthly cost for two approaches, agent behavior, quality monitoring, drift and rollout. Address 200,000/day, 5× peak, 95% within 60 s, weekly policy changes and possible 30-day relabeling. |
| B-01 | P0 | pp.2–4, Part B §1 and model choice | A language model receives the selected policy at runtime and returns the seven required fields. Validate quotes and section IDs against the exact inputs. |
| B-02 | P0 | p.3, Part B §2 | Submit one ad or a batch, retrieve status and results, and manage policy versions through a documented API. |
| B-03 | P0 | p.3, Part B §3 | Browse labeled ads, filter by label or section, inspect a decision with highlighted evidence, and edit or publish a policy version in a usable analyst UI. |
| B-04 | P0 | pp.2–3, 5, Part B §4 | Use the appendix's 400 IDs. Report fraud precision, recall and F1, confusion matrix with explicit review treatment, cost per 1,000, p50/p95 and 5–10 genuine misclassifications. |
| B-05 | P0 | p.3, Part B §5 | Publish v2 from data, show a reproducible change on a non-holdout example without code changes, and explain historical relabeling. |
| D-01 | P0 | pp.2, 5 | Retain EMSCAD source IDs and fields. Verify all fixed IDs, counts, labels and partition isolation against a pinned revision. |
| P-01 | P0 | p.2 | Seed exact editable v1 policy text and exceptions. Verify all five sections and edge cases against the source. |
| S-01 | P0 | p.4, What to submit | Supply runnable code, README for app, eval and policy demo, DESIGN and RESULTS. Read secrets from environment and provide an example. |
| S-02 | P0 project | p.4 strongly prefers one command | Start the five local runtime services with `docker compose up --build`, with documented preflight configuration and volumes. |
| N-01 | P0 project | Supports B-01/B-02/B-05 | Persist immutable snapshots and results. Deduplicate redelivery, recover interrupted work and distinguish provider failure from analyst review. |
| N-02 | P0 project | Supports B-01/B-03 | Protect paid endpoints and policy changes, use safe text rendering, cap inputs and attempts, and record sanitized execution metadata. |
| E-01 | P0 project | Extends p.2 holdout restriction | Enforce physical partitioning, gold-blind inference and an approved, frozen benchmark configuration. Compare two strategies on development data. |
| U-01 | P1 | Project brief §§9, 21 | Add review filtering, policy history, actual evaluation views, and essential batch progress. Derive operational metrics from stored runs. |
| O-01 | P2 | p.4 nice-to-have and project brief | Consider human review notes, deeper job operations, Hermes or a local model after required flows pass. |

The PDF's suggested one-command start is a project commitment. AWS is preferred in the PDF and selected for the production proposal. The brief adds Compose, deployment preferences, evaluation isolation controls, async runtime and richer analyst operations. No conflict with an employer requirement was found. Full marketplace functionality, multi-tenancy, fine-tuning and tool-enabled agent execution are outside the initial scope.

## Policy and classification

Policy v1 contains §1 advance fee or payment to apply, §2 sensitive personal or financial data and off-platform application completion, §3 money handling or reshipping, §4 clearly disproportionate compensation, and §5 unverifiable employer. §5 alone yields `NEEDS_REVIEW`. A supported violation under §1–§4 yields `VIOLATING`. Plainly stated legitimate commission-only sales can be `ALLOWED`. Remote work alone, a missing logo or missing salary cannot establish a violation. Use `NEEDS_REVIEW` for insufficient evidence. The seed transcribes the wording from page 2, including the general disposition, rule text and edge cases. [Policy v1 seed](policies/recruitment-fraud-v1.json)

Drafts carry policy identity, version, title, description, ordered section IDs, rules and exceptions. Validate unique section IDs and require an expected draft revision when editing or publishing. Publishing in one transaction fixes the content hash, publisher timestamp and active version. Only drafts are editable. Queue submission pins the posting revision, policy snapshot and execution configuration. New decisions preserve prior versions. A development or synthetic scenario adds one policy rule in v2 and verifies changed behavior with the same posting and model configuration.

The external result is `{job_id, label, policy_sections, evidence, rationale, confidence, policy_version}`. IDs and evidence are strings, rationale is one or two sentences, confidence is finite in [0,1] and labeled as model-reported, and labels are `VIOLATING`, `ALLOWED`, `NEEDS_REVIEW`. Verify reported section IDs and verbatim evidence in original text fields. A violation needs a qualifying section and grounded evidence. Use empty arrays when there is no evidence or applicable section. Map quotes to field and UTF-16 offsets, preserving ambiguity when a quote repeats. Render the exact source string with escaped text and highlights. Run per-posting with trusted policy, untrusted posting fields, structured output, no tools, bounded deadlines and a provider interface. Check schema, references and grounding, then retry or escalate within configured budgets. A valid but uncertain business result is review. Exhausted technical failures persist a failure status with attempts and no classification label.

## API and analyst paths

Use shared OpenAPI-described Zod contracts, bounded payloads, cursor pagination and uniform errors with an error code and request ID. No gold labels in operational endpoints. Assume a single analyst workspace with authenticated session and a role check for publishing. Apply same-origin and CSRF protections to mutations, rate and spend limits to paid actions, and authenticated access to evidence and errors.

| Proposed route | Behavior |
| --- | --- |
| `POST /postings`, `POST /postings/batch` | Import or submit, accept an idempotency key, return 202 and a status location. Reusing a key with a different body returns 409. |
| `GET /postings`, `GET /postings/:id`, `GET /postings/:id/classifications` | Browse, filter and retrieve source text and decision history. Table and detail agree on snapshot and status. |
| `GET /policies`, `GET /policies/:id/versions`, `GET /policies/:id/versions/:version` | Show active, draft and historical policy versions. |
| `POST /policies/:id/drafts`, `PATCH /policies/:id/drafts/:draftId`, `POST /policies/:id/drafts/:draftId/publish` | Create, edit and publish with revision checks and immutable snapshots. |
| `POST /classifications/reclassify`, `GET /jobs/:id` | Enqueue an authorized scoped job and inspect processing or batch progress. |
| `GET /evaluation/runs`, `GET /evaluation/runs/:id` | Inspect published run reports and metrics. Official benchmark execution uses a restricted CLI path. |

The core analyst journey is posting list → filtered rows → split-view detail → evidence location. The policy journey is active version → draft → review diff and publish → rerun a sample → compare historical decisions. Review status remains visible with text. The evaluation view shows measured metrics and error examples only when a report is available.

## Data and reliability

```mermaid
erDiagram
    JobPosting ||--o{ PostingRevision : retains
    Policy ||--o{ PolicyVersion : versions
    PolicyVersion ||--o{ PolicySection : contains
    PolicyVersion o|--o| Policy : active_for
    PostingRevision o|--o{ ProcessingJob : submitted
    PolicyVersion o|--o{ ProcessingJob : pinned
    ModelConfiguration o|--o{ ProcessingJob : configured
    ProcessingJob ||--o{ ClassificationAttempt : attempts
    ProcessingJob ||--o| ClassificationResult : records
    PostingRevision ||--o{ ClassificationResult : grounds
    PolicyVersion ||--o{ ClassificationResult : governs
    ModelConfiguration ||--o{ ClassificationResult : configures
    PolicyVersion ||--o{ EvaluationRun : governs
    ModelConfiguration ||--o{ EvaluationRun : configures
    EvaluationRun ||--o{ EvaluationResult : collects
    DatasetImport {
      string id PK
      string revision
      string checksum
      int sourceCount
      int count
    }
```

The Phase 1 schema stores gold-free source fields as JSON on immutable posting revisions. Published policies and sections are guarded in PostgreSQL. Composite foreign keys require each result to match the revision, policy and configuration pinned by its job. Standalone infrastructure jobs have null classification references and cannot create classification results. The evaluation tables are empty.

Store source keys uniquely, index by label, section, version, status and time for listing, and constrain final results by revision, policy snapshot and execution configuration. Record costs, timings and sanitized validation states on attempts. Use parent batch jobs with child items. Keep official row-level evaluation outputs in a restricted store and export selected report artifacts for the UI. Add analyst reviews only if implemented. Use ordered Prisma migrations and a single coordinated migration run before dependents start. Seed idempotently.

Use PostgreSQL as durable state, with dispatch state recorded in the same transaction as submission. Dispatchers claim pending jobs with bounded leases and deterministic BullMQ IDs. Reconcile stale queued or running rows after interruption and guard concurrent writes with an execution lease and database uniqueness. A crash after sending to the model may incur additional provider charges. Worker termination stops new work and drains or lets leases recover. Separate live, batch, backfill and evaluation workloads with reserved live capacity and provider budgets. Store identifiers in queue data. Retry transient failures with bounded exponential backoff and jitter. Surface exhausted work for operator triage. Handle invalid input before enqueue, reject stale policy edits, and keep technical status distinct from the classification lifecycle.

Use [EVALUATION.md](EVALUATION.md) for scoring and holdout isolation, [DESIGN_SYSTEM.md](DESIGN_SYSTEM.md) for UI acceptance and [PLANS.md](PLANS.md) for phase gates.
