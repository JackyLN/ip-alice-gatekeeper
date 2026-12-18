# Phase 2B development benchmark

The approved scope is the existing 75-posting selection manifest, a prompt comparison on its first six cases and eight new synthetic controls, up to two live hybrid checks, and one frozen 20-posting validation sample. The additional shared ceiling is USD 5.00. Preflight calculated $2.69392 for the comparison and $0.70528 for validation under conservative request reservations. No retries are configured for these measurements. One escalation is allowed in a live hybrid check. Configuration excludes historical gold, and only the offline scorer joins it after predictions.

The selection manifest contains 14 historical fraud and 61 legitimate records. The loader verifies the pinned development split and excludes the official identifiers and exact cross-partition matches. The validation data stays in a separate split and is opened once after freezing the selected configuration. The reproducible validation sample uses hash rank with seed `gatekeeper-phase2b-final-v1`. Historical fraud and synthetic policy expectations are reported separately.

## Admission and accounting

Groq GPT-OSS 20B uses low reasoning, concurrency 1, 8 local RPM, and 8,000 TPM. Groq response headers report a 100-request daily limit. The account had 54 requests remaining immediately after its first benchmark call. Admission stops dispatching Groq when the last confirmed daily balance reaches one. The 8 RPM cap is below Groq's published free-tier 10 RPM. Rate inputs use half the serialized byte component plus 512 framing, with a full 1,024-token output allowance. The cost ledger still reserves against the full serialized byte bound and output cap. Reported usage reconciles the reservation.

OpenAI GPT-6.2 Sol uses low reasoning, concurrency up to 3, 60 local RPM, and 100,000 local TPM. The synchronous evaluator submits at most one independent OpenAI request plus one potential hybrid escalation at a time. Headers returned 5,000 requests and 1,000,000 tokens. OpenAI's published rate headers and millisecond reset fields support the per-minute interpretation. No OpenAI daily or concurrency allowance was established directly from the headers. The test suite verifies independent provider admission when Groq's lane is full.

Groq's Batch API and related Files API returned HTTP 403 to read-only entitlement checks. No batch data was uploaded. The synchronous ledger preserves rows and accounted usage across an orderly resume. To continue after a daily pause, first verify remaining quota. No new model, provider or account was used.

## Evaluation and reproducibility

Both prompts preserve the same v1 policy and structured-output contract. The experimental promotion rule requires greater aggregate fresh-control label agreement without more technical failures across the controls and six paired development rows. Preserve the original on a tie. Score semantic evidence on the scripted evidence cues and inspect quotes on synthetic outputs. The six historical fraud labels are a separate measure and do not determine the prompt selection.

Report routes A–E on the common paired sample. Replay has no measured latency. D routes validated reviews, exhausted output-validation failures and exhausted transient failures separately. E additionally routes a validated allowed result with a blank or placeholder employer profile, or explicit payment, identity-document or forwarding language. These limited features are observable routing signals and never assign a business label. Live routing reuses an already selected development posting to verify the transition between providers, with the original policy and input. The elapsed time for the repeated calls stays separate from replay estimates.

The private JSONL artifact retains completed outcomes, sanitized response headers, prompt and policy versions, usage and phase receipts. The offline scorer produces reproducible aggregates. Existing pilot and diagnostic artifacts were preserved.

### Prompt comparison

| Eight fresh controls per provider | Label / exact section agreement | Supporting grounded violations out of 5 | Exact-quote failures | Input / billed output tokens | Usage-derived USD |
| --- | ---: | ---: | ---: | ---: | ---: |
| Groq v1 | 4 / 8 each | 2 | 3 | 7,121 / 1,285 | $0.001673 |
| Groq v2 | 7 / 8 each | 5 | 0 | 8,081 / 1,423 | $0.001886 |
| OpenAI v1 | 8 / 8 each | 5 | 0 | 6,337 / 844 | $0.021114 |
| OpenAI v2 | 8 / 8 each | 5 | 0 | 7,297 / 758 | $0.022174 |

