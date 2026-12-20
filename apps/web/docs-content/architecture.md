# Architecture

A submission goes from the **Next.js workspace** to the **NestJS API**, through **BullMQ and Redis** to a **worker**, and into the framework-independent **AI harness**. **PostgreSQL** stores the posting revision, policy snapshot, execution record, and validated decision. The analyst UI reads that record and links evidence to the original source text.

## From posting to decision

1. The API authorizes the actor and resolves the posting revision, published policy, and execution configuration. Equivalent work can reuse a job or an existing result.
2. A worker picks up the job and passes those pinned inputs to the harness. In live mode, the worker reserves provider capacity and spending before making a request.
3. The harness sends job fields as untrusted data. It validates the response structure, job and policy identifiers, policy references, and exact evidence locations.
4. The worker persists the result or a technical failure. The workspace displays job state, outcome, history, and sanitized attempt details.

## Runtime policy adaptation

In a live OpenAI test, policy v1 classified a synthetic job as **Allowed**. A publisher added a rule covering mandatory paid job-directory subscriptions after probation and ran a backfill. The new decision was **Violating**, supported by this exact quote:

> After probation, you must subscribe to our paid jobs directory.

Both decisions remained in history. The new rule was loaded at runtime from the published policy, with the same prompt template and harness code.

## Production design

The proposed AWS design separates online submissions from lower-priority backfills and sizes provider concurrency for bursts. The assignment design target is 200,000 postings per day with fivefold peak traffic, a six-million-posting backfill, and a 10× growth scenario. Production throughput and the 60-second processing target still require load testing.

The model receives the posting and policy. Provider credentials are sent from the worker in an authentication header. Structured output and exact quotes help constrain responses. A plausible quote can still be semantically wrong, and a posting can contain language that tries to influence its classification.
