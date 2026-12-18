# Gatekeeper implementation plans

## Current checkpoint

Phase 1 establishes the pnpm workspace, three independently runnable apps, local Compose stack, PostgreSQL migrations, published policy v1 and reproducible dataset preparation. Gatekeeper serves live infrastructure status. Phase 2A adds the standalone policy-grounded harness and mock-only development CLI. Phase 2B Checkpoint A adds the multi-provider profiles, routing and budget guard. Account metadata checks confirmed both model IDs with the local credentials. The approved $1 pilot completed all 15 pairs and one hybrid smoke with $0.05814345 in usage-derived costs. The focused policy diagnostic isolates exact-grounding failures, confirms provider rate metadata and compares a prompt candidate. The expanded benchmark completed the full OpenAI lane, 31 paired rows and frozen validation. The Groq daily quota blocked the remaining 44 pairs. See the [Phase 2B benchmark plan](docs/plans/phase-2b-development-benchmark.md).

## Roadmap

| Phase | Outcome | Verification |
| --- | --- | --- |
| 0 Specifications | Align employer requirements, technical choices and scope. | Traceability, official version checks and aggregate partition validation. |
| 1 Foundation and data | Workspace, Compose, migration, policy and isolated dataset. | Clean start, five healthy services, strict CI commands, verified data boundaries and v1 seed. |
| 2A Harness | Provider adapter, runtime policy, schema and quote verification, development CLI. | Deterministic providers, mocked HTTP, checked development CLI and no live inference. |
| 2B Development baseline | Verify provider capability and measure model strategies. | Approved budget, development-only paired experiment, adversarial cases and actual usage. |
| 3 API and worker | Async single/batch API, policy drafts/publish, durable processing and replay. | API contract checks, deduplication, worker crash recovery, version-pinned decisions and v2 behavior on development data. |
| 4 UI | Analyst browse/filter, evidence detail, policy management and evaluation reading. | Browser checks for core journeys and layouts, keyboard navigation and empty/error states. |
| 5 Evaluation | Development comparison, configuration freeze and official report. | Paired comparisons and robustness suite, then explicit approval and one official scored run with actual metrics. |
| 6 Submission | Runnable repo, final README, Part A, results and demo script. | Fresh Compose startup and restart, integrity and end-to-end checks, short live walkthrough. Seek separate approval for external deployment. |
| 7 Enhancements | Hermes, local inference or deeper operations if time permits. | Each addition earns its place through a measured comparison or an analyst workflow improvement. |

## Phase 1 execution plan

**Purpose and scope.** Establish repeatable builds and local services, a minimal schema and a partitioned import. Keep agent inference, full API and UI journeys, and external deployment for later phases.

- [x] Create pnpm workspace, app and package shells, Node pin, strict TypeScript configs and matching lint/test/build scripts. Use package exports and keep framework imports out of the harness.
- [x] Build the web, API and worker images from the repository root. Add Compose definitions with health checks, private networking, persistent volumes, Redis authentication and AOF, and only a web host mapping by default. Add a coordinated migration step and `.env.example`.
- [x] Implement initial Prisma models, baseline migrations and an idempotent v1 seed. Compare the data to page 2, including exact rules and exceptions.
- [x] Implement pinned CSV acquisition and restricted manifest generation. Cross-check wrapped IDs, count 400 unique expected IDs and match all partition invariants in EVALUATION. Produce a scrubbed dev seed with no gold. Prepare an ignored location for the official corpus and manifest.
- [x] Verify local TypeScript checks, lint, build, software tests, Compose startup, failed health dependencies, restart and data survival. Verify clean reinstall using the frozen lockfile and image availability on both architectures. Add GitHub Actions for the root, API, database and browser checks.

**Acceptance.** A fresh workspace starts the five services with documented env values. Migrations succeed on a clean store and seeds rerun without duplication. PostgreSQL and Redis state survive restart. Development or operational tooling rejects official IDs in every fixture/export path. Test fixtures cover partition contamination and policy v1 exceptions. Document any skipped platform check. Run no official benchmark.

