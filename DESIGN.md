# Gatekeeper production system design

## Architecture

A marketplace caller submits a posting to a NestJS ingestion service behind an AWS Application Load Balancer. The API validates the request and stores the posting revision, active policy snapshot ID and pending processing row in Amazon RDS for PostgreSQL in one transaction. An ECS Fargate dispatcher sends committed work IDs to Amazon SQS. ECS Fargate worker services resolve the pinned inputs, call a hosted model and persist the decision. Analysts use a Next.js app delivered through CloudFront and ECS, with a same-origin route to the API. S3 holds evaluation exports and restricted replay data. Secrets Manager holds provider credentials. CloudWatch and OpenTelemetry track queue age, inference and persistence. The take-home runtime uses Docker Compose and Redis/BullMQ. The production proposal replaces queue transport with SQS for managed durability, independent scaling and explicit dead-letter routing.

```mermaid
flowchart LR
    Marketplace --> ALB
    Analyst --> CloudFront --> Web["Next.js on ECS"] --> ALB
    ALB --> API["NestJS on ECS"]
    API --> RDS[("RDS PostgreSQL")]
    RDS --> Dispatcher["ECS dispatcher"]
    Dispatcher --> Live["SQS live"]
    Dispatcher --> Backfill["SQS batch/backfill"]
    Live --> LW["Reserved live workers"]
    Backfill --> BW["Bounded replay workers"]
    LW --> Model["Hosted model API"]
    BW --> Model
    LW --> RDS
    BW --> RDS
    Live --> DLQ["Dead-letter queues"]
    Backfill --> DLQ
    RDS --> S3["Restricted report exports"]
```

Publishing a policy atomically selects an immutable version for new submissions. Earlier work retains the policy it was queued against. A replay controller enumerates the relevant posting revisions by cursor and enqueues work against the new snapshot, using a unique revision, policy and configuration key. Old decisions remain available for audit and rollback. Queue delivery is at least once. A durable dispatch marker, leases and conditional result writes recover from interrupted dispatch or processing while avoiding duplicate business effects.

The local Phase 3 worker reconciles durable PostgreSQL job records into live, batch and backfill BullMQ lanes. Per-provider transaction locks coordinate rolling request and token caps, concurrency and conservative spending reservations across workers connected to the same database. Background requests use at most half of each request/token allowance. The local backfill accepts explicit chunks of up to 100 IDs and shares a completed decision for matching pinned inputs. At six million items in 30 days the replay alone needs approximately 2.31 successful classifications/s on average, before retries or bursts. The production proposal keeps cursor-based selection outside the API, separates worker pools and measures realistic account quotas, dispatch throughput and ledger contention. [Phase 3 plan](docs/plans/phase-3-backend.md)

## Capacity and failure budget

At 200,000 postings/day, average throughput is 2.31/s and 5× peak is 11.57/s. A 10× peak is 115.74/s. Measure the 60-second p95 SLO from ingestion to persisted label. Start with a design budget of 5 s for dispatch, 10 s for queue and 40 s for inference, leaving 5 s for persistence and slack. Confirm the joint latency distribution under burst load. Track the oldest live message, rate of terminal failures and fraction with valid labels inside 60 s.

With 8 seconds of mean inference service time across attempts as a planning assumption, the 5× peak requires about 93 concurrent slots and 10× growth requires about 926 before headroom. At 2,000 billable tokens per call the respective single-pass peaks are about 694 RPM and 1.39M TPM, and 6,945 RPM and 13.9M TPM. Escalations add requests, tokens and tail latency. Provider token capacity is likely the first limit. Reserve quotas and worker capacity for live traffic. Scale worker tasks using oldest-message age and outstanding work per worker. Cap each lane with distributed request and token budgets. Use short visibility leases with renewal, jittered retries, dead-letter routing and recoverable job state. Replicate read traffic and partition historical records only when measured index, write or storage load warrants it.

A full 30-day replay is six million additional postings at current scale and about 69.4 postings/s if completed in 24 hours. Start with a small shadow sample, replay affected slices if the policy diff supports it, and set the replay window from spare provider capacity. Give backfill its own queue, concurrency limit, budget and publish-level progress. Pause it automatically when live age or provider throttling crosses thresholds. At 10× volume, consider managed provisioned capacity or multiple regional/provider pools with measured consistency, quotas and data-handling terms.

## Economics

Assume 1,600 billed input tokens, 400 billed output tokens and a 25% review escalation rate. These are planning assumptions pending the pilot. Rates in USD per million input/output tokens are $0.17/$0.36 for Groq GPT-OSS 20B and $2.00/$10.00 for OpenAI GPT-6.2 Sol. Costs exclude retries and caching. [Groq price card](https://console.groq.com/docs/model/openai/gpt-oss-20b) · [OpenAI price card](https://developers.openai.com/api/docs/models/gpt-6.2-sol)

| Strategy | Model USD per 1,000 | Model USD per 6M | Model USD with full 30-day replay |
| --- | ---: | ---: | ---: |
| Groq 20B on all postings | 0.416 | 2,496 | 4,992 |
| OpenAI Sol on all postings | 7.200 | 43,200 | 86,400 |
| Groq 20B with 25% Sol escalation | 2.216 | 13,296 | 26,592 |

Allow a separate $1,600/month AWS planning envelope ($600 database and storage, $600 ECS compute, $400 delivery, networking, queues and telemetry). Verify regional pricing under load. At six million postings, this yields a combined estimate of $4,096, $44,800 or $14,896 respectively. The hybrid option adds provider diversity and additional spend and latency on reviewed items. It requires development evidence that the second call improves triage or policy quality.

## Agent behavior and ongoing quality

The harness serializes the exact published policy into the trusted instruction context and sends the posting as untrusted data. It requires structured output, checks schema and section references, and verifies verbatim quote locations against the source. It records rationale and execution telemetry. A bounded semantic escalation offers a second review on the same posting and policy. Technical fallback can be configured independently for exhausted transient errors. Insufficient evidence yields review. A permanent technical error produces a processing failure and can be retried independently of the policy judgment. The harness has no external tools. Apply safety checks to output and render posting content as text.

Measure offline fraud performance, review rate, evidence validity, price and latency. In production, monitor rates by employer/industry/region where data is sufficient, queue failures and changes in evidence and section distributions. Sample allowed, violating and reviewed postings for adjudication and measure agreement and delayed fraud outcomes. Shadow a policy or model on a representative sample with immutable configs, review disagreement slices, then canary under defined quality, spend and latency guardrails. Roll back by moving the active pointer or model configuration while preserving all scored decisions and audit history. [Evaluation protocol](EVALUATION.md)

### Updated development capacity evidence

On the common 31-row Phase 2B cohort, usage-derived costs were approximately $0.27 per 1,000 for Groq, $3.58 for OpenAI and $1.28 for a review-plus-validation hybrid replay. Corresponding monthly active-inference projections at six million were $1,634, $21,492 and $7,689. One full backfill doubles these usage-derived estimates. The replay estimate shares input cohorts and does not measure pipeline latency. The experiment used cue-enriched samples and observed a 22.6% review rate for Groq and that hybrid replay, with 67.7% for OpenAI. Treat these as sensitivity scenarios. At 200,000 daily postings even 22.6% translates to about 45,000 daily reviews before prioritization. The original AWS budget remains a separate planning assumption. [Benchmark economics and workload assumptions](docs/plans/phase-2b-development-benchmark.md#production-scenario-projections)
