# Gatekeeper production system design

## Architecture and responsibility

**Implemented demonstration.** Docker Compose runs Next.js, NestJS and a BullMQ worker with PostgreSQL and Redis. The database owns posting revisions, published policy, job state, attempts, outcomes and spending reservations. Compose defaults to mock inference. A separate local live experiment verified the full application path and an immutable policy backfill in three synthetic calls. Coolify is the proposed host for this same demonstration topology. [Live verification](RESULTS.md#runtime-policy-adaptation) · [Coolify plan](docs/plans/phase-6-production-design-and-ui.md#coolify-deployment-checklist)

**Proposed AWS deployment.** Use an HTTPS Application Load Balancer with private ECS Fargate services across two availability zones. The marketplace calls authenticated NestJS ingestion and reads job status or receives a signed completion notification. The analyst uses Next.js through the same-origin web path. Add AWS WAF managed rules and endpoint rate controls for public exposure. Add CloudFront if static asset delivery warrants it, with authenticated routes excluded from caching. Multi-AZ Amazon RDS PostgreSQL is authoritative. S3 stores encrypted, access-controlled aggregate exports and restricted audit artifacts in separate prefixes with retention rules. Use Secrets Manager and separate task IAM roles. Only inference workers receive provider keys and require provider network access. CloudWatch records queue age, admission wait, end-to-end latency, usage, spend and failure reasons without posting bodies or secrets.

Retain BullMQ on ElastiCache initially to preserve retry, delay and worker behavior. Use dedicated Redis with eviction disabled and retain the database reconciler for durable recovery. SQS Standard becomes attractive when Redis maintenance or queue scaling dominates. It provides managed durability, visibility-timeout renewal and dead-letter queues, with duplicate and out-of-order delivery. Migrate the transport behind the same database job IDs and outbox, map delayed retries and acknowledgement after commit, and keep admission control and fencing in PostgreSQL. Both transports require idempotent effects. Provision one transport per stage.

```mermaid
flowchart LR
    Analyst --> Edge["ALB + WAF"]
    Market["Marketplace"] --> Edge
    Edge --> Web["ECS Next.js"]
    Edge --> API["ECS NestJS"]
    Web --> API
    API --> DB[("Multi-AZ RDS PostgreSQL")]
    DB --> Dispatch["Outbox reconciler"]
    Dispatch --> Queues["ElastiCache BullMQ: live and backfill"]
    Queues --> Work["Separate ECS worker pools"]
    Work --> Providers["Hosted LLM providers"]
    Work --> DB
    DB --> Reports["Restricted S3 exports"]
    Work -.-> CW["CloudWatch"]
    Queues -.-> CW
```

## Request lifecycle and capacity

Validate caller, idempotency key and input size. Commit the immutable revision, pinned policy and configuration, job, and dispatch intent before returning 202. The reconciler queues job IDs. A worker claims a fenced lease, atomically reserves provider capacity and spend, then invokes the harness. The agent receives trusted policy and allowlisted untrusted posting fields in separate messages and has no tools. It requests strict JSON and validates identity, section references and exact quotes with UTF-16 offsets. It writes a valid business decision or a technical failure. Insufficient evidence can yield review. Queue acknowledgement follows the database commit.

```mermaid
sequenceDiagram
    participant Market
    participant API
    participant DB as PostgreSQL
    participant Queue
    participant Worker
    participant LLM
    Market->>API: Submit posting and idempotency key
    API->>DB: Commit revision, pinned inputs and dispatch intent
    API-->>Market: 202 and job ID
    DB->>Queue: Reconciler publishes job ID
    Queue->>Worker: Deliver job
    Worker->>DB: Lease and reserve quota and spend
    Worker->>LLM: Runtime policy and posting fields
    LLM-->>Worker: Structured candidate and usage
    Worker->>DB: Validate and commit outcome under lease
    Worker->>Queue: Acknowledge
    Market->>API: Read terminal decision
```

**Calculated sizing**, using 25% sustained live headroom, one request/posting, 1,600 billed tokens/request (about 1,450 input and 150 output) and 5 seconds mean occupied time as planning assumptions. Slots equal target requests/s × 5, rounded up. RPM equals requests/s × 60. Provider TPM may use requested output limits or another reservation basis. Plan from observed quota accounting, then validate under burst loads.

| Live target | 200k/day | 2M/day |
| --- | ---: | ---: |
| Average / fivefold peak postings per second | 2.31 / 11.57 | 23.15 / 115.74 |
| Dedicated service rate with headroom | 14.47/s | 144.68/s |
| Concurrent live slots | 73 | 724 |
| Provider quota floors, RPM / billed TPM | 869 / 1.39M | 8,681 / 13.89M |
| Local reservation equivalent, worst-case 13,536 tokens/request | 11.75M TPM | 117.50M TPM |
| Ten minutes of peak arrivals if drain stops | 6,945 | 69,445 |

Start with 10 in-flight slots per task as a load-test assumption, or eight/73 live tasks with availability-zone redundancy added as needed. The production objective is a persisted valid label within **60 seconds for 95% of accepted postings**, including review as a valid business decision and counting failures and missed deadlines against the objective. Plan 3 seconds ingestion/dispatch, 10 queue, 40 for admission/inference/validation, 2 commit and 5 slack. Alert below the 10-second live queue-age allocation (about 116/1,158 queued arrivals at peak) and shed or defer new work explicitly on sustained overload. A ten-minute outage is a recovery sizing scenario, not a queue-age target. At peak with 25% spare throughput, clearing that backlog takes roughly 40 minutes. Cap foreground backlog and pause background work long before then. Benchmark submission-to-commit under bursts, failure and mixed traffic. Official latency came from a sequential evaluator and cannot demonstrate this service objective.

At 200k/day, a full 30-day backfill is six million rows. Thirty days, seven days, 72 hours and 24 hours need **2.31, 9.92, 23.15 and 69.44 additional postings/s**, respectively. A seven-day replay alongside reserved live capacity needs 24.39/s, 122 slots, 1,464 RPM and 2.34M billed TPM at baseline. At 10×, rerunning the full 60 million in seven days takes 99.21/s extra, for 243.89/s combined. A weekly full replay requires dedicated capacity or narrower targeting to avoid accumulating work. Provider quotas and analyst capacity are likely first limits. The development Groq account exhausted its daily quota and the application live backfill observed 51.125 seconds of admission wait. Confirm commercial RPM, TPM, daily caps, simultaneous requests and failure policy. In the fallback replay the second-call fraction was 26/75, implying about 301 OpenAI RPM at baseline reserved live throughput and 3,010 RPM at 10×, in addition to the Groq primary capacity. At 1,600 tokens/call those secondary floors are about 0.48M and 4.82M billed TPM. Add retry margins and test burst-correlated escalation.

## Weekly policy publication and recovery

Editors draft and compare versions. A publisher activates an immutable snapshot in one transaction. Existing jobs remain pinned and new submissions resolve the new version. In production, a cursor-based controller previews scope and cost, samples the affected slice, and fills a separate bounded backfill lane. Track the selected revision, policy, execution fingerprint and progress per job. Favor affected-section targeting where it can be justified, with a sample of excluded postings to check blind spots. Roll back the active pointer while retaining historical results and record who authorized each change.

```mermaid
flowchart LR
    Draft --> Diff["Compare and review"] --> Published["Publish immutable snapshot"]
    Published --> Live["New submissions pin active version"]
    Published --> Preview["Scope, sample and budget preview"]
    Preview --> Cursor["Cursor-based backfill"]
    Cursor --> Lane["Background lane with live priority"]
    Lane --> History["Versioned decisions and progress"]
    Published --> Rollback["Restore prior active pointer"]
```

Transient timeouts and throttles use bounded jittered retries, a deadline and the same admission guard. Stop on exhausted budget or persistent authorization/billing failure. Recover stale claims through the database reconciler and reject commits from expired lease holders. Unknown provider dispatches retain their spending reservation. An operational retry may still incur a duplicate provider charge even when result writes are idempotent. Separate dead-letter investigation from analyst review. Stop background admission on oldest-live-job, provider or spend alarms and verify point-in-time database recovery.

```mermaid
flowchart LR
    Claim["Claim and reserve"] --> Result{"Outcome"}
    Result -->|Valid| Commit["Fenced commit and acknowledgement"]
    Result -->|Transient| Retry["Bounded retry with budget and deadline"] --> Claim
    Result -->|Terminal| DLQ["Failed job and dead-letter investigation"]
    Result -->|Lease expired| Reconcile["Reconcile durable state"] --> Claim
    Alarm["Live queue age, provider quota or spend alarm"] --> Pause["Pause backfill and protect live headroom"]
```

## AI economics and quality

Measured and replayed figures below use the **same 75-posting development cohort**, including 14 historical fraud postings. Two live providers were run separately. The fallback route estimates which saved calls would have been used. Exact evidence checks succeeded on all OpenAI selection responses. Groq recorded four terminal failures, including two exact-evidence failures and one unpriced response. The development sample is cue-enriched.

| Strategy | Precision / recall / F1 | Fraud triage | Review / failed | Provider p95 | USD / 1k | USD / 6M | USD / 60M |
| --- | --- | --- | --- | ---: | ---: | ---: | ---: |
| OpenAI Sol, measured | 80.0% / 28.6% / 42.1% | 13/14 | 52 / 0 | 2.958 s | 3.589 | 21,533 | 215,331 |
| Groq 20B, measured | 100% / 21.4% / 35.3% | 9/14 | 23 / 4 | 4.570 s | 0.277 | 1,662 | 16,624 |
| Review plus technical/validation fallback, replay | 83.3% / 35.7% / 50.0% | 10/14 | 21 / 1 | Unmeasured | 1.511 | 9,066 | 90,663 |

On the separate **official 400-posting holdout**, OpenAI first attempts achieved **58.5% precision, 24.0% recall, 34.0% F1 and 66% triage recall**. All 397 admitted calls passed the contract and evidence checks. Three inputs exceeded the cap. Measured inference was **$3.8981/1k**, implying **$23,389 per six million** at the same usage shape. One full six-million replay adds roughly another month of inference at these unit rates. Weekly full replays add about 26 million classifications per 30 days, or roughly $101,100 in additional OpenAI inference at the official unit cost. Rates exclude infrastructure, retries, discounts and human handling. OpenAI is the first-attempt reference. Groq alone is cheaper with fewer reviews and lower observed triage. The two-provider route trades quota coordination, sequential latency and more failure modes for lower spend and workload in replay. It remains an experimental production candidate. [Measured results and caveats](RESULTS.md)

**Infrastructure estimate.** Assume 10 KB per new posting for revision, result and ledger data plus indexes, then a 2× planning allowance for growth, revisions and headroom. This yields about 120 GB/month at 6M or 1.2 TB/month at 60M before replica/backup copies. An additional 6M reclassifications × 4 KB of job/attempt/result data is about 24 GB before headroom. Use retention and time partitions as measured storage/index load warrants. Illustrative monthly AWS allowance at baseline is **$2,500** ($1,000 RDS and storage, $900 Fargate, $250 ElastiCache, $350 load balancing, egress, backups and telemetry). At $0.417/1k infrastructure, the paired OpenAI scenario totals about $24,033/month or $4.006/1k. Fallback totals about $11,566 or $1.928/1k before review. These are planning allowances, not regional quotes. Size using CPU, connection and I/O load tests and the AWS calculator, including replicas, storage and NAT. At 10×, reevaluate retention, partitioning, pool connections, provider contracts and admission-ledger contention.

**Human review.** At three minutes per case and six productive hours per analyst shift, one shift covers 120 cases. A 5% or 10% review scenario at 200k/day creates 10k or 20k reviews/day and needs about 84 or 167 shifts/day before coverage overhead. The official 30.75% as a stress scenario would need 513 shifts/day. At an illustrative $240 per shift, the 5% scenario alone costs about $605,000 per 30 days. The 10× traffic case multiplies the workload by ten at the same review rate. None of these samples measures production review prevalence. Start with representative adjudication and budget review capacity before choosing thresholds or automation.

Use dual human adjudication on representative data for per-rule precision, evidence sufficiency and disagreements. Clarify masked contact, regulated payment and routine forwarding cases before changing policy enforcement. Track delayed fraud outcomes, reviewer reversals, outcome mix, section frequency, spend and latency by slice. Shadow policy and model versions on separately approved development or production samples, deduplicate across splits and predeclare promotion gates. Canary on live capacity with rollback thresholds for queue age, budget, policy errors and reviewer workload. A future semantic evidence check should verify rule predicates independently of substring matching and preserve the original quote and immutable audit history.
