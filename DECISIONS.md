# Architecture decisions

| Decision | Context and options | Choice and rationale | Trade-offs and revisit trigger |
| --- | --- | --- | --- |
| ADR-01 Workspace | A combined app is faster to scaffold. Independent UI, API and worker processes allow separate resources and lifecycle. | pnpm workspace and explicit contracts. Keep the harness independently testable. Use a single repo and CI workflow. | More build and deploy boundaries. Simplify if container overhead or local startup time blocks the demo. |
| ADR-02 Work delivery | A synchronous path is simple for one posting. Bulk and replay need durable work, backpressure and separate capacity. | Use BullMQ/Redis with PostgreSQL as the source of truth and a durable dispatch state. Use SQS for the AWS proposal. | Extra operational state and at-least-once delivery. Revisit dispatcher throughput or failure recovery if measured queue lag consumes the live budget. |
| ADR-03 Policy and evidence | Hard-coded rules are quick to prototype. Mutable policies would undermine audit and reproducibility. | Published snapshots are immutable. Model gets the selected policy at runtime and the harness verifies quote spans and references. | Validation checks grounding and structural invariants. It cannot establish semantic accuracy on its own. Revisit if manual audit identifies a dominant semantic failure mode. |
| ADR-04 Model layer | A single hosted call is a clear baseline. Routing can cut spend at the cost of additional tail latency. Local models require hardware and serving. | Begin with a native harness. Compare a strong single model with lower-cost primary plus bounded escalation on development. Keep Hermes and local serving optional. | Hosting introduces quota, privacy and revision dependencies. Revisit if budget, reliability or actual quality calls for another provider. |
| ADR-05 Holdout | App-wide dataset access would ease demos and risk leakage. | Isolate fixed rows and labels before app import. Freeze the winner and score via restricted CLI after approval. | Separate operational and evaluation stores and artifacts. Revisit publication scope if approved reports contain sensitive content. |
| ADR-06 Demo exposure | A public demo makes review convenient. Public inference and publishing need protection. | One authenticated workspace with internal API/data ports and web-owned same-origin routing. Coolify deployment requires explicit authorization. | A single-workspace auth model is intentionally limited. Revisit if real multi-tenant use is required. |

## Repository boundary

```text
apps/
  web/           Next.js analyst interface
  api/           NestJS REST and application services
  worker/        NestJS background jobs
packages/
  ai-harness/    provider interface, orchestration and output validation
  database/      Prisma, migrations and seed data
  contracts/     API and inference contracts
  shared/        framework-neutral utilities as needed
evaluation/
  datasets/      generated local artifacts excluded from Git
  scripts/       partition and scoring tools
  adversarial/   synthetic robustness suite
  results/       approved aggregate outputs
policies/        versioned seed inputs and demo change
docs/
  architecture/  supporting diagrams as needed
  plans/         substantial execution plans
```

Root config includes `package.json`, `pnpm-workspace.yaml`, `pnpm-lock.yaml`, `docker-compose.yml` and `.env.example`. Compose runs web, API, worker, PostgreSQL and Redis. Migration runs as a coordinated one-shot task. Use PostgreSQL 18 volume target `/var/lib/postgresql`. Use Redis AOF with `noeviction`, credentials and an internal network. Pin container tags and verify platform digests. Use health-based startup and graceful worker shutdown. Turborepo is unnecessary for the first workspace.

## Version candidates verified on 2026-12-18