The candidate improved aggregate agreement from 12/16 to 15/16. On the additional six development rows, Groq's quote failure cleared and the candidate produced one validated violation. OpenAI's label distribution stayed at one allowed and five review. Across both providers and the two cohorts, technical failures fell from four to zero. Groq still allowed the ambiguous identity-verification case, so the candidate did not solve premature permission. Groq's original prompt failed evidence validation in the injection fixture and the candidate returned the intended grounded violation. Both OpenAI versions returned the expected grounded result. This is one fresh adversarial case and does not establish general injection resistance. On the predeclared rule, `recruitment-labeling-2` is the comparison prompt. The production default is a separate decision.

### Live hybrid behavior

The two measured checks exercised different kinds of escalation. Posting 17804 was replayed as a live risk escalation on Groq’s allowed result and reached OpenAI review. Posting 4515 escalated on a validated Groq review and stayed in review. The checks took 61.209 s and 3.466 s end-to-end, with combined usage-derived cost $0.00724307. Account admission and live request timing apply only to those repeat checks. Validation fallback was tested with deterministic mocked transport and scored by offline replay on the paired benchmark.

### Full OpenAI selection cohort

OpenAI ran all 75 selection postings with the selected candidate. Its historical-fraud confusion counts, in allowed / violating / review / failed order, were 17 / 1 / 43 / 0 for the 61 historical legitimate rows and 1 / 4 / 9 / 0 for the 14 historical fraud rows. Precision was 80.0%, recall 28.6% and F1 42.1%. Definitive coverage was 30.7%. Review-or-violation triage covered 13/14 historical fraud positives and sent 43 legitimate rows to review. The review queue received 52/75 rows in total. All 75 responses validated.

The lane reported 91,487 input and 8,619 billed output tokens, with zero reported reasoning tokens. Usage priced to $0.269164, or $3.589 per 1,000 submitted. Provider p50/p95 were 2.452/2.958 s, and end-to-end p50/p95 were 2.453/2.959 s. Local admission and validation each rounded to 0 ms at p95. This measures the configured evaluator on a small cohort without production queueing or load. It does not demonstrate the production 60-second objective.

### Paired benchmark and quota stop

The synchronous Groq daily budget reached one remaining request and the runner paused before sending more. The account reported 23h45m36s to full replenishment. In-run daily headers steadily dropped from 54 to one over 29 minutes. They imply a replenishment rate near one request per 14.4 minutes. The remaining 44 Groq rows require substantial additional quota time. OpenAI completed all 75 rows. The measured comparison below is restricted to **31 paired rows**, with six historical fraud and 25 legitimate. The 44 unsent Groq rows are explicitly unstarted. No full-cohort cross-provider winner can be established from the paired prefix.

The first invocation was paused for a safe, append-only runner upgrade and resumed without repeating submitted observations. A local cancellation before dispatch was excluded as unstarted (the later call is scored). One Groq attempt had no reported usage and retained the conservative $0.00141839 allowance. The second receipt, which includes the resumed run and the hybrid checks, records the daily quota pause. The prior pilot and diagnostic files are independent from these receipts.

| Common 31-row cohort | Allowed / violation / review / failed | P / R / F1 | FP / FN | Definitive coverage | Fraud triage | Legitimate review | Escalations | USD/1k |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| A. Groq | 20 / 1 / 7 / 3 | 1.000 / .167 / .286 | 0 / 5 | 67.7% | 3/6 | 5/25 | 0 | $0.272 |
| B. OpenAI | 9 / 1 / 21 / 0 | 1.000 / .167 / .286 | 0 / 5 | 32.3% | 5/6 | 17/25 | 0 | $3.582 |
| C. Review replay | 21 / 1 / 6 / 3 | 1.000 / .167 / .286 | 0 / 5 | 71.0% | 2/6 | 5/25 | 7 | $1.045 |
| D. Review plus output/technical fallback replay | 21 / 2 / 7 / 1 | 1.000 / .333 / .500 | 0 / 4 | 74.2% | 3/6 | 6/25 | 9 | $1.282 |
| E. Risk-aware replay | 15 / 2 / 13 / 1 | 1.000 / .333 / .500 | 0 / 4 | 54.8% | 4/6 | 11/25 | 15 | $1.943 |

