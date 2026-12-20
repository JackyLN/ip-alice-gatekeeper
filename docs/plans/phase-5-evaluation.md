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
- Reproduce the official configuration with `node evaluation/dist/official-benchmark.js --freeze`, or verify the committed file with `node evaluation/dist/official-benchmark.js --verify-freeze evaluation/official-freeze.json`. These checks use a synthetic request and read only source/configuration files.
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

## Official run command at the approval checkpoint

The versioned configuration measures first-attempt performance on the assignment's policy v1. Only `VIOLATING` is binary positive. `NEEDS_REVIEW` and technical failure remain separate cells and count as false negatives for historical fraud. Report both definitive classification and review-or-violation triage. Pre-dispatch input exclusions and dispatches with uncertain completion remain in the denominator. The evaluator performs strict structured output and exact UTF-16 quote verification. No model escalation or retries are enabled. The worker retains its operational retries and quota admission behavior.

After separate authorization, use Node 24.24.0, the frozen lockfile and an owner-only results directory outside the repository. Supply the approved source CSV path, the exact frozen file digest, and the approved spending ceiling. Reuse the same journal for any resume.

```sh
pnpm install --frozen-lockfile
pnpm build
node evaluation/dist/official-benchmark.js --verify-freeze evaluation/official-freeze.json

GATEKEEPER_OFFICIAL_APPROVED="$APPROVED_FREEZE_SHA256" \
  node evaluation/dist/official-benchmark.js --execute \
  evaluation/official-freeze.json "$APPROVED_FREEZE_SHA256" \
  --approved-usd=15 "$PRIVATE_CSV" "$PRIVATE_RESULTS/official-v1.jsonl"
```

The displayed USD 15 is the proposed ceiling. Use the amount actually approved. Verify the command's private receipt before running the distinct scorer. Score only after all 400 slots are represented. The scorer takes the private journal, freeze file, source CSV and the same `--approved-usd` flag, with the same approval digest in the environment. The official outputs and gold stay in the restricted evaluation workspace. Neither the application API nor its public aggregate fixtures receive row-level official data.

## Independent development validation results

The approved $0.85 run made 24 single-attempt OpenAI Sol calls using low effort, prompt v2, original v1, strict structured output and exact evidence. The run completed all 24 frozen IDs. Every request reported usage and validated. There were zero retries, escalations, technical failures, evidence failures and unstarted rows.

| Historical gold | Allowed | Violating | Needs review | Failed |
| --- | ---: | ---: | ---: | ---: |
| Fraud | 2 | 1 | 5 | 0 |
| Legitimate | 14 | 0 | 2 | 0 |

Fraud **precision was 100%** from one predicted violation, **recall was 12.5%** and **F1 was 22.2%**. Fraud triage was **6/8 (75.0%)**. Review was **7/24 (29.2%)**, including **2/16 (12.5%)** of historical legitimate postings. Definitive coverage was **17/24 (70.8%)**. Provider p50/p95 were **2.537/3.501 s**. Usage was **33,729 input and 2,641 billed output tokens**, with zero reported reasoning tokens. Usage-derived cost was **$0.093868**, or **$3.911 per 1,000**. The journal recorded **$0.612556** of maximum reservations.

### Semantic evidence review

- The lone §4 violation was substantively grounded. The ad promised $400–$500 per day for one to two hours of work without experience. The same output also cited §5. The quote substantiates compensation, while the §5 rationale relies on the absent employer profile/name. This record resembles a selection example and shares its masked URL. Exact deduplication missed that near-duplicate, limiting the independence of the single definitive true positive. Preserve the frozen sample and its denominator.
- An email/CV submission quote supported uncertainty under §2. The address and link destination were unavailable, so the model left the historically fraudulent posting in review without inferring that the address was personal.
- §5 reviews included missing identity, redacted contact and inconsistent industry or job location. An exact quote naming LabCorp supports a stated employer claim. Its authenticity was unresolved from the source alone, making the review plausible and potentially conservative. Missing-field rationale can be reasonable with no quote. Exact matching gives no measure of whether every applicable rule was found.
- Two historically fraudulent postings were allowed. One described routine shipping and internal mail with no stated forwarding scheme or candidate-paid checks. The other included home-office equipment requirements without asking applicants to buy it and a plausible customer-service salary range. These are binary false negatives. The available source fields leave the historical fraud mechanism uncertain.

Eight positives yield a 12.5-point recall swing per posting. Cue enrichment, the stratified class mix and near-duplicate risk limit generalization. These results give no production base rate or review-load estimate. No tuning followed the validation run. Reproduce the private aggregate score with `node evaluation/dist/run-independent-validation.js --score`. The authorized execution entry point was `node evaluation/dist/run-independent-validation.js --execute --approved-usd=0.85` and skips all recorded or uncertain dispatches.

### Final model decision at the official approval checkpoint

