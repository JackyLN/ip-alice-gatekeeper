# Evaluation results

The official 400-posting benchmark used OpenAI `gpt-6.2-sol`, low reasoning effort, prompt v2, and the original recruitment-fraud policy v1. It measured first-attempt performance with strict structured output, exact evidence checks, and no retries or provider escalation.

## Official benchmark

| Metric | Result |
| --- | ---: |
| Historical fraud precision | 58.5% |
| Historical fraud recall | 24.0% |
| Historical fraud F1 | 34.0% |
| Fraud triage recall | 66.0% |
| Manual review | 123/400 (30.8%) |
| Technical failures | 3/400 |
| Usage-derived inference cost | $1.559240 |
| Cost per 1,000 submitted postings | $3.90 |
| Provider latency, p50 / p95 | 2.348 s / 3.134 s |

| Historical label | Allowed | Violating | Needs review | Failed |
| --- | ---: | ---: | ---: | ---: |
| Fraud (100) | 33 | 24 | 42 | 1 |
| Legitimate (300) | 200 | 17 | 81 | 2 |

**Fraud recall** counts definitive `VIOLATING` predictions. **Triage recall** also counts fraud postings routed to manual review. All 397 provider responses passed schema and exact-evidence validation. Three inputs exceeded the frozen input cap and remained in the denominator.

Historical dataset labels measure a different question from today's text-based policy. A historical fraud posting may contain too little visible evidence for a violation. Exact evidence validation confirms that a quote exists in the posting. Its relevance still requires judgment. The benchmark is a fixed offline evaluation with its own scheduler, so its latency and review rate should be interpreted in that context.

## Development comparison

OpenAI and Groq ran independently on the same 75 development postings. The other strategies were evaluated by replaying those paired outputs.

| Strategy | Evidence | F1 | Reviews | Failures | Cost per 1,000 |
| --- | --- | ---: | ---: | ---: | ---: |
| Groq only | Measured | 35.3% | 23 | 4 | $0.277 |
| OpenAI only | Measured | 42.1% | 52 | 0 | $3.589 |
| Review escalation | Offline replay | 33.3% | 20 | 4 | $1.360 |
| Review plus fallback | Offline replay | 50.0% | 21 | 1 | $1.511 |
| Risk-aware routing | Offline replay | 50.0% | 34 | 1 | $2.088 |

OpenAI was selected for the official run based on first-attempt reliability and fraud triage on development data. Groq lowers the cost of the hosted reviewer demo. Review plus fallback remains a production candidate pending independent live testing. Private posting text, row-level labels, and journals are outside this documentation.
