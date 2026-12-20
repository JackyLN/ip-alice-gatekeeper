# Gatekeeper specification

Gatekeeper helps a Trust & Safety analyst decide whether a job ad complies with the current recruitment fraud policy. The analyst browses and filters postings, investigates exact evidence and uncertainty, and compares the effect of a policy publication. A marketplace caller submits ads and retrieves results. A policy editor drafts and publishes changes, and an operator manages processing and offline evaluations.

The local ALICE assignment is authoritative. P0 rows below are employer requirements unless marked **project**. P1 rows are agreed project scope after the core journey. P2 covers optional enhancements. Phase 4 adds the analyst application and same-origin browser session over the Phase 3 API and BullMQ worker. [Roadmap](PLANS.md) The table specifies final acceptance.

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

The implemented single-workspace API uses scoped bearer tokens, four cumulative roles, cursor pagination and shared Zod schemas for bounded requests and OpenAPI. Role checks precede business operations. The API limits submitted items per actor and provider admission limits live requests across workers. Operational endpoints expose gold-free posting fields and stored evaluation aggregates. The analyst UI uses HTTP-only signed sessions and same-origin mutation checks. The backend verifies each actor and permission. [API contracts](docs/api.md)

The analyst browses server-filtered postings, inspects exact evidence in the split view, and opens the original revision for a historical decision. The policy journey is active version → draft → review diff and publish → rerun a sample → compare historical decisions. Review status remains visible with text. The evaluation view shows measured metrics and error examples only when a report is available.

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
    ClassificationSubmission ||--o{ SubmissionItem : groups
    ProcessingJob ||--o{ SubmissionItem : shares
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

Store source keys uniquely, index by label, section, version, status and time for listing, and constrain final results by revision, policy snapshot and execution configuration. Record costs, timings and sanitized validation states on attempts. Use submission groups with item records referencing shared processing jobs. Keep official row-level evaluation outputs in a restricted store and export selected report artifacts for the UI. Add analyst reviews only if implemented. Use ordered Prisma migrations and a single coordinated migration run before dependents start. Seed idempotently.

PostgreSQL stores the durable dispatch marker in the same transaction as job submission. A bounded reconciler publishes identifiers with deterministic BullMQ job IDs. It republishes stale queued records and recovers expired running leases. The terminal state, attempt and result commit in one fenced transaction. A worker interrupted after a provider accepts a request may spend again on replay. Provider admission durably reserves each attempt against independent provider ceilings and preserves live headroom. Live, batch and backfill use separate queues. Evaluation remains an isolated offline workflow. Surface exhausted work as a technical failure with no business label. [Phase 3 plan](docs/plans/phase-3-backend.md)

Use [EVALUATION.md](EVALUATION.md) for scoring and holdout isolation, [DESIGN_SYSTEM.md](DESIGN_SYSTEM.md) for UI acceptance and [PLANS.md](PLANS.md) for phase gates.

## Phase 6 acceptance

The Evaluation workspace has separate official, model comparison, error analysis, methodology and supporting-report views. It derives the confusion matrix and distribution from the locked aggregate, uses the common development cohort for strategy comparisons, and labels all replay data. Operational counts come from durable state, with worker usage and cost scoped to recorded live attempts. The evidence view keeps provenance secondary and remains bound to the immutable source revision. Documentation links to the canonical repository guides. [Design and verification plan](docs/plans/phase-6-production-design-and-ui.md)