Fraud and legitimate confusion cells below use allowed / violation / review / failed order.

| Strategy | Historical fraud | Historical legitimate |
| --- | ---: | ---: |
| A | 2 / 1 / 2 / 1 | 18 / 0 / 5 / 2 |
| B | 1 / 1 / 4 / 0 | 8 / 0 / 17 / 0 |
| C | 3 / 1 / 1 / 1 | 18 / 0 / 5 / 2 |
| D | 3 / 2 / 1 / 0 | 18 / 0 / 6 / 1 |
| E | 2 / 2 / 2 / 0 | 13 / 0 / 11 / 1 |

Groq made 31 observed attempts and validated 28. Two failed exact evidence validation, with one further technical failure lacking measured usage. OpenAI validated all 31. Among responses that reached evidence validation, validity was 28/30 for Groq and 31/31 for OpenAI. All evaluable policy references passed deterministic validation. Replay C, D and E retain both providers' attempts when escalated, with evidence validity 35/37, 37/39 and 43/45. No route uses gold in its decision. D used seven review and two output-validation escalations. E added six risk escalations. The remaining technical failure was a Groq HTTP 400 rejection with no reported usage, and D and E kept that failure. Review-only routing decreased fraud triage on this cohort because a second model changed one historical fraud review to allowed. D recovered a violation after an invalid quote. E bought one additional fraud triage case at the cost of five additional legitimate reviews compared with D.

| Operational, common cohort | Groq | OpenAI |
| --- | ---: | ---: |
| Provider dispatches / validated results | 31 / 28 | 31 / 31 |
| Reported input / billed output / reasoning tokens | 39,709 / 4,698 / 1,910 (30 reports) | 37,935 / 3,517 / 0 (31 reports) |
| Provider p50 / p95 | 0.778 / 1.134 s | 2.448 / 2.996 s |
| Local admission p50 / p95 | 58.086 / 58.991 s | 0 / 0 ms |
| Validation p50 / p95 | 0 / 1 ms | 0 / 0 ms |
| Wall time p50 / p95 | 58.973 / 59.964 s | 2.448 / 2.997 s |

Replay latency is omitted. One Groq dispatch lacked usage, so replay dollars exclude that charged-or-unknown call and the ledger retains its allowance. Local rate pressure dominates Groq timing. No measured provider concurrency saturation or service-level target is implied.

### Production scenario projections

Use the **common 31-row sample** for comparisons. These are arithmetic projections of observed usage-priced costs, review rate and escalation rate. At these caps one primary attempt and one conditional escalation were permitted, with no retries. No additional retry allowance, infrastructure, currency conversion, billing adjustment or labor expense is included. One backfill adds six million inferences. Two add twelve million. The daily review counts are `NEEDS_REVIEW` only, without incidents, appealed violations or re-review deduplication.

| Inference plan | USD per 200k daily | USD per 6M month | USD per month + 1 backfill | USD per month + 2 backfills | USD per month at 10× | Reviews daily / monthly |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| A. Groq | 54 | 1,634 | 3,268 | 4,902 | 16,339 | 45,161 / 1,354,839 |
| B. OpenAI | 716 | 21,492 | 42,983 | 64,475 | 214,916 | 135,484 / 4,064,516 |
| C. Review replay | 209 | 6,272 | 12,545 | 18,817 | 62,725 | 38,710 / 1,161,290 |
| D. Review plus validation/technical replay | 256 | 7,689 | 15,379 | 23,068 | 76,893 | 45,161 / 1,354,839 |
| E. Risk-aware replay | 389 | 11,657 | 23,314 | 34,971 | 116,570 | 83,871 / 2,516,129 |

