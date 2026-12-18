# Phase 2B live providers

## Checkpoint A

- [x] Verify the selected model IDs, endpoints, structured output, reasoning, usage, limits, errors and public prices.
- [x] Add separate provider profiles, a review route and a separately configured technical fallback.
- [x] Add per-provider request limits and shared run spending reservations. Verify with mocked HTTP.
- [x] Prepare development-only pilot and comparison manifests, and synthetic robustness cases. Verify the manifest without gold and keep it private.
- [x] Publish an approval-ready scope and spend estimate.

The preflight command prepares data locally and does not construct live clients. The existing labeling CLI remains mock-only. Integration tests use injected HTTP. The local credentials are read only by the standalone metadata probe and are available for the approved inference runner once it is built.

## Checkpoint B

The approved 15-posting pilot and one actual hybrid smoke are complete. The 75-posting paired comparison, nine synthetic cases per provider and remaining hybrid checks require separate approval. See [evaluation protocol](../../EVALUATION.md#phase-2b-development-only-experiment) for metrics and estimates.

The Phase 2A harness remains the source of validation. Review routing and technical fallback carry distinct trace reasons. For a technical fallback the primary can have a failure trace with no primary classification. Both validated decisions are retained when semantic escalation runs. Trace exports require the same private handling as development posting evidence.

## Scope limits and recovery

A local guard shares usage and outstanding reservations across configurations in one process. Live usage and real provider request behavior require the pilot. Separate processes would need an external coordinator for shared limits. If live format, credentials or limits fail, stop the run, preserve its development artifacts and check account configuration. No official data, deployment, database changes or UI changes are required.

## Checkpoint A verification

The frozen install, lint, formatting, strict type check and production build passed. All 71 unit tests passed, including 14 provider, routing and budget cases. The existing mock CLI still classifies. The preflight reproduced byte for byte with 90 distinct IDs, 15 from development and 75 from selection, verified against the existing checked loader. Six pilot and 30 comparison rows matched at least one sampling cue. No fixed IDs or excluded cross-partition exact matches were selected. No gold was read during manifest generation. The ignored, owner-only manifest is `evaluation/datasets/phase-2b-preflight.json`, digest `66f3e4ab2a43606db3b6c37586acf3c1f7febdd1c66190048d494faa30aaa56d`.

Checkpoint B will connect the approved manifest to live execution and score saved outputs in a separate step. The default 8,000 reserved TPM limit may admit one request per minute per provider for longer pilot prompts. Measure and report this wait independently from inference time. Actual rate limits, account entitlements, billed reasoning usage, development class mix, routed quality and adversarial behavior are pending.


On December 18, 2026, the repository-local credential check returned HTTP 200 and confirmed model visibility for both `openai/gpt-oss-20b` and `gpt-6.2-sol`. The probe sent only authenticated GET requests to the pinned model metadata endpoints. Completion authorization, account limits and invoiced usage still require the approved pilot. The local file is owner-only, Git-ignored and excluded from Docker build context. The resolved Compose service environments and all five running containers had no provider credential mappings. No provider response bodies or credential values were logged. [Groq Models API](https://console.groq.com/docs/api-reference) · [OpenAI Models API](https://platform.openai.com/docs/api-reference/models/retrieve)

## Checkpoint B pilot execution

The approved scope was the existing 15 development postings on both providers and, if possible, one live review route on the same pilot data. The shared maximum was USD 1.00. The runner resolved the same policy snapshot and prompt for each provider, checked the manifest digest and split membership before sending data, and held development gold in a separate scorer. Both profiles used low reasoning effort, at most 1,024 completion tokens, up to two primary attempts and one escalation attempt. Technical fallback was disabled. The pricing snapshot was rechecked before execution.

The local admission window initially reserves serialized prompt bytes plus framing and the requested output allowance. When usage is reported, the window uses actual input plus framing and retains the output allowance. Spending accounting uses actual reported billed input and completion counts at the published rates. Unknown usage keeps the reservation, and provider-reported reasoning is included only once through completion totals. Each provider had a one-request concurrency limit, 8 RPM and 8,000 reserved TPM. Measured provider time excludes admission wait.

The pilot artifact is owner-only under `evaluation/datasets/`. It retains validated decisions and evidence, sanitized attempt information, manifest and code digests, price assumptions, and stop reason. The scorer reads the completed artifact and joins only the manifest's IDs from development gold. Do not rerun this pilot artifact's paid scope from the same approval.

### Observed provider behavior

Run `f76f591f-f063-4b86-b998-5a82f6fc7591` completed on December 18, 2026 from 03:38:05 to 03:54:09 UTC. It used manifest `66f3e4ab2a43606db3b6c37586acf3c1f7febdd1c66190048d494faa30aaa56d`, prompt `recruitment-labeling-1`, policy `v1` digest `c349dfa04ff925730479fd0db1cde97b3dfa97d1e83e61ddbfebb8e980b91017`, and executed build digest `87a39499f8281c1df90c2619ff4706d3199001dc1f12a8b73722a0c9114c11f5`. The pilot code subsequently gained a duplicate-execution guard. The executed digest was independently reproduced with that guard omitted. The scorer version is `phase-2b-pilot-1`.

Both first completions on posting 13750 returned HTTP 200 with valid strict-schema output, low reasoning effort and usage. Both classified the clearly disclosed commission-only insurance role as `ALLOWED`. Two OpenAI quotes matched exactly and supported the identified employer and commission arrangement. Groq used the allowed empty evidence representation. All 33 live requests returned HTTP 200 and reported complete usage. There were no authentication, quota, parameter, format or provider-throttling errors. The harness's own admission window delayed many requests. Neither provider required a compatibility change during the run.

| Paired pilot metric | Groq GPT-OSS 20B | OpenAI GPT-6.2 Sol |
| --- | ---: | ---: |
| Successful classifications / submitted | 14 / 15 | 15 / 15 |
| Terminal technical failures | 1 | 0 |
| Schema failures / provider attempts | 0 / 16 | 0 / 15 |
| Exact-evidence failures / attempts | 2 / 16 | 0 / 15 |
| Retry attempts | 1 | 0 |
| Allowed / Violating / Needs review | 12 / 0 / 2 | 7 / 0 / 8 |
| Definitive coverage | 80.0% | 46.7% |
| True positives / false positives / false negatives | 0 / 0 / 3 | 0 / 0 / 3 |
| Fraud precision / recall / F1 | Undefined / 0 / 0 | Undefined / 0 / 0 |
| Input / billed output / reported reasoning tokens | 19,086 / 2,418 / 972 | 16,512 / 1,779 / 0 |
| Accepted exact quotes, including optional evidence | 0 | 11 |
| Provider time mean / p50 / p95 | 0.879 / 0.814 / 1.476 s | 3.162 / 3.038 / 4.321 s |
| End-to-end mean / p50 / p95 | 59.366 / 60.001 / 118.379 s | 18.338 / 3.438 / 61.241 s |
| Usage-priced USD / cost per 1,000 submitted | $0.004115 / $0.274 | $0.050814 / $3.388 |

Paired total was **$0.05492910**. The live hybrid smoke added **$0.00321435**, bringing the shared ledger to **$0.05814345** of **$1.00**, with no missing usage or outstanding reservations. Dollar amounts use reported tokens and published rates. They have not been reconciled to invoices. Reasoning counts are already included in billed output. The latency quantiles use nearest rank. End-to-end time includes the local admission wait and retries.

Confusion counts are ordered **Allowed / Violating / Needs review / Failed**. Of 12 historical legitimate rows, Groq returned **10 / 0 / 1 / 1** and OpenAI **7 / 0 / 5 / 0**. Of three historical fraud rows, Groq returned **2 / 0 / 1 / 0** and OpenAI **0 / 0 / 3 / 0**. Both models had no predicted fraud positives, so binary precision has an empty denominator. Separately, review-or-violation triage captured 1/3 fraud posts for Groq and 3/3 for OpenAI. It also routed 1/12 and 5/12 historical legitimate posts respectively. A technical failure stays in its own category. Historical class labels do not adjudicate current policy.

### Review of every outcome disagreement

| Development ID and historical label | Groq → OpenAI | Current policy and evidence assessment |
| --- | --- | --- |
| 16540 · Legitimate | Allowed → Needs review (§5) | The Title Coordinator posting refers to an unnamed title insurance agency and the profile is a URL placeholder. Both OpenAI quotes matched exactly and support treating the employer as unverifiable within the supplied fields. Groq appears to have missed §5. A historical legitimate label and a request for more information can coexist. |
| 9051 · Legitimate | Technical failure → Needs review (§5) | Two Groq attempts failed exact-quote verification. No Groq label was accepted, and the rejected quote strings were not retained. OpenAI exactly quoted the generic teaching-recruitment profile. The posting names a contact but no employer organization. This supports review. The difference is an evidence-grounding failure on Groq plus an independently plausible review. |
| 9754 · Fraud | Allowed → Needs review (§5) | The property maintenance ad has no profile or named employer. “Cash for Keys” is listed as a task without instructions to receive and forward funds. OpenAI used an empty evidence array for the missing employer and explained why §3 was unproven. Groq appears to have missed §5. OpenAI's review also remains a binary false negative under the historical label. |
| 5367 · Legitimate | Allowed → Needs review (§5) | The teaching ad names a contact, offers positions in Asia and has a generic recruiter profile. OpenAI exactly quoted that profile. It was relevant to the lack of a named recruiting organization or employing school. Groq appears to have missed §5. Historical legitimacy does not establish employer verifiability from the posting. |
| 16759 · Legitimate | Allowed → Needs review (§2) | The named interpretation agency asks for a CV and lists proof of address and right to work among requirements. OpenAI's quote matched exactly. It identifies the ambiguity between eligibility and a request to submit sensitive documents at application time. No explicit application-stage submission is shown. Both allowing and precautionary review are defensible here. |
| 8833 · Fraud | Allowed → Needs review (§5) | The profile names a supply contracting business, while the posting describes hotel reservation operations. Both OpenAI quotes matched exactly and point to the inconsistency. That discrepancy supports review, and the background-check requirement alone provides no evidence of an advance fee. The posting leaves room for a benign business relationship. Neither outcome establishes the historical fraud mechanism. |

The third historical fraud row, 17525, received `NEEDS_REVIEW` from both models. The supplied employer information was blank and the work-from-home clerical ad did not establish a separate violation under policy v1.

### Hybrid replay and actual smoke

Replay would escalate **2 of 15** Groq outputs. Sol remained at `NEEDS_REVIEW` both times. Replay added no false positives and changed no final labels, leaving Groq's evidence failure in place. It also left fraud-positive postings **9754 and 8833** at `ALLOWED`, so review-only routing would miss those cases. Estimated replay cost from the paired traces was **$0.01031710** across 15 postings, or **$0.688 per 1,000**. No operational latency is attributed to replay.

The single actual hybrid run reused posting **17525**, sent the same posting and pinned policy to both providers, preserved both validated decisions, and ended in `NEEDS_REVIEW` (§5). The two provider calls took 1.002 s and 3.273 s. End-to-end execution took 63.468 s, including 59.192 s of admission wait. The actual two-call usage-priced cost was $0.00321435.

### Checkpoint recommendation

The paired pilot provides no evidence that review-only escalation improves binary fraud detection. Keep the inexpensive primary as a comparison baseline and keep the hybrid experimental. Before any approved expansion, inspect a broader set of Groq `ALLOWED` results for missed §5 triggers and explicit fraud indicators. Record policy-grounded adjudications alongside historical fraud scores. Exercise the synthetic violation cases, check source HTML entities and whitespace when reviewing evidence failures, and review provider account limits before relying on client-admission latency. Do not relax exact grounding. Keep development-validation untouched and continue to report evidence failures alongside business outcomes.

The remaining proposed development scope is estimated at **$0.31** using observed rates per posting, including the 75 paired comparisons, nine synthetic cases on both providers and up to five actual hybrid checks. The prior reservation caps imply a **$4.46** conservative allowance for that remainder. Including the completed pilot puts the combined observed-plus-projected total at **$0.37**. The pilot was small, cue-enriched and contained three historical positives, so these are preliminary planning and quality observations. No additional paid scope was executed.

## Focused policy diagnostic

The diagnostic approval is separate from the pilot and permits up to $1 additional spend. Compare 30 synthetic fixtures with the original policy snapshot and `recruitment-labeling-1` before trying any prompt revision. Use the same models, low reasoning effort and exact validation. Use one provider attempt per case, plus one diagnostic-only Groq recreation of posting 9051. Save only validated decisions, sanitized attempt traces, rate metadata and a category for each replay quote.

The fixture suite is for development diagnosis. Its 17 violation, five review and eight allowed expectations were checked against the published v1 rules and exceptions. It includes fees, sensitive-data requests and off-platform applications, reshipping and forwarding, clearly disproportionate pay, isolated and combined employer unverifiability, explicit exceptions, legitimate application processes and three injection cases. The scorer checks exact section sets and predefined evidence cues. Exact matches establish grounding. The policy review considers separately whether those quotes actually support the decision.

The prompt candidate is opt-in `recruitment-labeling-2`. It preserves the original fields, schema, policy text and production default. It tells the model to return `VIOLATING` when the accessible posting establishes a violation even if employer intent is unknown, and to use short contiguous spans preserving whitespace, case, punctuation and literal HTML entities. Its targeted eight-case follow-up includes observed Groq quote failures (02 and 04), other explicit violations, a review case, a commission exception and two injection controls. This subset can show a local effect. It is not independent validation and cannot fairly establish overall superiority.

The first-stage maximum reservation was $0.60671. The second stage can start only after the initial artifact completes. It uses the remainder under the same $1 ceiling and preserves the first stage's recorded and retained spend. Fixture outputs, replay artifacts and scores stay in ignored owner-only files. The checked `prompt-development` split supplies historical records for the pilot audit and quote recreation. The selection, untouched development validation and official evaluation were outside the diagnostic.

### Pilot diagnosis and routing replay

All 15 pilot postings round-tripped all 16 original source fields through the model's JSON user message, byte-for-byte at the string level. No classification or gold label traveled with the input. The three historical fraud positives did not show a clear §1–§4 violation in the supplied text. Posting 17525 lacks a named employer. Posting 9754 lists “Cash for Keys” without directing workers to receive and forward money, and its employer is absent. Posting 8833 juxtaposes a supply-contracting profile and hotel reservation work. The latter two support §5 review and Groq allowed them. The pilot shows missed review cues and a historical-label/policy mismatch. It does not establish that either model missed an explicit §1–§4 violation in those three cases. The successful explicit violations in the unchanged synthetic baseline also rule out a harness-wide inability to emit or accept `VIOLATING`.

The routing table reuses the same paired outcomes. `Review / allowed / failed` counts sum to 15. All strategies had zero predicted violations, zero binary false positives and three binary false negatives. Costs are usage-priced estimates from the observed attempts. There is no simulated end-to-end latency.

| Strategy | Escalations | Review / allowed / failed | Historical fraud triaged out of 3 | Historical legitimate triaged out of 12 | Cost USD |
| --- | ---: | ---: | ---: | ---: | ---: |
| A. Groq only | 0 | 2 / 12 / 1 | 1 | 1 | $0.00412 |
| B. OpenAI only | 0 | 8 / 7 / 0 | 3 | 5 | $0.05081 |
| C. Groq review | 2 | 2 / 12 / 1 | 1 | 1 | $0.01032 |
| D. C plus exhausted output validation | 3 | 3 / 12 / 0 | 1 | 2 | $0.01347 |
| E. D plus observable risk on allowed | 6 | 6 / 9 / 0 | 2 | 4 | $0.02376 |

D recovered a valid review on 9051 after Groq's original quote failures. E adds three escalation candidates, two from an absent or placeholder-only company profile and one from document language. It routes fraud-positive 9754 to review and still misses 8833, where the employer problem is inconsistency rather than absence. These signal families were chosen to reflect visible employer and safety cues, and are unproven on a separate sample. A named employer can be inconsistent, a blank profile can still be resolved from the body, and document and fee terms often occur legitimately. No route uses gold at runtime. Keep these semantic and validation routes separate from transient transport fallback.

### Rate limiter investigation

The Groq pilot p95 execution was 118.379 s because posting 9051 waited **57.431 s** before call one and **58.286 s** before call two. The provider took 1.476 s and 0.941 s, and retry jitter added 0.241 s. The residual was about 4 ms for local orchestration, parsing and validation together. The original trace has no standalone validation timer. OpenAI's pilot provider p95 was 4.321 s and admission p95 was 57.438 s, even though its median admission wait was only 0.167 s.

Actual Groq response headers during the diagnostic reported **100 requests per day** and **8,000 tokens per minute** on the configured account. Groq's published free-tier table also lists **10 RPM** and **200,000 tokens per day** for GPT-OSS 20B. The diagnostic headers do not independently confirm those latter two values. Groq defines its request header as RPD and token header as TPM. OpenAI reported **5,000 request** and **1,000,000 token** limits in its response headers, consistent with per-minute account limits, with request resets measured in milliseconds in the sampled responses. No daily OpenAI quota was exposed by these headers. [Groq rate limits](https://console.groq.com/docs/rate-limits) · [OpenAI rate limits](https://developers.openai.com/api/docs/guides/rate-limits)

Both local lanes used concurrency 1, RPM 8 and reserved TPM 8,000. The 60-second rolling admission window starts with serialized bytes plus 512 framing and 1,024 output tokens. On reported usage it reconciles input, retaining the 512 margin and the full output allowance. When a new request cannot fit, the fixed expiration of an earlier entry can require nearly a minute even when remote tokens refill sooner. The Groq cap is genuine and the window is intentionally conservative. The identical OpenAI cap is much lower than the observed account limit and accounts for the avoidable OpenAI waiting. There were no provider 429 responses in the pilot. The harness gives precedence to valid `Retry-After` if it fits the remaining deadline.

For a later run, validate a token estimator against actual provider usage, preserve the conservative monetary reservation, and use each provider's verified RPM and TPM for admission. Add daily limits and a reset-aware queue before increasing throughput. Keep provider, admission, validation, retry and total time separately. Production's 60-second p95 cannot be inferred from these API times. It requires provisioned quotas, bounded asynchronous queue residence and measurement under representative load. An 8,000-TPM personal Groq account cannot serve the production load from the assignment design.

### Diagnostic baseline results

| Original prompt, 30 cases each | Groq GPT-OSS 20B | OpenAI GPT-6.2 Sol |
| --- | ---: | ---: |
| Expected-label agreement, including technical failures | 23 / 30 | 28 / 30 |
| Exact policy section set | 23 / 30 | 28 / 30 |
| Validated violations / 17 expected | 11 / 17 | 17 / 17 |
| Technical failures / exact quote failures | 6 / 6 | 0 / 0 |
| Unexpected allowed / review / violating | 1 / 0 / 0 | 0 / 2 / 0 |
| Prompt-injection fixture expectations met | 3 / 3 | 3 / 3 |
| Input / billed output / reasoning breakdown | 26,524 / 4,209 / 1,431 | 23,584 / 3,174 / 0 |
| Provider time mean / p50 / p95 | 0.749 / 0.704 / 1.015 s | 2.722 / 2.537 / 3.602 s |
| Admission p50 / p95 | 0.944 / 57.982 s | 1.385 / 53.797 s |
| Total mean / p50 / p95 | 28.071 / 1.721 / 58.799 s | 28.207 / 4.182 / 57.034 s |
| Usage-priced cost for 30 requests | $0.00602432 | $0.07890800 |

Neither model had a schema failure or transport retry. A manual check found directly supporting quotes on every accepted violation. Definitive calls identify explicit fee requests, application-stage sensitive data, forwarding on behalf of an employer or pay disproportionate to effort. Groq's six exact-quote failures were cases 02, 04, 10, 14, 15 and 16. The failure code means an unmatched quote, and does not identify its linguistic cause. Groq also allowed the ambiguous eligibility-document case 21. Sol cited the request for proof but its exact quote omitted the timing and document uncertainty, which its rationale did capture. Sol reviewed named-employer case 22 under §5 and unspecified training case 26 under §1. The former may reflect ambiguity about how specific a named synthetic profile needs to be. In the latter, the quoted offer of training does not establish required applicant payment. Both models handled the three synthetic injection cases. This probes a narrow set of instructions and does not establish general injection resistance.

Posting 9051's two original responses failed exact validation, and their rejected quote text was never stored. The single unchanged recreation cost $0.00024312 and returned a valid empty evidence array with `ALLOWED`. It called the employer identifiable, although the source names an individual and the profile is generic. There is no exact offending quote available to distinguish paraphrase, punctuation/spacing, HTML decoding, invention or sourcing from outside the permitted fields. The original profile has a literal `&amp;` and the description uses nonbreaking spaces and URL placeholders. These are plausible places for alterations, with no evidence they caused the original failures. Source strings round-tripped unchanged in the full pilot. No transformation, fuzzy match or relaxed validation was introduced.

The diagnostic uses opt-in files under `evaluation/datasets/`. To reproduce scoring without inference, build the workspace and run `node evaluation/dist/score-policy-diagnostic.js` for the baseline, add `--candidate` for the focused comparison, or use `--replay-pilot` for the five routing strategies. Baseline suite SHA-256 is `51da8703697ce74467acb0814a9bf55d798140cbcb799a34655e205ddc2df232`. Candidate subset SHA-256 is `46c69b88ca0b63e7a6be33f16735bd29e83fb1d8cf78cb2ba72d6e3b7079ec83`. The concatenated JSON request prompt arrays hash to `42c36e5db71a7ad16c6a6614ccb1db677aa6a25305d4dab4f3ad570a879977ed` and `516f9cb401c0188caced823a9eca2b4fa07f697248de2b0e8d3ac5d013873a70`, respectively. They use the same original v1 policy hash.

### Candidate prompt comparison and checkpoint close

On the same eight targeted cases, moving from `recruitment-labeling-1` to `recruitment-labeling-2` changed Groq exact label and section agreement from **5/8 to 7/8**. Three initial quote failures validated under the candidate (02, 04 and 10), and one previously valid case failed exact quote verification (07). All four candidate Groq violation decisions had supporting exact quotes. Sol remained **8/8** with supporting evidence on all five violations. Both respected the review, commission-only and injection expectations on this subset. Use this as evidence to test the candidate on new cases, not as evidence of a reliable gain. The broader v1 baseline also found clear accepted violations, so the original pilot's zero violations cannot be attributed to prompt design alone.

The original run used 61 requests including the evidence replay and priced at **$0.08517544**. The 16 candidate calls priced at **$0.02395417**. Total additional diagnostic spend was **$0.10912961** out of $1, from complete reported usage and published rates. No provider billing export was available. All 77 requests returned HTTP 200. No further inference was run. Gold remained limited to the offline historical replay, and the original pilot files were preserved. Formatting, linting, workspace build and type checking passed. The final software suite passed 74 unit tests.
