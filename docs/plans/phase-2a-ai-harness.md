# Phase 2A labeling harness

## Purpose and scope

Expose one policy-grounded labeling entry point from `@gatekeeper/ai-harness`. Verify it with deterministic providers and an OpenAI-compatible adapter using mocked HTTP. Connect the guarded EMSCAD development loader to a mock-only CLI. The existing worker, web app, and official evaluation stay outside this checkpoint.

## Work and acceptance

- [x] Define a strict seven-field classification contract, immutable policy snapshot and versioned validation metadata.
- [x] Build isolated, versioned prompts and verify exact quote matches against explicitly allowed fields.
- [x] Add provider and rate-limit boundaries, a configurable HTTP adapter, cancellation, bounded retries, optional escalation and sanitized traces.
- [x] Run schema, policy, evidence, trust-boundary and transport tests. Verify the development CLI and isolation.
- [x] Record the observed results, setup commands, limitations and proposed Phase 2B experiment.

## Decisions and risks

Use an injected policy resolver to keep the core independent of Prisma and framework code. The CLI combines the approved policy file and validation metadata bound to the Phase 1 policy hash. A separate snapshot digest covers both. Use a single development CLI backed by the verified experiment exports. Reject unapproved policies and providers on that path. A real provider remains configurable as a library and uses injected fetch in this checkpoint.

Allow exact highlights at multiple matching source locations. Keep model rationale in the decision and provider diagnostics in a separate trace without raw response content. Track technical failures separately from business abstention. Keep retry tests deterministic and distinguish software correctness from model behavior.

## Outcome

Frozen install, lint, formatting, strict type checking and the workspace production build passed. Vitest passed 57 tests, including 47 harness and mocked transport cases. The CLI completed an explicit development-ID run, a validation run and a two-row selection export. Negative CLI checks rejected a fixed ID, an exact cross-partition duplicate excluded from experiment subsets, an official purpose, a live provider and an unapproved policy. A standalone Node process returned a deadline failure even when the resolver never settled.

The observed validation mock returned the following decision.

```json
{
  "job_id": "16635",
  "label": "NEEDS_REVIEW",
  "policy_sections": [],
  "evidence": [],
  "rationale": "The deterministic mock does not assess the posting. An analyst would need to review it.",
  "confidence": 0,
  "policy_version": "v1"
}
```

The trace identified policy snapshot digest `c349dfa04ff925730479fd0db1cde97b3dfa97d1e83e61ddbfebb8e980b91017` and prompt `recruitment-labeling-1`. Attempt 1 used `mock/deterministic-review-v1`, ended with `stop`, validated, and reported usage and cost unavailable. The observed end-to-end time was 2 ms. The mock run provides software verification only.

Live model behavior, tokenizer calibration, provider accounting and semantic evidence quality remain unverified. Worker persistence, database-backed snapshot resolution and distributed rate limiting are deferred. Phase 2B requires approval and configured credentials. [Experiment design and budget](../../EVALUATION.md)