Select **OpenAI GPT-6.2 Sol, low effort, prompt v2, original v1 with strict evidence, one attempt and no escalation**. This is supported by complete structurally valid coverage on 75 selection and 24 independent validation postings, no observed exact-evidence failures in either cohort, successful application verification, and strong fraud triage relative to the paired Groq lane. The lower definitive recall in independent validation and the semantic limitations matter. The evidence favors a reliable policy baseline for the assignment, with modest cost and measured latency, while leaving substantial uncertainty about production enforcement.

Keep review-plus-fallback as a prospective production strategy. On the available 57 pairs its replay had 57.1% fraud F1, 13 reviews, one terminal failure and $1.349 per 1,000, versus OpenAI's 46.2%, 36 reviews, no failures and $3.605 per 1,000. OpenAI triaged 8/9 historical fraud cases versus 6/9 for fallback. The evaluation-only decision prioritizes reproducible actual first-attempt behavior and high triage capture. The production proposal targets a cost and review-capacity tradeoff and still needs a representative live routing evaluation, semantic policy review and capacity testing. The Groq journal remains at 57/75 paired, with 18 unstarted until the provider reset. This secondary comparison does not block the official approval request.

Official expected spend is approximately **$1.47** using the pooled 99-posting mean across the two OpenAI development cohorts. The separate cohort means project a **$1.44–$1.56** range for 400. The maximum reservation remains **$14.1056** under the fixed input and billed-output limits. The proposed approval ceiling is **$15**. The estimates use the verified December 18 price card and include no cache discounts. The actual holdout token and review distributions remain unknown.

The selected profile is frozen in `evaluation/official-freeze.json` with file SHA-256 `40ff3a17bca27757af55857b45814bae4ad673f8ad3235cda0f1cf81c26a5011`. Offline checks reproduced the independent validation score, verified the freeze against the build, and rejected a reasoning-effort change. The frozen dependency install, lint, formatting, type checks, production build, 80 unit tests, 10 integration tests and six mock browser tests passed. The accepted live screenshots remain in the original private directory. Official holdout postings and gold remain unopened.

## Phase 5C official evaluation

1. Verify the approved configuration and private source before any dispatch. Confirm manifest uniqueness and class counts through aggregate checks. Verify prompt isolation, spending, drift and journal recovery with deterministic tests.
2. Dispatch only under the approved SHA-256 `40ff3a17bca27757af55857b45814bae4ad673f8ad3235cda0f1cf81c26a5011` and **$15 ceiling**. Keep the journal outside the repository. Preserve prior attempts and reservation records on any resume.
3. Lock and hash predictions before per-row gold analysis. Run the frozen scorer offline. Produce the reported confusion matrix and supplementary operational aggregates from the locked checkpoint.
4. Document a small set of actual false positives and false negatives, with de-identified evidence excerpts, policy criteria and likely causes. Retain contributing private records in the restricted evaluator.
5. Export only the aggregate report to the analyst workspace, keeping provenance visible. Check API and browser parity, capture screenshots on the mock stack, and document the Phase 6 proposal for separate approval.

Preflight verified the freeze, pinned CSV checksum, 400 unique official IDs and historical composition of 100 fraud and 300 legitimate. The deterministic development exports contain no fixed IDs or exact matches to holdout content. The inference adapter serializes an allowlist of source fields and the posting ID, with no historical labels. All 79 targeted preflight tests passed. The frozen size cap leaves 397 provider-eligible inputs and three input-cap failures. The file-specific maximum reservation is **$10.254426**. The cap-wide reservation maximum remains **$14.1056**.

The approved run keeps one dispatch per admitted record with a write-ahead reservation and no automatic retry or provider escalation. Groq development continuation uses its own existing $0.10 authorization and journal.

### Completed 75-posting development comparison

The remaining 18 Groq calls resumed after the recorded provider reset. The earlier waiting launcher was still idle after the reset, so it was stopped and its exit verified before starting the continuation against the same journal. All 18 calls validated with usage reports and cost **$0.00497884**. The full 44-call continuation retained the existing **$0.10** approval, used **$0.01233852** at published prices, and reserved **$0.06597202**. It recorded one structured-output failure in the earlier tranche. There are no remaining or ambiguous calls. Score offline with `node evaluation/dist/score-development-benchmark.js --include-phase-5` and redirect to a private file. The completed private score is saved as `evaluation/datasets/phase-5-score-complete.json`.

The common 75-row population has **14 historical fraud and 61 legitimate**. A and B are independently measured first attempts. C through E are paired offline routing replays. Matrix cells are in Allowed / Violating / Review / Failed order.

