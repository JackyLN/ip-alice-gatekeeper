# Gatekeeper evaluation results

Gatekeeper applies the recruitment-fraud policy to the text supplied in each posting. The assignment benchmark measures agreement with historical EMSCAD fraud labels. A historically fraudulent posting can lack evidence of a policy violation in the available fields. A historically legitimate posting can contain text that the policy requires an analyst to review or would classify as violating.

On the official 400-posting holdout, the frozen configuration reached **58.5% precision, 24.0% recall and 34.0% F1**. It captured **66.0%** of historical fraud for triage and sent **30.8%** of postings to manual review. All 397 provider calls passed validation. Three inputs exceeded the frozen prompt cap and stayed in the denominator. Usage-derived cost was **$1.559240**.

## Dataset and frozen configuration

The official evaluation uses all 400 assignment IDs, with 100 historical fraud and 300 historical legitimate labels. The pinned EMSCAD source contains 17,880 postings. The official IDs have no overlap with the development pool. Thirteen exact content matches in the development pool were excluded from experimental splits. Near-duplicate overlap was unmeasured. The CSV, assignment manifest, posting text, predictions and row-level gold remain private. [Dataset and isolation checks](EVALUATION.md#data-provenance-and-isolation)

| Component | Frozen configuration |
| --- | --- |
| Model and policy | OpenAI `gpt-6.2-sol`, low reasoning, original recruitment-fraud policy v1 |
| Prompt and contract | `recruitment-labeling-2`, strict seven-field JSON Schema, exact quotes with verified UTF-16 offsets |
| Dispatch | Sequential, 60 requests/minute and 100,000 reserved tokens/minute, one attempt, no escalation |
| Limits | 30-second provider timeout, 120-second harness deadline, 12,000 UTF-8 prompt bytes plus 512 reserved input tokens, 1,024 billed output tokens |
| Execution | Node 24.24.0, `gatekeeper-checkpointed-evaluation-1`, `gatekeeper-historical-fraud-score-1` |
| Pricing | December 18, 2026 public rates, $2 per million input tokens and $10 per million billed output tokens. Reported reasoning is included in billed output. |
| Authorization | $15 ceiling for the approved freeze only. Expected usage-derived cost $1.47, cap-wide maximum reservation $14.1056. |

The freeze file hashes the harness, runner and scorer sources and compiled modules, prompt serialization, schema, source CSV and canonical ID list. Its SHA-256 is `40ff3a17bca27757af55857b45814bae4ad673f8ad3235cda0f1cf81c26a5011`. The v1 policy content hash is `bf03cb8c1027c6a5e02048c3bea272fcab2e0fbd0680494a34883c649c618e18`. [Frozen configuration and fingerprints](evaluation/official-freeze.json)

## Official results

The single run started at 14:22:16 UTC and completed at 14:58:58 UTC on December 19, 2026. The journal accounts for all 400 inputs and was locked before individual errors were examined. Journal SHA-256 is `25672aa4bf4aacd0b918e468c8d832791f2059bb028218cb64e57cf8c822485f`.

| Historical gold | ALLOWED | VIOLATING | NEEDS_REVIEW | FAILED | Total |
| --- | ---: | ---: | ---: | ---: | ---: |
| Fraud | 33 | 24 | 42 | 1 | 100 |
| Legitimate | 200 | 17 | 81 | 2 | 300 |
| Total | 233 | 41 | 123 | 3 | 400 |

| Binary comparison | Predicted fraud | Predicted negative |
| --- | ---: | ---: |
| Historical fraud | 24 TP | 76 FN |
| Historical legitimate | 17 FP | 283 TN |

| Primary metric | Estimate | Wilson 95% interval |
| --- | ---: | ---: |
| Fraud precision | 24/41 · 58.5% | 43.4–72.2% |
| Fraud recall | 24/100 · 24.0% | 16.7–33.2% |
| Fraud F1 | 34.0% | — |

| Supplementary metric | Estimate | Wilson 95% interval |
| --- | ---: | ---: |
| Fraud triage recall | 66/100 · 66.0% | 56.3–74.5% |
| Manual review | 123/400 · 30.8% | 26.4–35.4% |
| Historical legitimate sent to review | 81/300 · 27.0% | 22.3–32.3% |
| Definitive coverage | 274/400 · 68.5% | — |
| Technical failures | 3/400 · 0.75% | 0.26–2.18% |

Triage captured 24 definitive fraud predictions plus 42 fraud reviews. It missed 33 fraud postings classified as allowed and one that exceeded the input cap. Of the 123 manual reviews, 113 cited only §5 on employer identification. Of the 17 false positives against historical gold, 13 cited §2 and four cited §3. Two also cited §5. These are cited-rule counts.

### Reliability, cost and latency

All 397 admitted requests returned HTTP 200 and passed structured output and exact-evidence validation (397/397 for each). Exact-evidence validation also accepts permitted empty evidence lists. The three input-cap failures produced no provider response or cost. There were zero retries, escalations, provider failures, unresolved dispatches or missing usage reports.

Reported usage was **562,415 input tokens**, **43,441 billed output tokens** and **0 reported reasoning tokens**. Frozen rates yield **$1.559240**, or **$3.8981 per 1,000 submitted postings**. The usage-derived total is about $0.09 above the $1.47 forecast. The ledger retained **$10.254426** in conservative reservations, below the $15 shared ceiling for this run. The usage calculation uses listed rates and excludes infrastructure, analyst time and any credits or discounts.

| Latency, nearest rank across 397 measured requests | p50 | p95 |
| --- | ---: | ---: |
| Provider call | 2.348 s | 3.134 s |
| End-to-end labeling harness | 2.353 s | 3.139 s |
| External rate scheduling | 0.283 s | 27.848 s |
| Admission and reservation within harness | 5 ms | 8 ms |
| Scheduler through terminal harness outcome | 2.819 s | 30.260 s |

The sequential scheduler took about 36 minutes 41 seconds for the run. The long scheduling tail reflects the frozen request and reservation-based token rate controls. Each combined duration sums the external wait and harness time for that posting before calculating quantiles.

### Metric definitions

The primary binary fraud prediction is `VIOLATING`. `ALLOWED`, `NEEDS_REVIEW` and `FAILED` count as binary negatives, while the full matrix shows each separately. A fraudulent review or failure is therefore a false negative in the binary score. A historical legitimate review or failure contributes to binary true negatives, so the completion and review rates are necessary to interpret the matrix. Supplementary triage recall counts fraud postings that were marked violating or sent to review. Manual review rate counts only `NEEDS_REVIEW`.

The frozen scorer measures end-to-end harness time from entry to terminal result. Provider call time, external rate scheduling and in-harness admission are reported separately. The evaluator did not traverse the application queue or database. The cost per 1,000 is reported usage priced at the frozen rates, divided by all 400 postings and multiplied by 1,000.

### Offline reproduction

With the pinned Node version, built workspace, original private ID manifest and owner-only result directory, verify the freeze and score the locked journal. Set `PRIVATE_RESULTS` and `PRIVATE_CSV` to the private directory and pinned source CSV.

```sh
umask 077
export GATEKEEPER_OFFICIAL_APPROVED=40ff3a17bca27757af55857b45814bae4ad673f8ad3235cda0f1cf81c26a5011
node evaluation/dist/official-benchmark.js --verify-freeze evaluation/official-freeze.json
(cd "$PRIVATE_RESULTS" && shasum -a 256 -c official-v1.sha256)
node evaluation/dist/official-score.js "$PRIVATE_RESULTS/official-v1.jsonl" \
  evaluation/official-freeze.json "$PRIVATE_CSV" --approved-usd=15 \
  > "$PRIVATE_RESULTS/official-v1.reproduced.json"
python3 evaluation/scripts/export-official-aggregates.py \
  "$PRIVATE_RESULTS/official-v1.jsonl" "$PRIVATE_RESULTS/official-v1.reproduced.json" \
  > "$PRIVATE_RESULTS/official-v1.aggregates.reproduced.json"
```

The scorer loads historical labels only after confirming that the approved journal accounts for all 400 postings. The score file includes private error IDs. The aggregate projection withholds row-level inputs, labels and outputs. Both commands work offline and incur no inference charges.

## Development evidence and model selection

OpenAI was selected as the official configuration after valid first attempts on all 75 selection postings and all 24 stratified independent-validation postings, plus the three-call live application check. On the 75 selection postings, it reached 80.0% precision, 28.6% recall, 42.1% F1 and 52 reviews. The independent 24-posting sample recorded **1/8** definitive fraud detections, **6/8** triaged and **7/24** reviews with no validation failures. Its only definitive true positive resembled a selection example. The official configuration was fixed before any per-row holdout analysis. [Selection evidence and independent validation](docs/plans/phase-5-evaluation.md#independent-development-validation-results)

All five strategies used the same 75 paired development postings, with 14 historical fraud and 61 legitimate. Groq and OpenAI ran independently. The other three strategies are offline replays.

| Strategy | Fraud precision | Fraud recall | F1 | Fraud triage | Manual review | Failures | USD / 1,000 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Groq, measured | 100.0% | 21.4% | 35.3% | 9/14 | 23/75 | 4 | 0.277 |
| OpenAI, measured | 80.0% | 28.6% | 42.1% | 13/14 | 52/75 | 0 | 3.589 |
| Review escalation, replay | 75.0% | 21.4% | 33.3% | 8/14 | 20/75 | 4 | 1.360 |
| Review plus fallback, replay | 83.3% | 35.7% | 50.0% | 10/14 | 21/75 | 1 | 1.511 |
| Risk-aware, replay | 83.3% | 35.7% | 50.0% | 12/14 | 34/75 | 1 | 2.088 |

Review plus fallback recovers technical or validation failures that simple review escalation misses. Its replay sent 16/61 legitimate postings to review versus 43/61 with OpenAI, but missed triage on four fraud postings versus one. Risk-aware routing recaptured two triage misses at the cost of 11 additional legitimate reviews, with equal F1. This trade-off supports testing fallback under real operating conditions before a production decision. [Full paired metrics and usage](docs/plans/phase-5-evaluation.md#completed-75-posting-development-comparison)

Review plus technical and validation fallback remains a production candidate. Its development evidence comes from reusing independently measured responses as an offline routing replay. Replay costs are estimated from the calls the route would use, with joint latency and rate-limit behavior still unmeasured. Two earlier live routing checks exercised specific paths on reused development examples. Those checks establish routing compatibility with the providers and have limited value for estimating performance. [Development routing and quota records](docs/plans/phase-5-evaluation.md#december-18-quota-checkpoint)

## Runtime policy adaptation

The live browser workflow exercised Next.js → NestJS → BullMQ → worker → harness → OpenAI → PostgreSQL → analyst UI on synthetic postings. A batch reused its first v1 result and made one new call. Publishing a policy version with §6 covering required paid job-directory subscriptions after probation produced a distinct backfill decision for the original immutable posting revision. The result moved from **ALLOWED under v1** to **VIOLATING under the published version**. The UI highlighted the verified quote “After probation, you must subscribe to our paid jobs directory.” Both decisions remained available in history, and PostgreSQL rejected an attempted update to the original result.

The three live calls reported 3,022 input and 387 billed output tokens, costing **$0.009914** under the pricing assumptions, with **$0.064738** reserved against the separate **$0.65** cap. The admission probe withheld a dispatch that would exceed the configured budget. The backfill took 55.283 s, including 51.125 s of background admission wait. The application still defaults to mock inference in local Compose. [Live results, screenshots and reproducibility](docs/plans/phase-5-evaluation.md#observed-phase-5b-live-application-run)

## Misclassification analysis

Nine purposefully selected historical disagreements illustrate different failure mechanisms. Source excerpts are shortened to omit identifiers, addresses and masked tokens. The case mapping and full validation traces remain in the private evaluator. The selections illustrate mechanisms without estimating their prevalence.

| Case | Gold → prediction | Policy and source | Adjudication and future improvement |
| --- | --- | --- | --- |
| A | Legitimate → VIOLATING | §2. “2 forms of ID at time of interview.” The next sentence allows bringing them on the first day of employment. | The exact quote supports an interview-stage request for sensitive documents. The deferral makes the request optional at that stage. This is a historical disagreement with a plausible policy finding. Clarify whether optional early presentation or in-person inspection qualifies. |
| B | Legitimate → VIOLATING | §2. “please send us your detailed CV in English” to a masked email address. | The exact text establishes an email application route. A routine CV and a masked address leave the sensitive-data and personal-address criteria unproven. Require channel-specific evidence or review when the address type is unknown. |
| C | Legitimate → VIOLATING | §§2 and 5. The source says to click “Get Started” to complete an application on “our website.” The link is masked and the employer is unnamed. | The exact evidence supports redirection and §5 review. It does not establish a personal or messaging channel or a request for sensitive data under §2. Clarify the treatment of first-party application portals and obscured destinations. |
| D | Legitimate → VIOLATING | §3. “check in and deliver packages with signature verification” appears in routine courier and mailroom duties. | The exact quote establishes package handling. The policy text can encompass literal forwarding, while the source describes ordinary internal operations without showing an applicant receiving packages independently. Adjudicate routine logistics explicitly before automating enforcement. |
| E | Legitimate → VIOLATING | §3. “Collect and disburse funds in accordance with escrow instructions.” | The exact quote supports receiving and forwarding funds, and the context is a real-estate closing role. This is a plausible policy finding under the broad wording and a historical false positive. Specify whether documented escrow or other regulated duties are exempt. |
| F | Fraud → ALLOWED | No section cited. Relevant §§2 and 4. “apply directly to this job posting” and “Direct email and phone calls are not being considered.” | The application instructions oppose an off-platform interpretation. The source supplies named recruiting parties and specialized qualifications but cannot verify that the listing was authentic. Add employer verification as an independent source of risk evidence. |
| G | Fraud → NEEDS_REVIEW | §§3 and 5. “help collect funds from creditors” and “must have a paypal account.” | Both quotes support a substantive concern, while the posting leaves forwarding mechanics unstated. The missing condition makes review defensible under v1. Adjudicate whether requiring an applicant-owned payment account for collection should itself trigger a violation. |
| H | Fraud → NEEDS_REVIEW | §5. “Locate and correct data entry errors” describes the work, and the same sentence names an organization only in a reference to its SOPs. The company profile is blank. | The quote establishes a named organization but leaves its role as employer or client unconfirmed. Review may be conservative if the operating entity can be identified elsewhere. Clarify what constitutes adequate employer identification and retain uncertainty where corroboration is unavailable. |
| I | Fraud → FAILED | No section or model evidence. The long industrial role includes “Perform switching of electrical equipment” among extensive duty and qualification text. | The row exceeded the serialized-input limit before dispatch. The excerpt establishes only the role context. Evaluate an independently budgeted long-input workflow with original evidence offsets preserved. |

## Verification

The frozen dependency install, lint, formatting, type checks, production build and Compose configuration checks passed. The final regression passed 80 unit tests, 10 integration tests, seven browser tests, database guards and a PostgreSQL/Redis restart. The browser verified the displayed aggregates against the API on the disposable mock stack and checked layout at 375 px. Desktop and mobile captures are saved locally in `test-results/phase5c-screenshots/`. The displayed official aggregate comes from the measured OpenAI run. The browser regression itself used mock inference.

## Limitations and Phase 6 proposal

The fixed evaluation has a 25% historical fraud prevalence, compared with about 4.8% in the source. The marked results describe this sample and first-attempt configuration. Confidence intervals describe binomial uncertainty conditional on the sample and omit selection effects, dependence between duplicate or similar postings, label error and provider drift. Exact substring validation verifies quotation provenance. Whether the quote is sufficient to justify a policy decision requires semantic review.

1. Use the frozen results, the sanitized Evaluation workspace and the existing synthetic policy demonstration for the assignment walkthrough. Keep the private evaluator separate from app runtime.
2. Predefine a separate development-only policy adjudication study. Have reviewers record the exact supporting criterion, evidence sufficiency and disagreements. Calibrate realistic review workload with a representative class mix and near-duplicate controls.
3. If separately approved, compare the OpenAI reference and review-plus-fallback on an independent cohort through the application. Measure worker retries, provider quota pressure, queue latency, cost, policy-conformant errors and reviewer throughput. Define promotion criteria before inference.
4. Review operations readiness and a deployment plan separately, including monitoring, review staffing and rollback for versioned decisions.
