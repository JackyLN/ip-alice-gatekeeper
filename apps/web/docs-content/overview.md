# Gatekeeper documentation

Gatekeeper is an analyst workspace that classifies job postings against a published recruitment-fraud policy. It shows which rules a decision cites and highlights the exact supporting text so an analyst can inspect the result.

This project was built for the Alice full-stack AI engineering assignment. It covers the classifier, a working analyst application, a measured evaluation, and a production design for a larger marketplace.

| Start here | What you can review |
| --- | --- |
| [Try the demo](/docs/try-it) | Follow a synthetic job from submission through the queue to a decision and its evidence. |
| [Architecture](/docs/architecture) | See how Next.js, NestJS, BullMQ, PostgreSQL, and the labeling harness work together. |
| [Evaluation results](/docs/results) | Read the 400-posting benchmark, development comparison, and their limits. |
| [Run locally](/docs/local-setup) | Start the stack in mock mode and verify it without a provider account. |
| [API reference](/docs/api) | Review access roles, request paths, and the classification workflow. |

## What the application demonstrates

- **Runtime policy changes.** A publisher can publish a new rule and backfill existing postings. Each decision retains its original posting revision, policy snapshot, and execution configuration.
- **Evidence verification.** The harness checks output structure, policy references, and exact quote locations. The UI links each quote to its source. Analysts still verify that the quote supports the cited rule.
- **Bounded processing.** Single and batch requests use a durable queue. Equivalent requests can reuse stored work. Live inference is subject to role checks, rate controls, and provider budget reservations.
- **Separate evaluation.** The official benchmark used a frozen OpenAI configuration. The hosted reviewer demo uses Groq when live inference is enabled. Public documentation reports aggregate benchmark results.

You can read every guide without signing in. A Gatekeeper demo account is required to view the analyst workspace or submit a classification.
