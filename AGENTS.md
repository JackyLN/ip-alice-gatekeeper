# Gatekeeper

Gatekeeper is an analyst workspace for policy-driven job marketplace moderation. Check [PLANS.md](PLANS.md) for the current checkpoint.

- Keep Next.js UI in `apps/web`, NestJS HTTP and application services in `apps/api`, and BullMQ execution in `apps/worker`. Put the framework-independent labeling harness in `packages/ai-harness`, Prisma and migrations in `packages/database`, boundary schemas in `packages/contracts`, and only genuinely shared utilities in `packages/shared`. Use one-way dependencies and `@gatekeeper/*` names.
- Use strict TypeScript, explicit boundary types and shared Zod schemas. Use descriptive camelCase names for values, PascalCase for types and components, and kebab-case for module filenames. Keep published policy content in data. Preserve source identifiers and verified evidence offsets.
- Consult [SPEC.md](SPEC.md) for behavior and acceptance criteria, [EVALUATION.md](EVALUATION.md) for data or model work, [DESIGN_SYSTEM.md](DESIGN_SYSTEM.md) for UI work, and [DECISIONS.md](DECISIONS.md) for architecture and version rationale.
- Use one-way trust boundaries. Treat job text as untrusted, render it safely, keep inference bounded, and redact prompts, keys and posting data from routine logs. Protect inference and policy mutations. Keep credentials in local environment or approved secret storage.
- Keep official evaluation rows and gold labels out of the app, development corpora, prompts, fixtures, tuning and model selection. Use the restricted runner and approval procedure in [EVALUATION.md](EVALUATION.md).
- Run `pnpm install --frozen-lockfile`, `pnpm build`, `pnpm lint`, `pnpm format:check`, `pnpm typecheck` and `pnpm test`. See [README.md](README.md) for Compose, data preparation, `pnpm test:integration` and `pnpm test:e2e`. Use deterministic provider doubles for software tests and report real-model results separately.
- A change is done when the normal entry point meets the relevant acceptance criteria, applicable checks have run, and limitations are recorded. Update affected docs and decisions alongside behavior. For substantial changes, maintain a live execution plan using [PLANS.md](PLANS.md).
- Keep the original assignment PDF private. Obtain explicit approval before an official benchmark, Git push, external deployment, changes to existing Coolify services, or production secret configuration.
