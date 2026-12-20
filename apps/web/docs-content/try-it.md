# Try the demo

A reviewer with an analyst account can submit a fictional posting and inspect the decision, cited policy, provider usage, and exact evidence. The workspace header shows whether the deployment is using **Live inference** or **Mock inference**.

## Submit a synthetic posting

1. Open the [analyst workspace](/workspace) and sign in with the demo account shared with you.
2. Select **Job Postings → Add posting**.
3. Enter a unique **Source ID**, such as `reviewer-test-01`, and the title `Synthetic warehouse assistant`.
4. Enter this description, then select **Save posting**.

   > Applicants must pay a $75 registration fee before we will schedule an interview.

5. Select **Classify posting → Submit classification**. Watch **Submission progress** until the job finishes.
6. Under **Classification jobs**, open the job and review **Execution attempts**. A live Groq run shows `openai/gpt-oss-20b` plus recorded usage, latency, and estimated cost when available.
7. Select **View posting** to inspect the decision and its policy citations. If the response includes a verified quote, follow its link to the highlighted span.

The example was verified on the hosted Groq deployment and returned **Violating** with exact fee evidence. A repeat test can behave differently. Use a fresh source ID for a new example because identical work can reuse an existing decision.

## Review without a demo account

Read the [evaluation results](/docs/results) or follow the [local setup](/docs/local-setup) to run the mock stack. Use synthetic text when testing the shared demo. Reviewers authenticate with their Gatekeeper account.
