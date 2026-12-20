# Gatekeeper

Gatekeeper is a policy-driven Trust & Safety workspace for job marketplaces. It includes a status page, authenticated classification and policy API, asynchronous worker, published policy v1, and isolated EMSCAD development and evaluation tooling.

## Run locally

Use Docker with Compose V2. From the repository root, create `.env` with two unique URL-safe passwords, then start the stack.

```sh
(umask 077; set -C; printf 'POSTGRES_PASSWORD=%s\nREDIS_PASSWORD=%s\n' "$(openssl rand -hex 24)" "$(openssl rand -hex 24)" > .env)
docker compose up --build
```

Open [Gatekeeper](http://127.0.0.1:3000/). The initial dataset count is zero until an import completes. Configure port and bind address with [.env.example](.env.example). PostgreSQL, Redis, the API and the worker use private networks. The migration service applies pending migrations and seeds v1 before application services start. PostgreSQL and Redis use named volumes. `docker compose down` stops the stack and preserves both volumes.

For a Git-based Coolify stack, use the root build context and `docker-compose.yml`. Set the required secrets in Coolify and route the web domain to port 3000 on the web service. Internal services need no domains or host ports. Adjust the web port mapping to suit the server's proxy configuration. The status page shows infrastructure and aggregate data. The status page uses the foundation endpoints. Analyst access and the API roles are documented in [Backend API](docs/api.md). Coolify deployment remains untested.

## Analyst workspace

Open `/workspace` for the analyst application. The system status page remains at `/`. The workspace covers posting searches, exact evidence investigation, review, policy editing and publishing, backfills, processing and evaluation.

Add individual accounts in the private Compose environment before using browser login. Generate a distinct API token and sign-in key per account with `openssl rand -hex 32`, and hash each with SHA-256. Configure `GATEKEEPER_API_CREDENTIALS` with entries containing `actor`, `role` and the API token's `sha256`. Configure `GATEKEEPER_WEB_ACCOUNTS` with the same `actor`, the sign-in key's `passwordSha256` and the original API `token`. Use a 32-byte hex `GATEKEEPER_SESSION_KEY` for signing. The account and sign-in key are the credentials a user enters in the browser. Use a different identity and token for each analyst or publisher.

Local loopback HTTP needs no public origin configuration. On an HTTPS proxy, set `GATEKEEPER_WEB_ORIGIN` to the exact public origin, without a path. Session cookies are HTTP-only, SameSite Strict and Secure under HTTPS. Sessions expire after eight hours. Rotate the account's sign-in key, backend token, or signing key to invalidate existing cookies. Logout removes the browser cookie. See [Backend and browser session contract](docs/api.md).

The Evaluation workspace shows the completed official benchmark and its confusion matrix alongside development, replay, synthetic and live application reports. Only aggregate metrics are served. The isolated mock verification command `pnpm test:phase3` runs the authenticated browser journey and writes screenshots to `test-results/phase4-screenshots/` and `test-results/phase5c-screenshots/`. It creates and discards test credentials and volumes. [Official results and offline reproduction](RESULTS.md)

## Phase 3 backend and policy demo

The base Compose stack runs in mock mode. Configure the API's token digests as described in [Backend API](docs/api.md). For local API access, use the loopback-only overlay. Its worker also enables deterministic failure fixtures for integration tests.

```sh
docker compose -f docker-compose.yml -f tests/compose.integration.yml up --build -d --wait
bind=$(docker compose -f docker-compose.yml -f tests/compose.integration.yml port api 3001)
GATEKEEPER_API_URL="http://$bind" pnpm demo:policy
```

Export `GATEKEEPER_PUBLISHER_TOKEN` privately before running the demo. The command creates one synthetic posting, classifies it under v1, publishes a draft with a new §6, and reruns the posting as a publisher backfill. The new rule covers mandatory paid job-directory subscriptions after probation. The mock returns `ALLOWED` under v1 and `VIOLATING` under v2 with exact evidence. Both decisions remain available. Use a fresh local stack or a unique `GATEKEEPER_DEMO_POLICY_VERSION` for each run. The demo changes the active policy on the target stack.

For separately approved live inference, use `docker-compose.live.yml` with the base Compose file. It adds worker-only egress and provider keys. Set a common `CLASSIFICATION_BUDGET_ID` across all worker replicas and approved per-provider ceilings. `CLASSIFICATION_STRATEGY` selects `openai-only`, `groq-only` or `hybrid`. The default live strategy uses OpenAI GPT-6.2 Sol, low effort, `recruitment-labeling-2`, strict exact evidence and disabled escalation. The official benchmark used this model configuration with one attempt. The worker has its own bounded retry profile. Supported hybrid switches are review, technical fallback, validation fallback and observable risk escalation.

The separate live demonstration command is `GATEKEEPER_APPROVED_LIVE_DEMO=1 pnpm demo:policy --live` against an authorized live-configured instance. The script checks the runtime mode and prints the observed labels, including when the model does not change its decision. Its output requires independent policy adjudication.

## Prepare and import data

Install Node 24.24.0 and pnpm 12.29.0, then install from the lockfile. The original assignment PDF is needed only to reconstruct the private fixed ID manifest for dataset preparation.

```sh
pnpm install --frozen-lockfile
uv run --no-project --with pypdf==7.4.1 python evaluation/scripts/extract-fixed-ids.py \
  'assignment/AI Full-stack Engineer Home Assignment_ALICE.pdf'
pnpm data:prepare
DATA_UID="$(id -u)" DATA_GID="$(id -g)" docker compose run --rm --build data-import
```

The extractor verifies the canonical digest. Preparation downloads the pinned CSV or reads the file set by `EMSCAD_CSV`, checks its digest and partitions it before exporting. The import creates 17,480 original-ID postings and immutable revisions without fraud labels. Re-running it on the same database is safe. The Compose import tool mounts only the private ID manifest and gold-free development pool, read-only. With a directly reachable database, set `DATABASE_URL` and use `pnpm data:import` after preparation. See [EVALUATION.md](EVALUATION.md) for the experiment subsets and data boundaries.

## Verify changes

```sh
pnpm install --frozen-lockfile
pnpm lint
pnpm format:check
pnpm typecheck
pnpm test
pnpm build
docker compose config --quiet
```

Run the complete Phase 3 integration suite on a fresh isolated Compose project. The script generates temporary test credentials, verifies the v1 status page, runs database and backend tests, demonstrates v2 through the CLI, checks persistence after restart, then runs the analyst browser tests and removes its project and volumes.

```sh
pnpm exec playwright install chromium
pnpm test:phase3
```

The foundation-only commands below remain available for an existing v1 stack.

```sh
docker compose -f docker-compose.yml -f tests/compose.integration.yml up --build --detach --wait
bind=$(docker compose -f docker-compose.yml -f tests/compose.integration.yml port api 3001)
GATEKEEPER_TEST_API_URL="http://$bind" pnpm test:integration
docker compose exec -T postgres psql -U gatekeeper -d gatekeeper < tests/database.integration.sql
pnpm exec playwright install chromium
pnpm test:e2e
```

Set `GATEKEEPER_TEST_EXPECT_DATASET=1` on API and browser test commands to require the full import. The integration API also exposes `GET /health`, `GET /ready`, `GET /dataset/summary` and `GET /policies/active`. To restore the standard configuration and unpublish the test API port, run `docker compose up -d --wait`.

After building, the API and worker can run independently using `pnpm --filter @gatekeeper/api start` and `pnpm --filter @gatekeeper/worker start` with their database and Redis URLs. The frontend runs with `pnpm --filter @gatekeeper/web dev` and an `INTERNAL_API_URL`.

## Project documents

- [Specification and ALICE coverage](SPEC.md)
- [Roadmap and checkpoints](PLANS.md)
- [Architecture and versions](DECISIONS.md)
- [Production design](DESIGN.md) and [UI design system](DESIGN_SYSTEM.md)
- [Evaluation protocol](EVALUATION.md) and [benchmark results](RESULTS.md)

Keep the source PDF, dataset exports and fixed ID manifest private.

## Run the Phase 2A labeling harness

Prepare the development data first, then build and run the deterministic mock.

```sh
pnpm build
pnpm --silent label:dev --purpose validation --limit 1
pnpm --silent label:dev --purpose model-selection --limit 2 --output /tmp/gatekeeper-trace.json
```

Use `--job-id ID` in place of `--limit` to select a posting in the chosen split. The defaults are `--purpose prompt-development --policy v1 --provider mock --model deterministic-review-v1`. Run `pnpm --silent label:dev --help` for the full option list. File output creates a new owner-only file. The CLI checks the fixed ID manifest and selected development export before classification. It rejects fixed IDs, rows absent from the selected split, unapproved policies and live providers.

The mock always returns `NEEDS_REVIEW` with a fixture rationale. The JSON output includes the seven-field decision, verified evidence spans where applicable, sanitized execution trace and a reproducible configuration ID. Mock runs leave usage and cost unavailable.

The harness API is `createLabelingAgent({ resolvePolicy, provider, budget, ...options }).classify({ posting, policySnapshotId, signal })`. Supply a published snapshot by ID and a `ModelProvider` implementation. The HTTP adapter accepts the base URL, credentials, model, structured-output mode, token settings, optional pricing, and an injected fetch transport. Phase 2A verification used mocked HTTP. [Design and limits](DECISIONS.md) · [Phase 2B experiment](EVALUATION.md)

## Phase 2B provider preflight

After preparing data and running `pnpm build`, generate the local, gold-free sampling manifest.

```sh
pnpm --silent eval:preflight-2b --output evaluation/datasets/phase-2b-preflight.json
```

Future live runs load the separate `GROQ_*` and `OPENAI_*` environment settings in [.env.example](.env.example). Use `LLM_STRATEGY=groq-only`, `openai-only` or `hybrid`. Hybrid defaults to routing validated `NEEDS_REVIEW` decisions and leaves technical fallback disabled. Override limits only to match the approved budget and account settings. The live run factory takes an explicit USD ceiling and can share a single budget across configurations in one process.

The preflight and existing `label:dev` command work without provider keys. The live pilot requires explicit approval, local credentials and confirmed limits. [Checkpoint and scope](docs/plans/phase-2b-live-providers.md) · [Cost estimates](EVALUATION.md#cost-model-and-approval)


To check visibility under the credentials already configured in the repository-local `.env`, build the workspace and run:

```sh
pnpm --silent eval:provider-access
```

The command checks both model metadata endpoints with authenticated GET requests and prints only provider, model and status. It reads the file in a standalone Node process without exporting its contents. Keep provider credentials scoped to authorized server-side inference and account checks. The base Compose file uses mock inference without provider credentials. Account completion access and billing are verified during an approved pilot.

## Phase 5 evaluation preflight

Build the workspace, then reproduce the incremental estimate, original offline scores and frozen official configuration without making inference calls.

```sh
pnpm build
node evaluation/dist/resume-development.js --estimate
node evaluation/dist/score-development-benchmark.js
node evaluation/dist/official-benchmark.js --verify-freeze evaluation/official-freeze.json
```

Keep development and official row-level artifacts private. See the [Phase 5 plan](docs/plans/phase-5-evaluation.md) for approvals, checkpoint recovery and the restricted-runner contract.


Resume the authorized development-only Groq checkpoint with `node evaluation/dist/resume-development.js --resume --approved-usd=0.10` after the saved provider reset. This command skips previously attempted rows. Generate an updated private score with `node evaluation/dist/score-development-benchmark.js --include-phase-5` and save it under the Git-ignored evaluation datasets directory. See the [Phase 5 quota checkpoint](docs/plans/phase-5-evaluation.md#december-18-quota-checkpoint) before starting a separate process.

With separate live-smoke approval, `GATEKEEPER_APPROVED_LIVE_APP=1 bash scripts/verify-phase5-live.sh` exercises the synthetic browser workflow using the local OpenAI key. It creates a disposable loopback-only project and privately saves screenshots, live traces and the provider ledger under the ignored evaluation datasets directory. It leaves the default Compose configuration in mock mode.

The approved official run has finished. Use the locked journal and [offline scoring commands](RESULTS.md#offline-reproduction) to reproduce the results without contacting either provider.

## Production design and review walkthrough

Read [Part A production design](DESIGN.md) for the proposed AWS topology, capacity assumptions and operating economics. Use Overview for persisted activity, Evaluation for the official benchmark and paired development strategies, and Documentation for the repository guides. Job Postings and Review Queue link to decisions and exact source evidence.

For the policy adaptation walkthrough, run the local synthetic demo, open its posting history, then compare the published policy versions. The local command defaults to mock inference. The measured three-call live demonstration and its results are recorded separately. [Policy demo](#phase-3-backend-and-policy-demo) · [Observed policy adaptation](RESULTS.md#runtime-policy-adaptation)

The [Coolify checklist](docs/plans/phase-6-production-design-and-ui.md#coolify-deployment-checklist) covers the next approval checkpoint. The application ships aggregate reports and the repository guides. The restricted evaluator and its data stay outside the deployment project.

## Coolify demo deployment

The dedicated [Coolify runbook](docs/deployment/coolify.md) covers the mock-only deployment manifest, private services, runtime accounts, DNS, GitHub environment variables and the manual release workflow. Run `pnpm test:phase3` and `bash scripts/test-coolify-compose.sh` to exercise the isolated stacks locally.