At 10× volume, review volume scales by ten under stationary assumptions. At three minutes per review and eight productive review hours per shift, D corresponds to about 282 analyst shifts/day and B to 847. Real staffing depends on prevalence, policy, actual review time, staffing utilization and the level of prioritization and deduplication. The sample intentionally enriches policy cues, so these are rough scenario comparisons, not staffing forecasts. The full OpenAI selection cohort was even more review-heavy at 52/75. The product needs explicit review capacity and priority controls before applying high-recall triage at this scale. The infrastructure design's $1,600/month is a separate provisional budget, not an observed cloud bill.

Personal development quotas cannot cover the production targets. On this sample, observed average total tokens per reported request were about 1,480 Groq and 1,337 OpenAI. At 200,000/day that is roughly 296M Groq tokens/day or 267M OpenAI tokens/day without routing, with additional escalation calls. Use provisioned capacity, queue deadlines, durable idempotency and a defined backfill tier before a production load test.

### Frozen validation and decision

The runner sealed OpenAI-only, prompt `recruitment-labeling-2`, policy v1 and strict evidence verification before opening the separate development-validation split. The hash-ranked sample happened to contain 20 historical legitimate postings and zero historical fraud positives. All 20 calls validated. Results were **14 allowed, two violating, four review, zero technical failure**. Historical precision was 0, recall and fraud triage recall undefined, and F1 0 under the confusion-count convention. No positive-class performance can be inferred. This sample was not enriched after opening and was used only once. Provider p50/p95 were 2.375/3.037 s, end-to-end 2.376/3.038 s, and local validation p50/p95 0/1 ms. Usage comprised 31,187 input and 2,095 output tokens, zero reported reasoning, and $0.083324 estimated inference cost.

Both historical false positives cited §2 and exactly quoted instructions to submit a CV by email from the benefits field. The address itself was replaced by an EMSCAD placeholder in both records. The quotes establish an application instruction. They do not establish a personal email address or a request for sensitive personal or financial data. Treat these as evidence of possible policy overreach or ambiguity. Keep the selection frozen and do not change the prompt, policy or route using this validation sample.

The provisional development reference is **OpenAI GPT-6.2 Sol, low effort, candidate prompt v2, strict evidence, no default escalation**. It had complete coverage of the selection cohort and grounded fresh-control results. This is not approval for production auto-enforcement. Its high review rate and the two validation §2 cases require policy adjudication and a clear manual review capacity. Groq remains the cost baseline. When capacity permits, complete the 44 missing paired calls on the already frozen selection prompt, then compare D as the bounded fallback candidate and E as a review-load-sensitive experiment. Independent validation of another configuration would need a fresh, precommitted cohort.

### Receipt and resumability

Additional usage-derived spend was **$0.435381**, plus **$0.00141839** held for one unknown-usage request, for **$0.43679939** accounted against **$5.00**. The ledger recorded 174 provider dispatches, with 173 HTTP 200 responses and one Groq HTTP 400, and no automatic retry. Those totals include both prompt comparisons, the selected-version cohort, the two live hybrid checks and the frozen validation. No official inference, deployment or Phase 3 work was done. The remaining Groq requests were blocked by account capacity, with the read-only Batch API request also rejected (HTTP 403). Do not mistake the comparison receipt's quota stop for 75 paired completion.

Offline: `node evaluation/dist/score-development-benchmark.js`. Once current Groq daily capacity can accommodate the pending rows, the append-only comparison runner uses `--resume-approved-benchmark`, which deduplicates collected observations and includes earlier settlement receipts. The validation stage is single-use. Preserve the prior selection, quota stop and independent validation records on resume.
