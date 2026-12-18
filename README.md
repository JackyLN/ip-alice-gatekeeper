# Gatekeeper

Gatekeeper is a policy-driven Trust & Safety workspace for job marketplaces. It includes a system status page, API, worker, published policy v1, EMSCAD development data tooling, and a standalone labeling harness with a mock-only CLI.

## Run locally

Use Docker with Compose V2. From the repository root, create `.env` with two unique URL-safe passwords, then start the stack.

```sh
(umask 077; set -C; printf 'POSTGRES_PASSWORD=%s\nREDIS_PASSWORD=%s\n' "$(openssl rand -hex 24)" "$(openssl rand -hex 24)" > .env)
docker compose up --build
```

Open [Gatekeeper](http://127.0.0.1:3000/). The initial dataset count is zero until an import completes. Configure port and bind address with [.env.example](.env.example). PostgreSQL, Redis, the API and the worker use private networks. The migration service applies pending migrations and seeds v1 before application services start. PostgreSQL and Redis use named volumes. `docker compose down` stops the stack and preserves both volumes.

For a Git-based Coolify stack, use the root build context and `docker-compose.yml`. Set the required secrets in Coolify and route the web domain to port 3000 on the web service. Internal services need no domains or host ports. Adjust the web port mapping to suit the server's proxy configuration. The status page shows infrastructure and aggregate data. Add demo authentication before deploying analyst or inference functionality. Coolify deployment remains untested.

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

Start a local integration run with a loopback-only, dynamically allocated API port. Use the same Compose files to get the port. These tests enqueue infrastructure jobs covering success, retry and exhausted failure.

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

Keep the source PDF, dataset exports and fixed ID manifest private. Classifier behavior, policy editing and the v2 policy demonstration are upcoming.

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

The command checks both model metadata endpoints with authenticated GET requests and prints only provider, model and status. It reads the file in a standalone Node process without exporting its contents. Keep provider credentials scoped to this check and the future server-side inference runner. The current Compose services require no inference secrets. Account completion access and billing are verified during an approved pilot.
