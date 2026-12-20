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

## Phase 3 backend checkpoint

The [Phase 3 execution plan](docs/plans/phase-3-backend.md) covers the authenticated API, durable classification queues, exact snapshot pinning, provider admission, immutable publishing, and a synthetic policy demo verified with mock providers. [Backend API](docs/api.md)

## Phase 4 analyst UI proposal

1. Add the same-origin server-side session and API client. Bind actions to the authenticated actor's capabilities.
2. Build posting search and label filters, a review queue, posting details with exact UTF-16 highlights, and a current versus historical decision view.
3. Add single and batch submission actions and show durable progress, retry state and sanitized model execution details.
4. Add policy draft editing with stale revision handling, a version comparison, publisher confirmation and bounded reclassification progress.
5. Populate the evaluation view from authorized stored aggregates. Handle empty result sets, technical failures and the pending development evidence explicitly. Test core routes, keyboard traversal and responsive layouts.

The 44 Groq comparisons, review burden, evidence relevance and positive-sample coverage remain development evaluation work. Live policy behavior and official evaluation require separate approval.

## Phase 4 analyst checkpoint

The [Phase 4 execution plan](docs/plans/phase-4-analyst.md) records the analyst workspace, authenticated web sessions, exact evidence navigation, policy workflows, aggregate-only evaluation and browser verification.

## Phase 5 evaluation and finalization proposal

- Obtain approval for the remaining paid development comparisons, spending ceiling and provider quota window. Resume only the 44 unstarted Groq calls on the frozen partition and prompt.
- Adjudicate the reviewed and disputed evidence, confirm review capacity and compare the full paired cohort. Use a fresh precommitted validation cohort if a new configuration requires validation.
- Freeze the selected policy, model configuration, evidence method, routing and scoring. Obtain separate approval for the official run. Score and report it from the restricted evaluator and export only authorized aggregates.
- Finalize the assignment walkthrough and production assumptions using observed quality, costs and latency. Keep deployment subject to separate approval.

## Maintaining execution plans

Keep small changes in the relevant phase. For substantial changes, place a plan in `docs/plans/` with purpose, current state, scope and non-goals, approach, concrete steps, progress, decision log, discoveries, validation, risks, rollback and retrospective. Keep the file current as work progresses and include it with the change. Use the original guidance on live plans and explicit verification. [Codex execution plans](https://developers.openai.com/cookbook/articles/codex_exec_plans) · [Iteration workflows](https://developers.openai.com/cookbook/examples/codex/iterating-development-workflows-with-codex) · [Persistent instructions](https://developers.openai.com/blog/rethinking-skills-and-prompts-for-gpt-6-astra)

## Phase 5A and 5B approval checkpoint

The restricted-runner draft, development continuation estimate and semantic review are tracked in the [Phase 5 evaluation plan](docs/plans/phase-5-evaluation.md). Live application verification and official evaluation each require separate approval.

The user authorized $0.10 incremental for the Groq development resume. As of the December 18 quota stop, 26 of 44 calls were observed, with 18 unstarted. The local continuation waits for the documented provider reset. Confirm the full comparison before final model selection and request live application approval at that checkpoint. [Latest scored checkpoint](docs/plans/phase-5-evaluation.md#december-18-quota-checkpoint)

Phase 5B passed its three-call live browser check and real policy adaptation. The independent stratified development manifest is frozen offline, with a separate 24-call proposal for approval. The existing Groq continuation awaits the provider reset. Complete and assess the paired scores before finalizing the official freeze. [Phase 5B results](docs/plans/phase-5-evaluation.md#observed-phase-5b-live-application-run)

### Official evaluation approval checkpoint

Independent development validation completed and the official first-attempt profile is frozen. Obtain explicit approval for the official 400-posting evaluation and its proposed USD 15 ceiling before loading the protected source. The separate Groq continuation remains quota-gated and does not postpone the official approval. Preserve the live application screenshots and previous private artifacts. [Freeze and execution command](docs/plans/phase-5-evaluation.md#official-run-command-at-the-approval-checkpoint)

### Phase 5C completion and Phase 6 proposal

The one approved holdout run completed with all 400 slots accounted for, and the separate development continuation completed all 75 pairs. The official predictions are locked. The restricted scorer and aggregate projection reproduce offline. The workspace exposes the aggregate results, and the report records nine selected historical disagreements and their policy implications. [Final evaluation](RESULTS.md) · [Execution receipt](docs/plans/phase-5-evaluation.md#phase-5c-official-evaluation)

Phase 6 requires separate approval. Prepare the assignment walkthrough from the aggregate workspace and synthetic policy demo. Define policy adjudication criteria and representative review-capacity measures before proposing a bounded live development comparison of the single-provider reference and review-plus-fallback. Include quota, retry, queue, budget and rollback checks in a separate deployment proposal.

## Phase 6A and 6B

The production proposal models the assignment workload, isolates live capacity from large backfills and separates measured first-attempt evaluation from production objectives. The workspace refinement presents official aggregates, paired comparison, sanitized error themes and methodology. The next checkpoint is approval for a specific Coolify deployment and test scope. [Production design](DESIGN.md) · [Phase 6 plan and deployment checklist](docs/plans/phase-6-production-design-and-ui.md)

## Phase 6C deployment preparation

Use the dedicated mock Compose manifest and GitHub Actions manual release workflow. Verify the installed Coolify version, server, resource and domain before provisioning. The first deployment and any repository push require separate approval. [Deployment runbook](docs/deployment/coolify.md)