**Risks and rollback.** Keep demo credentials out of image layers. Explicitly review pnpm build-script choices. Verify Nest/Prisma ESM and decorator behavior in each package. Migration recovery should use forward fixes or local snapshot restore. Preserve user volumes by default. If provider or data access is unavailable later, keep fixtures and smoke checks deterministic and report the corresponding live verification gap.

**Decisions and discoveries.** Use the stack and package boundaries in DECISIONS. Record any compatibility substitutions with verification steps. The CSV has metadata beyond the PDF examples. Preserve it as source data while explicitly allowlisting model inputs.

**Outcome.** Frozen dependency install, lint, formatting, strict type checking, production build and 10 unit tests passed. A new Compose project brought up all five services and applied both migrations before publishing v1. The primary stack imported 17,480 development postings and revisions, and a repeat import reported the same 17,480. The official partition validated at 400 distinct members, with 100 fraud and 300 legitimate and zero ID overlap. The experiment data excludes 13 exact content matches across partitions. Live API integration passed readiness, dataset and policy checks plus success, retry and terminal failure. Prisma reported no structural drift. SQL checks verified draft editing, publication, active-version rules and immutable published rows. Playwright passed at 375, 768 and 1440 px. The readiness endpoint returned HTTP 503 when Redis stopped and recovered after restart. PostgreSQL postings and job status and Redis AOF job data survived container recreation. The worker logged completion of its SIGTERM drain. A database-to-export comparison matched all 17,480 stored revisions field for field. The test-only API port was removed after verification. A separate emulated amd64 stack also migrated and brought up all five services. See DECISIONS for verification details.

## Phase 2A checkpoint

The harness exports an injectable policy resolver, provider and labeling entry point, deterministic evidence validation, and a CLI using the checked development subsets. See the [Phase 2A execution plan](docs/plans/phase-2a-ai-harness.md) for tests, outcomes and limitations.

## Phase 2B pilot checkpoint

The [live provider plan](docs/plans/phase-2b-live-providers.md#observed-provider-behavior) records actual access, paired metrics, evidence failures and the hybrid observation. Before expanding, keep the model strategies provisional, confirm the approved spend and provider limits, and audit policy applicability separately from historical fraud. Continue with the 75-posting comparison and synthetic cases only after authorization. Preserve the development-validation split and hold the official evaluation for later approval.

## Phase 2B diagnostic checkpoint

The [diagnostic report](docs/plans/phase-2b-live-providers.md#focused-policy-diagnostic) records both prompts, conformance tests, quote replay, routing projections and account limits. Use Groq and OpenAI independently as comparison baselines. Keep review routing provisional. Revisit validation fallback and observable risk routing after scoring the separate 75-posting sample and fresh synthetic controls. Preserve development-validation and official evaluation isolation. Additional live benchmark work requires approval.

## Phase 3 implementation proposal

Once the Phase 2B provisional configuration is reviewed, wire inference into the existing NestJS API and BullMQ worker behind explicit provider config. Persist immutable policy/prompt identifiers and attempt records. Implement one queue per latency class with admission budgets, cancellation, retry limits, idempotency, dead-letter behavior and sanitized traces. Keep historical evaluation gold inaccessible to the runtime. Build the smallest authenticated policy publish and reclassification paths first. Verify them with Compose integration tests for duplicate submissions, sustained throttling, partial failure, evidence offsets and policy changes. Phase 3 requires separate authorization.

## Maintaining execution plans

Keep small changes in the relevant phase. For substantial changes, place a plan in `docs/plans/` with purpose, current state, scope and non-goals, approach, concrete steps, progress, decision log, discoveries, validation, risks, rollback and retrospective. Keep the file current as work progresses and include it with the change. Use the original guidance on live plans and explicit verification. [Codex execution plans](https://developers.openai.com/cookbook/articles/codex_exec_plans) · [Iteration workflows](https://developers.openai.com/cookbook/examples/codex/iterating-development-workflows-with-codex) · [Persistent instructions](https://developers.openai.com/blog/rethinking-skills-and-prompts-for-gpt-6-astra)