| Strategy | Fraud cells | Legitimate cells | Precision / recall / F1 | Review | Fraud triage | Legitimate review | Failed / evidence failures | USD / 1,000 |
| --- | --- | --- | --- | ---: | ---: | ---: | ---: | ---: |
| A · Groq | 3 / 3 / 6 / 2 | 42 / 0 / 17 / 2 | 100.0% / 21.4% / 35.3% | 23 (30.7%) | 9/14 | 17/61 | 4/75 / 2/75 | 0.277 |
| B · OpenAI | 1 / 4 / 9 / 0 | 17 / 1 / 43 / 0 | 80.0% / 28.6% / 42.1% | 52 (69.3%) | 13/14 | 43/61 | 0/75 / 0/75 | 3.589 |
| C · Review escalation | 4 / 3 / 5 / 2 | 43 / 1 / 15 / 2 | 75.0% / 21.4% / 33.3% | 20 (26.7%) | 8/14 | 15/61 | 4/75 / 2/98 | 1.360 |
| D · Review plus fallback | 4 / 5 / 5 / 0 | 43 / 1 / 16 / 1 | 83.3% / 35.7% / 50.0% | 21 (28.0%) | 10/14 | 16/61 | 1/75 / 2/101 | 1.511 |
| E · Risk-aware | 2 / 5 / 7 / 0 | 32 / 1 / 27 / 1 | 83.3% / 35.7% / 50.0% | 34 (45.3%) | 12/14 | 27/61 | 1/75 / 2/114 | 2.088 |

| Strategy | Input / billed output / reasoning tokens | Known usage USD | Provider p50/p95 | Scheduler-to-outcome p50/p95 |
| --- | --- | ---: | --- | --- |
| A · Groq | 97,573 / 11,647 / 4,655 | 0.02078033 | 1.209 / 4.570 s | 59.260 / 62.705 s |
| B · OpenAI | 91,487 / 8,619 / 0 | 0.269164 | 2.452 / 2.958 s | 2.453 / 2.959 s |
| C · Replay equivalent | 125,370 / 14,208 / 4,655 | 0.10198433 | — | — |
| D · Replay equivalent | 128,977 / 14,621 / 4,655 | 0.11332833 | — | — |
| E · Replay equivalent | 143,631 / 16,017 / 4,655 | 0.15659633 | — | — |

Groq's original lane recorded admission wait p50/p95 of 8 ms / 58.708 s over the combined cohort. The resumed lane's rate scheduling was tracked outside harness admission. The external scheduler p50/p95 were 56.260 / 58.982 s across the combined journal. The scheduler-to-outcome distribution sums per-row external wait and harness time before calculating percentiles. OpenAI's admission and external wait p50/p95 were 0/0 ms. The evaluator has no application queue. One Groq HTTP 400 lacked usage and remains visible; it flows through the replays as an unpriced attempt. Billed output includes reported reasoning tokens.

C escalates 23 reviews, losing one fraud triage case and adding one historical false positive relative to A. D adds three validation fallbacks and recovers two definitive fraud results relative to C. It captures 10/14 for triage compared with OpenAI's 13/14. E adds 13 risk escalations, triages two additional fraud postings and sends 11 more legitimate postings to review than D, with equal F1 and higher replay cost. Keep D as a candidate for an independent live test and retain the originally approved first-attempt configuration as the official reference.

### Official execution receipt

The single authorized run completed on December 19, 2026 between 14:22:16 and 14:58:58 UTC. It accounted for 400 postings, with **397 successful first attempts**, **three input-cap failures** and zero retries, escalation, missing usage, unresolved or unstarted entries. Usage-derived spending was **$1.559240** against the approved **$15** ceiling. The journal's conservative reservation was **$10.254426**.

The locked journal SHA-256 is `25672aa4bf4aacd0b918e468c8d832791f2059bb028218cb64e57cf8c822485f`. Reported use was 562,415 input and 43,441 billed output tokens, with zero reported reasoning tokens. The same frozen scorer reproduced the saved private score byte for byte. The offline aggregate export also reproduced byte for byte and matched the application fixture exactly. [Score, timing and offline commands](../../RESULTS.md#official-results)

The full four-column matrix reports precision of 58.5%, recall of 24.0%, F1 of 34.0%, fraud triage recall of 66.0%, and a 30.8% manual review rate. Exact evidence and structured output passed on every call. Semantic examples distinguish policy ambiguity, unsupported interpretations and insufficient source evidence. The frozen configuration was retained throughout. The holdout is now available for audit and remains ineligible for development. [Error analysis and next phase](../../RESULTS.md#misclassification-analysis)

### Phase 5C verification and stop point

The final local checks passed the frozen install, lint, formatting, type checks, production build, Compose validation, 80 unit tests, 10 integration tests and seven browser tests. The PostgreSQL database guards and the PostgreSQL/Redis restart passed. The mobile Evaluation matrix needed a constrained grid track and tighter padding. The final browser run verified the aggregate matrix, headline metrics, usage cost and mobile layout. It captured `test-results/phase5c-screenshots/official-1440.png` and `official-375.png`. The existing Phase 5B live screenshots and the private development checkpoints are preserved. No provider inference was incurred by the regression or reproduction.

Phase 5C is closed with the official journal read-only and the finalized results available through the aggregate Evaluation workspace. The next checkpoint is a separately approved Phase 6 walkthrough and development-only production-validation proposal. [Phase 6 scope](../../RESULTS.md#limitations-and-phase-6-proposal)
