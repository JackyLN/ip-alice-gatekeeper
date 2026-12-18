# Phase 5 evaluation and live verification

1. Preserve the 75-posting selection manifest, the observed 31 Groq and 75 OpenAI outcomes, and the separate frozen development validation. Estimate the incremental Groq cost from actual prompt sizes and obtain approval.
2. Resume only the 44 previously unstarted Groq rows, with a durable charge reservation before each dispatch. Merge the new observations offline and report all five routes on the paired population. Keep failed, unstarted and interrupted calls visible.
3. Adjudicate semantic evidence with eligible development observations. Retain the existing prompt and policy. Choose the official configuration only after reviewing the available comparative evidence.
4. Verify live runtime through Next.js in a disposable Compose project after separate approval. Use synthetic posts, publish a small rule change through the UI and retain both snapshots and outcomes. Keep mock as the base Compose mode.
5. Prepare a restricted, resumable official runner. Freeze code, policy, prompt, provider parameters, manifest and scoring. Test the checkpoint and isolation guard offline. Request a separate official-run approval after the live checks and configuration decision.

## Incremental development estimate

The public provider cards served USD $0.17/$0.36 for Groq and $2.00/$10.00 for OpenAI per million input/billed-output tokens on December 18, 2026. The 44 unstarted Groq prompts reserve 292,658 estimated input and 45,056 billed completion tokens at one call each. The resulting reservation total is **$0.06597202**. Applying the observed $0.272316 per 1,000 yields **$0.0119819** usage-priced spend. The user approved an incremental **$0.10 ceiling** for the remaining Groq comparisons. Previous Phase 2B receipts are separate. The historical Groq daily bucket stopped at one remaining request. The continuation must heed response headers and preserve progress when the quota binds. [Groq price card](https://console.groq.com/docs/model/openai/gpt-oss-20b) · [OpenAI price card](https://developers.openai.com/api/docs/models/gpt-6.2-sol)

The live application check has its own budget and approval. See [the live application approval proposal](#live-application-approval-proposal) for the three distinct inputs and their reservation estimates.

The official benchmark remains unopened. A one-attempt OpenAI-only planning candidate would cost about $1.44 at the observed selection mean. The maximum reservation per request is $0.035264, for $14.1056 across 400 planned rows. Provisional official spending ceiling **$15**. Reconfirm the selected provider, pricing and size constraints before requesting the official approval.

## Development evidence review before continuation

| Pattern | Existing development observation | Interpretation |
| --- | --- | --- |
| Redacted recruiting email | Both frozen validation false positives cited §2 and quoted CV-by-email instructions. The address itself was a placeholder. | The quote confirms email routing. The record leaves the address type unobservable. Treat these as possible policy overreach and keep the frozen rows out of changes. |
| Employer identity | Pilot cases 16540 and 5367 had a placeholder or generic recruiter profile without a named employing organization. | §5 review was supported from the supplied fields despite historical legitimacy. Groq allowed both. |
| Ambiguous application documents | Pilot case 16759 listed right-to-work and address documents alongside a CV request. | The text left the timing and method of document collection unclear. Exact matching alone could not establish application-stage sensitive-data collection. |
| Historical fraud without an explicit policy violation | Pilot cases 9754 and 8833 had missing or inconsistent employer information and insufficient proof for §1–§4. | Historical fraud and v1 disagreement. §5 review can be justified while a definitive violation would require more evidence. |
| Unsupported policy references | The benchmark reported no unknown/invalid policy references among evaluable calls. The deterministic tests reject unknown section IDs and a §5-only violation. | Syntactic reference validity does not establish that the cited policy actually applies. |
| Potentially unnecessary review | Synthetic case 26 quoted an offer of training, with no evidence of a required fee. | The quote is grounded, but §1's payment trigger was unsupported. |
| Groq quote and provider failures | Two paired selection outputs failed exact quote validation. One separate HTTP 400 lacked reported usage. | Keep evidence extraction and provider rejection in separate categories. No rejected quote text was retained, so the exact cause of the unmatched quotations is unknown. |

These are preliminary adjudications grounded in existing development and synthetic artifacts. The frozen validation cases were reviewed descriptively. No prompt or policy tuning was performed. [Pilot and diagnostic](phase-2b-live-providers.md) · [Selection and validation](phase-2b-development-benchmark.md)

## Local reproduction

- Build with `pnpm build:packages && pnpm --filter @gatekeeper/evaluation build`.
- Reproduce the no-network estimate with `node evaluation/dist/resume-development.js --estimate`.
- Reproduce the original Phase 2B scores with `node evaluation/dist/score-development-benchmark.js`. Once an approved Phase 5 journal exists, add `--include-phase-5` and redirect to a new private score file.
- Generate a provisional official configuration with `node evaluation/dist/official-benchmark.js --draft`. This hashes code and built modules, uses a synthetic empty request for the prompt hash, and does not load the official manifest or corpus.
- Once approved, the development runner accepts `--resume --approved-usd=0.10`. It preserves the original Phase 2B journal and appends to a new owner-only Phase 5 journal. Each observed request retains its full reservation. An interrupted dispatch remains unresolved and is reported rather than repeated. An active lock from an interrupted process requires verification that the process has exited before removal.

## Live app verification to run after approval

Use a fresh loopback-only Compose project with the live override and separate budget ID. Supply provider credentials only to the worker. Confirm live mode and the provisional provider in the analyst UI. Use a named synthetic publisher and a benign posting whose description clearly quotes a post-probation paid subscription. Keep policy v1 independent. Submit one posting and a small batch through the browser, review job progress and sanitized provider attempts, then add the rule through the draft editor and publish. Backfill the original posting by its UUID and inspect the actual final decision and source highlights alongside the immutable v1 result. Resubmit identical inputs to verify the same job ID without additional provider reservations. Confirm non-worker response and log isolation using presence/absence checks without printing credentials. Record both labels and usage even if the policy-change expectation is missed.

The separate official approval must identify the reviewed final freeze digest, a private source location and an exact spending ceiling. Keep all gold and row-level official output in the restricted evaluator.

Run `pnpm test:e2e tests/live-application.e2e.ts` only after separate authorization, with `GATEKEEPER_APPROVED_LIVE_APP=1`, the isolated stack's `GATEKEEPER_TEST_WEB_URL` and its privately supplied `GATEKEEPER_TEST_WEB_PUBLISHER`. Use the matching `publisher` actor, a clean v1 database, and the approved worker ceiling. The Playwright workflow requests four logical classifications across three groups, including one expected deduplication. Capture its observation file and check the provider reservation totals directly in the isolated database before stopping the stack.

## Paired reference available at the spending checkpoint

This is the existing **31 paired postings**, six historical fraud and 25 historical legitimate. The four confusion cells are Allowed / Violating / Needs review / Failed. A and B are actual independent model calls. C, D and E are offline routing replays.

| Strategy | Fraud cells | Legitimate cells | Precision / Recall / F1 | Review | Fraud triage | Legitimate review | Evidence failures | USD / 1,000 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| A · Groq | 2 / 1 / 2 / 1 | 18 / 0 / 5 / 2 | 100% / 16.7% / 28.6% | 7 (22.6%) | 3/6 | 5/25 | 2 | 0.272 |
| B · OpenAI | 1 / 1 / 4 / 0 | 8 / 0 / 17 / 0 | 100% / 16.7% / 28.6% | 21 (67.7%) | 5/6 | 17/25 | 0 | 3.582 |
| C · Review | 3 / 1 / 1 / 1 | 18 / 0 / 5 / 2 | 100% / 16.7% / 28.6% | 6 (19.4%) | 2/6 | 5/25 | 2 | 1.045 |
| D · Review and fallback | 3 / 2 / 1 / 0 | 18 / 0 / 6 / 1 | 100% / 33.3% / 50.0% | 7 (22.6%) | 3/6 | 6/25 | 2 | 1.282 |
| E · Risk-aware | 2 / 2 / 2 / 0 | 13 / 0 / 11 / 1 | 100% / 33.3% / 50.0% | 13 (41.9%) | 4/6 | 11/25 | 2 | 1.943 |

Groq provider p50/p95 were 0.778/1.134 s versus OpenAI's 2.448/2.996 s. Admission p50/p95 were 58.086/58.991 s versus 0/0 ms. Measured total time was 58.973/59.964 s versus 2.448/2.997 s. The offline evaluator has no BullMQ queue. Groq reported 39,709 input, 4,698 output and 1,910 reasoning tokens on 30 calls. OpenAI reported 37,935 input, 3,517 output and zero reasoning tokens on 31 calls. Groq had one unknown-usage call. Replay latency remains unavailable. The full OpenAI-only 75-row result has 80.0% precision, 28.6% recall and 42.1% F1, with 52 reviews. [Phase 2B report](phase-2b-development-benchmark.md)

## Verification at the budget gate

Frozen install, lint, format checks, strict type checks and production builds passed. The offline checks reproduced the original Phase 2B score and the provisional official freeze. The suite passed 80 unit tests, including reserve-before-dispatch, a simulated provider quota stop, and protected resume. The disposable mock stack passed 10 integration and six browser tests, database guards and a PostgreSQL/Redis restart. The browser verification remains mock-only. The unapproved live spec is disabled by default. No official corpus or gold was opened.

## Live application approval proposal

Use two synthetic postings on a disposable local stack. With the currently provisional OpenAI profile:

| Case | Browser operation | Expected policy outcome | New provider calls |
| --- | --- | --- | ---: |
| A · Library training role with a required paid jobs-directory subscription **after** probation | Create and submit as a single posting under v1 | No supplied evidence of a pre-hire fee under §1. Expect ALLOWED if the employer and remaining terms are sufficient. Record any actual review or violation. | 1 |
| B · Same identifiable employer, ordinary online application, no applicant charge | Submit a two-posting batch containing A and B under v1 | B should be ALLOWED. A should reuse its prior revision/policy/config result and incur no new reservation. | 1 |
| A · Same immutable revision after publisher adds explicit §6 requiring a violation for the described subscription | Create draft and publish through the UI, then backfill A | Expect VIOLATING with §6 and a verbatim subscription quote in the description. Preserve the actual v1 and new-version decisions unchanged. | 1 |

The three expected calls cost about **$0.0108** using the full OpenAI selection mean of $3.589 per 1,000. Exact serialized prompt estimates for the two fixtures and two snapshots reserve 5,635, 5,455 and 5,919 input tokens. At a 1,024-token billed output cap the three calls reserve **$0.064738**. The worker allows up to two harness attempts per durable claim and three claims, so the same fixture set reserves up to **$0.388428** under all 18 possible attempts. The more conservative full-cap envelope is **$0.634752**. Proposed ceiling **$0.65** on OpenAI only, using a dedicated budget ID. These are usage-priced and reservation estimates, not invoice guarantees. The rare case where a client is interrupted after provider dispatch can incur another attempt.

Use the browser path from session login and same-origin submission through NestJS, BullMQ, worker and persisted result. Check job and receipt states, provider/model/effort/prompt identity, pinned policy hashes, actual usage and reasoning reporting, reservations and queue timing. Inspect the exact UTF-16 evidence highlight, verify both historical results against the same source revision, and count reservations after deduplication. Check that provider keys are scoped to the worker, browser payloads contain only sanitized fields, and logs omit posting contents and secrets. If the live model interprets A differently, keep the actual output and explicitly report the discrepancy.

## Retry and validation decision criteria

The comparison uses one attempt under each provider with independent contexts. The official first-attempt profile measures validity, judgment and reliability for one provider dispatch and makes the cost and failure outputs comparable to the development run. The live application check measures the current retrying worker, including bounded transient recovery and recovery from an expired processing claim. Its observed cost or reliability cannot be attributed to the first-attempt evaluator. A future production-style official profile would require specifying the retry classes, maximum attempts, rate and spend reservations, and reporting first-attempt and recovered outcomes separately before any official exposure.

The prior frozen validation score has 20 legitimate rows and zero historical positives. Its 14 allowed, two violating and four review outcomes supply evidence about workload and possible false positives. Fraud recall and triage recall are undefined. Preserve this cohort without tuning. A new stratified and content-deduplicated development validation cohort would be required before adopting or tuning a replay-derived routing policy, retry policy, prompt or threshold based on this comparison. For an unchanged single-provider profile, independent positive-class validation would improve confidence, but it is not a prerequisite for the one-shot assignment benchmark. Any fresh paid validation requires its own approval. Freeze the seed, class counts, exact-content groups, scorer and tested alternatives before inspecting new posting text or model outputs; report the chosen class mix and uncertainty.

The frozen development validation class counts were independently verified by joining the recorded 20 development IDs to the separated development-validation gold export. The remaining validation split contains 3,321 legitimate and 153 historical fraud candidates before excluding any content groups that overlap inspected validation examples. The fixed 75-row selection contains 75 distinct exact source-field tuples. Similar templates can still create correlated errors.

A paired selection example also illustrates the gap between the rubric and historical gold. On 3295, OpenAI cited §3 for a legitimate warehouse technician handling customers' shipments via named carriers. The quotes are exact and support shipment handling. The source describes normal warehouse fulfillment, leaving a policy interpretation question about whether §3 should cover ordinary logistics. On fraud-positive 11760, the text describes a named recruiter and detailed engineering work, and signing or referral bonuses do not establish fees charged to applicants. Treat that allowed result as a historical false negative and distinguish the limited policy evidence. On fraud-positive 13460, the quoted combination of pay, hours and lack of required experience directly supports §4. These observations support manual review of substantive grounding separately from exact matching and binary scores.

After approval, configure a private Compose environment with a fresh `CLASSIFICATION_BUDGET_ID`, the approved OpenAI ceiling, `CLASSIFICATION_STRATEGY=openai-only` and only the OpenAI key. Reuse the Phase 4 publisher account setup with newly generated credentials. In an isolated project, use the live override together with the base and loopback test files. The last override should be the live one.

```sh
docker compose --env-file "$PRIVATE_ENV" -p gatekeeper-phase5-live \
  -f docker-compose.yml -f tests/compose.integration.yml \
  -f docker-compose.live.yml up --build -d --wait
# Set GATEKEEPER_TEST_WEB_URL to the loopback web port for this project.
GATEKEEPER_APPROVED_LIVE_APP=1 pnpm test:e2e tests/live-application.e2e.ts
```

Use the privately exported publisher login key for the browser test. Record the aggregate reservation count and total from `ProviderReservation` for that budget ID. Compute time to first claim from the job creation time and first recorded attempt start, and keep provider latency and admission time separate. Examine browser observations, worker status and sanitized traces for each job. The wrapper keeps private observations in the run directory under `evaluation/datasets/`. Direct Playwright runs default to `test-results/phase5-live/`.

The Phase 5 continuation supplied another concrete fallback case. On development row 5506, Groq returned HTTP 200 with reported usage and a normal stop, but its first response failed the structured-output contract. Under the frozen one-attempt protocol, the evaluator recorded a terminal technical failure. The recorded OpenAI result independently cited §4 and §5, with exact pay and skill-requirement quotations supporting §4 and generic employer wording supporting §5 review. A D/E replay can recover this historical fraud positive via validation fallback. That replay uses the two saved decisions and does not measure the joint runtime path.

## December 18 quota checkpoint

Groq returned HTTP 200 for all 26 newly dispatched rows. Twenty-five validated, with 17 ALLOWED, seven NEEDS_REVIEW and one VIOLATING. One failed structured-output validation. There were no new exact-evidence failures or unresolved dispatches. The continuation stopped with one request left in the daily bucket and 18 frozen rows still unstarted. The provider reset timestamp is **December 19, 2026 at 14:23:06 UTC (21:23:06 Vietnam time)**. A local continuation is waiting for that timestamp. It uses the same protected journal, approved cap and source hashes and writes a separate offline score on completion. It exits on unexpected failures. The machine must stay running for the local wait to complete.

The 26 calls reported 34,828 input tokens and 3,997 billed output tokens, including 1,574 reasoning tokens. Usage priced to **$0.00735968**, or **$0.2831 per 1,000** at the observed mean. Maximum reservations held **$0.03969725** against the approved **$0.10**. The remaining 18 have an estimated full reservation sum of **$0.02627477**, including all billed completion allowance.

Provider p50/p95 on the new calls were 2.060/5.460 s. Local admission took 7/10 ms, and the separate rate scheduler waited 57.898/59.225 s. Scheduled-to-outcome latency was 60.076/63.141 s. The restricted evaluator has no BullMQ queue. These times include one throttled account and do not indicate production latency.

### Interim comparison on 57 of 75 rows

The paired population contains nine historical fraud and 48 historically legitimate postings. Keep the 18 unstarted as a separate coverage gap. Technical outcomes remain in the paired scoring denominator. The confusion cells are Allowed / Violating / Needs review / Failed. A and B are independent live calls. C–E are offline replays. Replay figures sum the saved primary and counterfactual fallback attempts and omit latency.

| Strategy | Fraud cells | Legitimate cells | Fraud precision / recall / F1 | Review | Fraud triage | Terminal failures / evidence failures | USD / 1,000 |
| --- | --- | --- | --- | --- | --- | --- | ---: |
| A · Groq | 2 / 2 / 3 / 2 | 35 / 0 / 11 / 2 | 100% / 22.2% / 36.4% | 14 (24.6%) | 5/9 | 4/57 / 2/57 | 0.277 |
| B · OpenAI | 1 / 3 / 5 / 0 | 16 / 1 / 31 / 0 | 75% / 33.3% / 46.2% | 36 (63.2%) | 8/9 | 0/57 / 0/57 | 3.605 |
| C · Review | 3 / 2 / 2 / 2 | 35 / 1 / 10 / 2 | 66.7% / 22.2% / 33.3% | 12 (21.1%) | 4/9 | 4/57 / 2/71 | 1.150 |
| D · Review and fallback | 3 / 4 / 2 / 0 | 35 / 1 / 11 / 1 | 80% / 44.4% / 57.1% | 13 (22.8%) | 6/9 | 1/57 / 2/74 | 1.349 |
| E · Risk-aware | 2 / 4 / 3 / 0 | 25 / 1 / 21 / 1 | 80% / 44.4% / 57.1% | 24 (42.1%) | 7/9 | 1/57 / 2/85 | 1.991 |

Evidence failures are divided by simulated or actual provider dispatches, and terminal failures by postings. One earlier Groq HTTP 400 has unknown usage and is excluded from usage-derived dollars. On the paired slice A used 74,537 input / 8,695 billed output / 3,484 reasoning tokens, with $0.01580149 reported usage cost. B used 70,215 / 6,504 / 0, with $0.20547. C, D and E respectively consumed a replay-equivalent 91,715 / 10,234 / 3,484, 95,322 / 10,647 / 3,484, and 107,758 / 11,821 / 3,484. Their replay-equivalent costs were $0.06554749, $0.07689149 and $0.11350349. Reasoning tokens are included in billed completion totals. On the full paired slice, provider p50/p95 were 0.973/4.570 s for Groq and 2.362/2.996 s for OpenAI. Combined scheduler-to-outcome p50/p95 were 59.156/62.705 s and 2.363/2.997 s respectively. This combined view sums wait and harness time per posting before calculating percentiles. The original Groq run tracked most wait inside the harness admission hook. The resumed run tracked rate scheduling outside the harness. Separate wait-only quantiles across the two runs are sensitive to that distinction.

This slice favors OpenAI for first-attempt reliability and triage, with a substantially higher manual review burden. D is the current production candidate for further validation. It estimates better binary fraud F1 than either live lane and lower review volume than OpenAI, but captures two fewer fraud cases for triage than OpenAI on the interim save. E adds one such case to D at the cost of ten additional legitimate reviews and higher replay spend. Review-only C loses one triaged fraud and adds one historical false positive relative to Groq. Freeze recommendation remains provisional until the full paired comparison completes.

## Independent development validation proposal

A private, deterministic 24-member sample is frozen with **8 historical fraud and 16 legitimate** records. The seed is `gatekeeper-phase5-independent-validation-v1`. The selector reads the pinned development-validation export and its separate development gold, uses the fixed ID manifest only for membership exclusion, and excludes all known prior evaluation IDs and matching exact-content groups. The existing split already excludes official cross-partition exact duplicates. It collapses exact-content duplicates and discards conflicting-label groups inside the eligible population, ranks by SHA-256 of seed and content fingerprint, and selects within each class. The preceding frozen validation comprised 20 legitimate records and zero fraud positives. The eligible deduplicated population was 3,421 groups after filtering. No selected text or per-row labels were inspected. Unknown near-duplicates and undocumented historical exposure remain limitations.

The private manifest has SHA-256 `1635d35e90a3eb1d37fdea9f743bc3702eb3685c528b8060f4e2946eb32b7dc1`. Reproduce it after building evaluation with `node evaluation/dist/prepare-independent-validation.js`. This command checks idempotency against the original private manifest and prints only aggregate counts, cost and digest.

Propose 24 OpenAI Sol calls with the same v1, prompt v2, low reasoning effort, and first-attempt profile as the official candidate. Expected usage-priced cost is about **$0.0861** at the 75-row development mean. Serialized prompt reservations total **$0.612556**, and the full token-cap envelope is **$0.846336**. Proposed spending ceiling **$0.85**. Use gold only for pre-run sampling balance and the post-run score. Report definitive fraud recall and triage recall, legitimate review and false-positive counts, terminal and evidence failures, semantic review of the predicted violations and misses, and usage and latency. With eight fraud positives, one outcome moves recall by 12.5 percentage points. Class enrichment prevents interpreting precision as a production estimate. Treat this as a bounded challenge to the frozen candidate. A production routing experiment would need its own approval and predeclared comparison. No validation calls have been made.

## Observed Phase 5B live application run

On December 19 Vietnam time, the disposable local stack completed the actual Next.js → NestJS → BullMQ → worker → harness → OpenAI → PostgreSQL → analyst UI path. OpenAI GPT-6.2 Sol used low reasoning effort, prompt `recruitment-labeling-2`, strict exact evidence, and one provider attempt on each successful job. The application retained its configured recovery and retry bounds. Three logical jobs succeeded with zero retries, technical failures, or evidence validation failures. The two-item batch reused the previously completed v1 job and dispatched one new request.

| Operation | Actual decision | Queue / admission / provider / total | Input / billed output / reasoning | Usage-derived USD |
| --- | --- | --- | --- | ---: |
| Single subscription posting, v1 | ALLOWED | 0.688 / 0.014 / 3.731 / 4.474 s | 1,001 / 137 / 0 | 0.003372 |
| New ordinary posting in batch, v1 | NEEDS_REVIEW (§5) | 0.538 / 0.005 / 4.190 / 4.742 s | 967 / 120 / 0 | 0.003134 |
| Subscription backfill, `live-demo-d807834b` | VIOLATING (§6) | 0.238 / 51.125 / 3.905 / 55.283 s | 1,054 / 130 / 0 | 0.003408 |
| Total | Three charged calls | | 3,022 / 387 / 0 | **0.009914** |

All three calls supplied complete usage. PostgreSQL recorded exactly **$0.064738** in upper-bound reservations against the separate **$0.65** ceiling. The backfill waited for the previous batch's 6,479-token reservation to leave the 60-second shared background window before admitting its 6,943-token reservation. Together these would exceed the 12,000 background tokens per minute. A separate probe of the running worker's admission module set a process-local limit equal to the ledger's existing total and observed `BUDGET_EXHAUSTED`, with no additional ledger row or network dispatch.

The subscription posting's v1 response quoted that applicants pay nothing to apply or start work and that the requirement only applies after paid probation. Those phrases are relevant to the timing condition in v1 §1. Through the browser, the publisher added §6 and published policy snapshot `b86d4aeca2e1489b13607e0b61efa967140abec25eb5bf49a491e74ea9feb1db`. The v1 snapshot stayed at `bf03cb8c1027c6a5e02048c3bea272fcab2e0fbd0680494a34883c649c618e18`. A backfill of the same immutable revision and execution configuration returned `VIOLATING` with the quote “After probation, you must subscribe to our paid jobs directory.” The quote explicitly supplies the timing, payment and requirement in §6. The analyst page highlighted the same description at UTF-16 offsets 182–245. The history API retained both results and the database rejected an update to the v1 classification. The harness and prompt were unchanged.

The ordinary control was expected to be allowed. OpenAI instead cited the profile's literal statement that the employer was synthetic and returned `NEEDS_REVIEW` under §5. This was a grounded response to the fixture wording. The live test kept the actual outcome and the control contributes no evidence of general real-world false-positive behavior.

The browser response checks found no provider credential fields. The API and web containers had neither provider credential and the runtime images had no evaluation datasets or fixed ID files. The known OpenAI key and synthetic posting body were absent from the inspected logs. The isolated live stack and ephemeral credentials were removed. The base stack retains mock inference. Screenshots, the three sanitized traces and the ledger are stored in the Git-ignored `evaluation/datasets/gatekeeper-phase5-2e2b8e4e/` directory. To reproduce after separate approval, use `GATEKEEPER_APPROVED_LIVE_APP=1 bash scripts/verify-phase5-live.sh` from the repository root. It uses a new budget ID and owner-only credentials, creates an isolated stack, records screenshots, checks admission, and tears down the stack.

### Configuration at the live checkpoint

Keep OpenAI-only Sol, low effort, prompt v2 and strict evidence as the provisional official configuration. The live success confirms provider compatibility and the policy adaptation path. The identical one-attempt, no-retry official configuration measures first-attempt behavior on v1. Report the operational worker timings separately, including the observed admission wait. The 57-row comparison still supports evaluating review-plus-fallback as a possible production configuration with its own evidence and capacity requirements. Groq's remaining 18 comparison calls are still awaiting the recorded provider reset; the six-hour-old local continuation was confirmed active during the live run. The full pairing and any separately approved independent validation must be evaluated on their own evidence before a final freeze. Official execution requires separate authorization.

The live v1 database hash covers the stored policy content. The provisional evaluator freeze uses an independent hash of the same content plus version and output rules. Its v1 loader verifies the database-style content hash against the committed rules metadata before deriving the evaluator digest. The demo snapshot is isolated from both v1 representations.

Phase 5B verification passed the frozen install, lint, format, type check, production build, 80 unit tests, 10 mock integration tests, six mock browser tests, and the separately approved live browser test. The mock rerun exposed mobile overflow when a policy filter contained long section titles. Constraining the filter's internal grid and native select width fixed it, and the full regression suite passed afterward. The private validation manifest, provisional freeze and interim paired report reproduced offline.
