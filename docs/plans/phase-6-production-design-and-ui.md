# Phase 6A and 6B production design and workspace refinement

The employer asks for a concise production design plus diagrams. The working application and the Phase 5C score are the measured baseline. Phase 6 changes presentation, aggregate operations reporting and documentation, with no provider dispatch or external deployment.

## Audit before changes

Chrome rendered Metronic Demo 1 with restrained borders, grouped left navigation, a shallow action header and a clear title-to-metrics hierarchy. Use these structural traits with Gatekeeper's existing neutral canvas and slate rail. The Hanoi portal initially timed out. After the user restarted it, Chrome rendered the full homepage. The utility masthead is distinct from primary navigation, the active navigation item is underlined, and the featured-news grid aligns one primary story with quieter secondary stories and metadata. Gatekeeper uses the same hierarchy for a clear primary result, supporting measurements and section navigation. [Hanoi portal](https://demo.congdoan.xinivia.xyz/) · [Metronic Demo 1](https://keenthemes.com/metronic/tailwind/demo1/)

Gatekeeper's rendered baseline desktop and 375 px mobile screenshots showed a consistent shell, legible status text and exact evidence links. Evaluation mixed official results, experiments and replays in one long report index. Recent jobs dominated dashboard space while active-policy coverage and queue state lacked context. On mobile the investigation placed execution metadata ahead of the original source. Policy comparison gave unchanged rows as much space as changes.

## Implementation and verification

1. Update Part A using the official aggregate and the matched 75-posting development results.
2. Split Evaluation into official, model comparison, error analysis, methodology and supporting experiments. Keep the Phase 5C report projection intact and add only safe supplementary aggregates.
3. Make Overview report persisted operating state and restructure investigation around decision, rationale and evidence. Preserve policy publication confirmation and every role boundary.
4. Verify builds and the disposable mock stack. Capture the requested journeys at 1440, 1280, 768 and 375 px. Compare aggregate values, check browser responses and stop at deployment approval.

## Coolify deployment checklist

- Obtain approval for a specific commit, project and domain. Build from the repository root on the authorized Coolify host. Deploy an isolated demonstration project with web, API, worker, the one-shot migration service, PostgreSQL and Redis. Route HTTPS only to web port 3000 through the proxy. Keep API 3001, worker health 3002 and both data stores private. Confirm the target host has spare CPU, memory, disk and backup capacity. A starting demonstration allowance is 4 vCPU, 8 GB RAM and 40 GB available storage, subject to host measurement.
- Set unique URL-safe `POSTGRES_PASSWORD` and `REDIS_PASSWORD` in Coolify. Set `GATEKEEPER_WEB_ORIGIN` to the exact HTTPS origin. Store `GATEKEEPER_API_CREDENTIALS`, `GATEKEEPER_WEB_ACCOUNTS` and `GATEKEEPER_SESSION_KEY` as runtime secrets. Use distinct scoped reviewer, analyst and publisher accounts as needed. Keep deployment access separate from application credentials. Verify HTTPS cookies, logout, reader permissions, origin protection and the sanitized API through the proxy.
- Attach named persistent volumes for PostgreSQL and Redis. Enable the existing Redis persistence mode and schedule protected PostgreSQL backups with a restore check. Capture pre-change backups and schema/app versions. Run the existing migration service once and verify successful idempotent v1 seed before serving the API and worker. Use forward-compatible schema changes or an explicit restore plan. On rollback preserve data volumes and use a compatible prior image.
- Start in mock mode. Verify database and Redis health, API liveness and readiness, worker readiness and the web status page. Exercise a synthetic submission, exact evidence, policy publication, backfill and result history with mock inference. Use synthetic fixtures or permitted development data only. Do not copy an evaluation corpus, private assignment or journal to the host.
- A separate live approval must specify provider, test scope and spend ceiling. If granted, configure the live overlay with worker-only provider keys and egress, identical execution snapshots on API/worker, a shared `CLASSIFICATION_BUDGET_ID` across replicas, approved `CLASSIFICATION_OPENAI_CEILING_USD` and `CLASSIFICATION_GROQ_CEILING_USD`, and explicit concurrency, RPM, TPM, timeout and output controls from the worker profile. Keep unused provider ceilings at zero. Verify reservation exhaustion, rate controls, credential scoping and operator visibility before opening access. Revert to mock or stop workers if admission or accounting is inconsistent.

This phase authorizes local verification only. External deployment and any live budget are separate decisions.

## Verification and handoff

The frozen dependency install, lint, formatting, strict types, production build, Compose configuration, 80 unit tests, 10 integration tests and seven browser tests passed. Database guards, mock policy adaptation and the PostgreSQL/Redis restart passed. Aggregate checks matched the canonical official score, scheduled latency and validation denominators, and all five saved paired strategies. The official freeze and locked journal verified against their recorded digests. Browser checks confirmed API parity, credential field absence, reader access controls, retryable errors, keyboard navigation and mobile layout. Neutral text, navigation and decision-color pairs checked above 4.5:1. This was a targeted accessibility check.

Reviewed 48 rendered captures across 1440, 1280, 768 and 375 px, under `test-results/phase6-screenshots/`. Visual review led to hiding group labels on the collapsed tablet rail and widening the policy list's first column inside a scroll region. Wide comparisons scroll within their table regions. The mock deployment has no live usage, so Overview exercises that empty state. The previous three-call live workflow remains the source for real application telemetry, and the cloud scale assumptions still require load and cost verification.

Phase 6A and 6B are ready for deployment approval. The mock stack was disposable. Paid inference, holdout re-execution and external deployment were outside this checkpoint.