| Area | Proposed versions | Basis |
| --- | --- | --- |
| Runtime | Node 24.24.0 LTS, pnpm 12.29.0, TypeScript 6.0.3 and Node types 24.19.5 | Node upstream lists the security-patched 24.x release. Prefer TS 6 because Nest Swagger and TypeScript ESLint peer ranges exclude TS 7. [Node release index](https://nodejs.org/dist/index.json) · [pnpm install](https://pnpm.io/installation) · [TypeScript registry](https://www.npmjs.com/package/typescript) |
| Web | Next 16.5.3, React and React DOM 19.3.1 | Next declares a Node 20.9 minimum and React 19 peers. [Next install](https://nextjs.org/docs/app/getting-started/installation) · [Next registry](https://www.npmjs.com/package/next) |
| Backend | Nest core/common/platform-express 12.7.2, Swagger 12.1.3, RxJS 7.8.2, reflect-metadata 0.2.2 | Aligned Nest majors and Node 24. Verify decorator and ESM behavior at foundation. [Nest migration](https://docs.nestjs.com/migration-guide) · [Swagger registry](https://www.npmjs.com/package/@nestjs/swagger) |
| Data and queue | PostgreSQL 18.7, Redis 8.2.13, BullMQ 6.7.15 with ioredis 6.2.0, Prisma CLI/client/adapter-pg 7.10.1 with pg 8.23.1 | Official images include arm64 and amd64. Prisma 7 lists Node 24 and PostgreSQL 18. The CLI's latest tag points to an 8.0 prerelease, so use the aligned stable 7.x trio. Redis 8.2.13 is a published patch on the preferred line. [PostgreSQL release](https://www.postgresql.org/docs/18/release-18-7.html) · [Redis release notes](https://github.com/redis/redis/blob/8.2/00-RELEASENOTES) · [Prisma support](https://www.prisma.io/docs/orm/v7/reference/supported-databases) · [BullMQ connections](https://docs.bullmq.io/guide/connections) |
| UI and contracts | Tailwind/PostCSS plugin 4.3.5, shadcn CLI candidate 4.24.1, Zod 4.6.7, Lucide React 1.94.0, Recharts 3.11.3, react-is 19.3.1 | shadcn generates local components. Select and verify each runtime primitive when used. Recharts declares React 19 peers. [Tailwind registry](https://www.npmjs.com/package/tailwindcss) · [shadcn registry](https://www.npmjs.com/package/shadcn) · [Recharts registry](https://www.npmjs.com/package/recharts) |
| Test and lint | Vitest 5.1.2 with Vite 8.4.4, Playwright 1.66.0, ESLint 10.17.0 with TypeScript ESLint 8.76.0 and direct Next lint plugin 16.5.3 | A strict-peer install rejected the umbrella Next lint config with ESLint 10, and ESLint 9 is unsupported. Use the direct Next flat config in web and TypeScript rules across the workspace. Use browser checks for accessibility. [ESLint support](https://eslint.org/version-support/) · [Vitest registry](https://www.npmjs.com/package/vitest) · [Playwright registry](https://www.npmjs.com/package/@playwright/test) |
| Containers and CI | `node:24.24.0-bookworm-slim`, `postgres:18.7-bookworm`, `redis:8.2.13-bookworm`, Compose V2 and GitHub Actions | Official images include both target architectures. Installed Compose v2.40.3 and Docker Engine 28.5.1 verified locally. [Official image manifests](https://github.com/docker-library/official-images/tree/master/library) |

An isolated ARM64 Node 24.24.0 probe passed strict peer installation with the direct lint plugin and scripts disabled, CLI startup, and a TypeScript lint sample. A Redis/BullMQ worker wrote and read an expected record via Prisma and PostgreSQL 18.7. Temporary test containers were removed. The probe is narrower than app builds, browser tests, workspace runtime integration and amd64 execution. Review the direct and transitive packages again when generating the repository lockfile, including pnpm's release-age notices for recently published packages and a transitive deprecation warning.

## Open decisions and risks

- **Provider budget and access.** See ADR-07 for the Phase 2B model profiles. Groq documents strict structured output for `openai/gpt-oss-120b` and `openai/gpt-oss-20b`. Confirm account access, limits, billing and provider data handling before sending data. No paid inference or account tests have run. Published examples of rate limits are below the proposed production peaks for the stated token budget. [Structured output](https://console.groq.com/docs/structured-outputs) · [Model catalog](https://console.groq.com/docs/models) · [Rate limits](https://console.groq.com/docs/rate-limits)
- **Input semantics.** The assignment ties headline scoring to historical fraud gold while decisions reflect a live policy. Confirm evidence eligibility and ambiguous cases with development-only cases. Preserve the stated policy exceptions.
- **Database and deploy.** Verify migration orchestration, ESM package boundaries, amd64 builds and Coolify resource limits. Confirm demo identity setup and acceptable spend before exposing any deployment.
- **Demo and review.** Select the exact v2 change using development or synthetic input. Keep mandatory analyst and evaluation flows ahead of Hermes, manual review notes and expanded queue administration.


## Phase 1 implementation notes

- **Schema and migration.** Posting revisions and model configuration rows are immutable. Publication uses ordered sections and an active pointer that must reference a published version of the same policy. The seed stages sections against a draft and publishes it inside an advisory-locked transaction. PostgreSQL generates text UUIDs for the schema because a Prisma native upsert on the composite active-policy relation omitted the client-generated ID. The second migration adds database-side defaults without rebuilding the database.
- **Runtime images.** The migration task calls Prisma's pinned CLI and the built seed directly. This avoids pnpm attempting global installation during non-root startup. Only the web service has a host port in the main Compose file. The data importer is an opt-in profile. Its bind mounts are restricted to the checked ID manifest and development pool, and it runs as the file owner. The test-only overlay adds a bridge and loopback API port.
- **Dependencies.** Installed React 19.3.1, Tailwind 4.3.5, Lucide 1.94.0, Fontsource Inter 5.2.8, Zod 4.6.7, CSV Parse 6.1.0, Prettier 3.8.1, Vitest 5.1.2 and Playwright 1.66.0 along with the runtime pins above. Used original native HTML primitives. Swagger, charts and a generator for complex UI components can enter when their use cases are implemented. The exact workspace resolution is in [pnpm-lock.yaml](pnpm-lock.yaml). Enabled build scripts for the pinned Prisma CLI and engine only. BullMQ's optional native msgpack extractor uses its JavaScript fallback.
- **Queue scope.** The isolated foundation queue records simulated retry and failure outcomes in PostgreSQL. It establishes process wiring and graceful shutdown. Durable dispatch, classification retry recovery, admission limits and separate workload queues are later-phase work.
- **Release checks.** Clean Compose startup passed on Linux ARM64 and emulated Linux amd64 under Docker Desktop. For amd64, the verification overlay used platform-specific PostgreSQL and Redis digests from the same published tags to avoid conflicts with cached ARM64 images. Hosted GitHub Actions and actual Coolify deployment remain unverified.

## Phase 2A implementation notes

- **Policy snapshot.** The caller supplies a pinned snapshot ID and a resolver. The harness validates and copies the snapshot once per invocation, reusing it for all attempts. The development CLI reads approved v1 content and a JSON output-rules file bound to the Phase 1 policy digest. Its snapshot digest covers the rules and policy content. The rule marks review-only sections declaratively. The database adapter and storage for publishing validation metadata belong to worker integration.
- **Prompt and grounding.** The system message contains task instructions and ordered published policy. The user message contains the external job ID and explicitly allowed source fields as JSON. Each call is stateless and carries no tool declaration. Decisions must match the job ID, policy version and section inventory. Violations need a qualifying section and a verified quote. Allowed decisions may have empty evidence. A review based on missing information can cite the applicable section and explain the absence with an empty evidence array. Evidence spans preserve exact, case-sensitive matches, in source-field order and then ascending position. Offsets are zero-based, end-exclusive UTF-16 code units, suitable for JavaScript `slice`. Highlighting retains up to the first 128 matches per quote and marks truncation. Exact matching establishes presence. It leaves relevance and policy interpretation for evaluation.
- **Provider compatibility.** The adapter supports strict JSON Schema and explicit JSON-object mode, configurable output-token parameter and optional reasoning effort. The wire schema uses portable required types. Local Zod applies the complete constraints, including length, uniqueness and confidence. The adapter records input and output counts where published, normalizes finish reasons, blocks redirects and unsolicited tool calls, and cancels requests through an abort signal. Live provider behavior remains unverified.
- **Control and traces.** The harness applies a serialized byte ceiling, an optional model token estimate, per-attempt output caps, a request timeout, an overall deadline, and a maximum number of attempts. It supports cancellation, a worker admission hook, jittered retry with `Retry-After` within the deadline, and one optional escalation on review or a caller-supplied confidence threshold. Exhausted execution returns a typed technical failure with the last attempt's error in the trace. Confidence remains self-reported and there is no default escalation threshold. Traces record attempt timing, provider/model, validation, retry decisions, sanitized finish reason, reported or missing usage, and estimates only when token counts and dated pricing are supplied. Provider response bodies and raw posting text stay out of diagnostics. A compliant transport honors cancellation, but cancellation cannot guarantee a provider has stopped work or billing.

## ADR-07 Cross-provider inference

Choose Groq `openai/gpt-oss-20b` as the initial primary and OpenAI `gpt-6.2-sol` for the initial escalation and independent baseline. Groq 20B is inexpensive, is documented for high throughput and supports strict structured output, which makes it a reasonable candidate for constrained classification at marketplace volume. Sol offers a separate provider and is expected to handle ambiguities and policy interactions better. That advantage is a hypothesis. Sol has significantly higher token prices and could add latency. Neither model is ground truth, and confidence is uncalibrated. Subtle fraud may receive an `ALLOWED` label and bypass review-based escalation.

Official model pages retrieved December 18, 2026. Prices are per million standard, uncached input/output tokens.

| Model | Input / output USD | Relevance |
| --- | ---: | --- |
| Groq `openai/gpt-oss-20b` | 0.17 / 0.36 | Initial low-cost primary. Strict schema and low reasoning supported. [Model](https://console.groq.com/docs/model/openai/gpt-oss-20b) |
| Groq `openai/gpt-oss-120b` | 0.33 / 0.71 | Optional same-provider comparison for more capability at low cost. [Model](https://console.groq.com/docs/model/openai/gpt-oss-120b) |
| OpenAI `gpt-6.2-sol` | 2.00 / 10.00 | Initial cross-provider escalation. Structured outputs are documented on its model page, and the model supports Chat Completions and Responses. [Model](https://developers.openai.com/api/docs/models/gpt-6.2-sol) |
| OpenAI `gpt-6.1-terra` | 1.00 / 5.00 | Cheaper OpenAI alternative, officially positioned for visual reasoning. [Model](https://developers.openai.com/api/docs/models/gpt-6.1-terra) |
| OpenAI `gpt-6.3-astra` | 8.00 / 40.00 | Flagship candidate for a later quality comparison if Sol leaves a material gap. [Model](https://developers.openai.com/api/docs/models/gpt-6.3-astra) |

Both profiles use Chat Completions, strict JSON Schema, `reasoning_effort: low`, and `max_completion_tokens`. Groq explicitly gets `include_reasoning: false` and OpenAI gets `store: false`. Only completion content is validated. Completion totals are billed output, and any reported reasoning breakdown is captured without adding it again. Credential namespaces are independent, profiles restrict credentials to their exact API bases, and redirects are disabled. [Groq API](https://console.groq.com/docs/api-reference) · [Groq structured outputs](https://console.groq.com/docs/structured-outputs) · [Groq reasoning](https://console.groq.com/docs/reasoning) · [OpenAI Chat Completions](https://developers.openai.com/api/reference/resources/chat/subresources/completions/methods/create) · [Deployment checklist](https://developers.openai.com/api/docs/guides/deployment-checklist)

The Groq free-tier table lists 10 RPM and 8,000 TPM for 20B. OpenAI limits are tier and account dependent. Start the local experiment at one concurrent request, eight RPM and 8,000 reserved TPM per provider, then confirm the actual account limits. Both profiles recognize throttling, bounded retry and provider timeouts. OpenAI billing/quota variants of 429 are terminal. Groq 498 is classified as transient capacity. Authentication, unsupported model and other request rejections are terminal. Revisit model choice and quotas after the paired development experiment. [Groq limits](https://console.groq.com/docs/rate-limits) · [Groq errors](https://console.groq.com/docs/errors) · [OpenAI errors](https://developers.openai.com/api/docs/guides/error-codes)


The configured accounts returned HTTP 200 for their selected model metadata on December 18, 2026. The probe reads the ignored, owner-only local file directly and does not export it to the environment. Compose excludes provider credentials from all current runtime services, and the Docker build context excludes the file. Approved live inference will pass credentials only to the process that sends inference requests. [Groq Models API](https://console.groq.com/docs/api-reference) · [OpenAI Models API](https://platform.openai.com/docs/api-reference/models/retrieve)

### Pilot observation

Both initial providers accepted the configured Chat Completions request with strict output and low reasoning effort. OpenAI reported zero reasoning tokens at this setting for these requests, while Groq reported nonzero reasoning in the usage breakdown without returning reasoning text. No provider compatibility changes were required. The Groq source-evidence failure on one posting repeated on retry, which confirmed the need to preserve exact-match validation. Review-only routing left two historically fraudulent Groq `ALLOWED` cases untouched and did not yield any definitive decision in the two replayed reviews. The separate live hybrid request verified routing and produced review again. These findings support keeping strategies provisional and auditing allowed decisions by policy section before expanding. [Pilot results](docs/plans/phase-2b-live-providers.md#observed-provider-behavior)

### Focused diagnostic decision

In the unchanged-prompt synthetic baseline, Groq validated 11/17 explicit violations and OpenAI 17/17. Six Groq exact-quote failures prevented release of a decision. OpenAI's two unexpected reviews show the cost of precaution on otherwise allowed cases. Keep exact verification as a release gate and preserve the original prompt as the default. The opt-in candidate adds a direct policy-violation instruction and precise copying guidance. Its targeted diagnostic comparison does not support promoting it to the deployment default.

Use OpenAI-only as the higher-conformance comparison baseline and Groq-only as the cost baseline for the next development experiment. Replay review, validation and risk routes separately. Defer all deployment routing changes until independent development evidence exists. Personal-account limits and conservative client reservations explain much of the pilot end-to-end time. A production worker will need lane-specific admission, quotas and queue deadlines backed by measured use. [Diagnostic results and rate findings](docs/plans/phase-2b-live-providers.md#focused-policy-diagnostic)

### Expanded Phase 2B benchmark decision

Keep OpenAI Sol with `recruitment-labeling-2`, low reasoning effort and exact evidence as the provisional development reference. V2 improved fresh-control conformance and cleared Groq's prior quote failures on the paired prompt cohort. Both models achieved the same historical fraud F1 on the 31 paired rows. OpenAI had higher triage recall and zero evidence failures, with substantially more reviews and higher marginal cost. The later frozen validation contained zero historical positives and two problematic §2 email findings. This supports analyst adjudication and capacity planning before any auto-enforcement.

Groq's verified 100 RPD and 8,000 TPM required a stop after 31 paired rows. Account access to offline batch was unavailable. Preserve a quota-aware, model-independent budget abstraction for the worker. Test D on more paired rows before preferring validation fallback operationally. Keep risk routing E experimental until separately assessed. [Detailed decision and validation](docs/plans/phase-2b-development-benchmark.md#frozen-validation-and-decision)

## Phase 3 runtime decisions

- Keep the processing job as the durable dispatch record. Publish its ID to one of three BullMQ queues, reconcile delayed publication from PostgreSQL, and fence completion with a lease token. One pinned revision/policy/configuration tuple can produce one durable result. Provider requests may repeat after interruption.
- Use immutable model execution profiles and same-transaction submission receipts. Store the posting revision, versioned output rules and model strategy at submission. Batch and backfill progress references shared results, including failures. Terminal jobs remain available for diagnosis.
- Use named roles and high-entropy bearer tokens in the internal API. Store token digests and actor role mappings in API environment only. Give policy edits to editors and publication/backfill to publishers. Keep the web status routes available.
- Add a PostgreSQL reservation ledger ahead of each live provider attempt. Enforce provider limits across replicas using transaction locks and common limit configuration. Rate windows and cumulative ceilings survive process restarts. Keep conservative reservations for the full budget period. Use usage-derived prices from sanitized attempt traces to analyze actual usage independently.
- Keep inference mock-only in base Compose. The separate live override isolates egress and credentials to the worker. OpenAI Sol low with prompt v2 remains the provisional reference. Groq and review, transient, validation and observable-risk hybrid routing remain configurable. [Backend API](docs/api.md) · [Phase 3 implementation](docs/plans/phase-3-backend.md)

## Phase 4 workspace decisions

- Keep a single internal workspace with individual account mappings. Next.js signs a short-lived actor cookie, holds the API bearer credentials server-side, and verifies origin on writes. NestJS remains the permissions authority.
- Use bounded database-backed table filters and processing reads. Posting summaries show the selected snapshot and current execution configuration. Historical result investigation uses the exact revision stored with that result.
- Publish a typed aggregate-only snapshot of the frozen Phase 2B report. Keep historical labels, row-level traces, raw dataset files and the official partition outside application images. Display operational mock outcomes apart from measured evaluation. [Phase 4 plan](docs/plans/phase-4-analyst.md)

## Phase 5 model-selection checkpoint

OpenAI GPT-6.2 Sol, low effort, prompt v2, policy v1 and strict evidence remains the provisional reference. All 75 selection outputs validated, with five violating decisions and 52 reviews. The narrow frozen validation had no historical positive examples. Groq has attractive observed costs and lower review volume, with two exact-quote failures, an HTTP rejection and a quota-limited comparison. Review-only, fallback and risk-based routing remain measured offline on 31 paired rows, with distinct live smoke observations. Defer final selection until the authorized continuation and application check provide comparable evidence. Retain all provider and routing alternatives. [Phase 5 plan](docs/plans/phase-5-evaluation.md)


At the December 18 quota checkpoint the expanded 57-row intersection still favors OpenAI on observed first-attempt reliability and fraud triage. The review-and-validation-fallback replay earns the strongest current production follow-up case given its binary fraud F1, lower review volume and reduced cost relative to OpenAI. Its quality and latency require independent testing, and the risk-aware variant adds review work without improving binary F1 on this slice. Retain the first-attempt single-provider official draft until the final paired comparison and the separate live application check. The draft measures one-attempt behavior. Any retrying production reference must report attempts, recovery, latency and cost separately. [Interim comparison and live approval proposal](docs/plans/phase-5-evaluation.md#december-18-quota-checkpoint)

The Phase 5B browser run independently verified OpenAI Sol through the live worker. All three jobs validated, and the same revision moved from ALLOWED under v1 to VIOLATING under published §6 with supporting evidence. The ordinary control's §5 review illustrates model sensitivity to the explicit synthetic-employer wording. Retain OpenAI-only as the provisional official candidate and the one-attempt evaluator for comparability. Treat the retrying application and its observed background throttling separately. Review-plus-fallback remains a production candidate pending final pairing, independent validation and representative runtime performance. [Live results and selection limits](docs/plans/phase-5-evaluation.md#observed-phase-5b-live-application-run)

### Official benchmark selection

Select OpenAI-only Sol, low effort, prompt v2, original policy v1 and a single attempt with strict evidence. Both development cohorts completed with zero technical or exact-evidence failures. The independent slice validates compatibility and finds 6/8 historical fraud in triage, with low definitive recall of 1/8. Semantic inspection supports the lone violation but reveals a cross-cohort near-duplicate and other uncertainties. Keep the measured policy baseline frozen. Do not alter the prompt or policy from these observations. The 57-row review-plus-fallback replay remains a production candidate for its higher binary F1 and lower review and cost burden. It requires independent live verification, queue capacity measurements and review staffing. The official selection does not depend on the remaining 18 Groq comparisons. [Validation and model decision](docs/plans/phase-5-evaluation.md#final-model-decision-at-the-official-approval-checkpoint)

The completed pairing confirms the pre-holdout decision. On the 75 common postings, measured OpenAI had zero technical failures and triaged 13/14 historical fraud cases. Review plus fallback replay achieved higher binary F1 (50.0% versus 42.1%) with fewer manual reviews (21 versus 52), lower usage-derived cost and one remaining failure. Its triage capture was 10/14. Risk-aware replay improved triage to 12/14 with 13 more reviews than fallback and equal binary F1. The first-attempt benchmark and a proposed production deployment answer different questions. Evaluate fallback independently against policy adjudication and review capacity before selecting it for production. [Completed paired comparison](docs/plans/phase-5-evaluation.md#completed-75-posting-development-comparison)

### Official results and workspace boundary

The measured official result is retained as the first-attempt assignment benchmark. The historical-label recall and review burden do not justify treating it as a production enforcement threshold. Separate policy adjudication from historical-label scoring when assessing sensitive data requests, routine forwarding duties and unverifiable employers. The official cohort is now exposed for analysis and is ineligible for tuning. [Official results and adjudications](RESULTS.md)

The Evaluation workspace response is extended through a separate contracts export, preserving the inference contract hashes in the freeze. The API serves a validated, aggregate-only projection of the locked journal and frozen score. Private rows, gold, provider traces and per-row error mappings stay in the restricted evaluator. The mock workspace regression exercises presentation of measured results.

### Phase 6 production and analyst presentation

Retain PostgreSQL as the source of job truth and use ElastiCache BullMQ as the first proposed AWS transport. Consider SQS after measuring queue and maintenance constraints. Keep provider admission, spending reservations and result fencing at the persistence boundary. Separate operational validation of a production SLA from the one-attempt official score. [Production proposal](DESIGN.md)

Use URL-backed Evaluation sections and compose the existing reports with stored official timings, validation counts and freeze metadata. Overview counts use the active policy and execution configuration. Live usage totals exclude mock attempts. Show evidence and rationale first and keep execution provenance collapsed. Add a documentation directory in the workspace that links to the canonical Markdown files.

### Phase 6C manual release

Use the Coolify Compose manifest for the demo with no host-published ports, explicit mock inference, bounded containers and persistent named volumes. CI exercises the authenticated mock stack automatically. Manual deployments require green push CI on the selected main SHA, a deployment receipt and matching checks of the Coolify checkout and public readiness revision. The Git-based release detects branch drift after dispatch. An immutable image is an optional follow-up. [Coolify runbook](docs/deployment/coolify.md)
