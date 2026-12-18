import type { WorkerExecution } from '@gatekeeper/contracts'
import { preflightBudget, providerCatalog } from './live-config.js'

export const workerMockBudget = {
  ...preflightBudget,
  maxAttempts: 1,
  maxPrimaryAttempts: 1,
  deadlineMs: 5000,
  requestTimeoutMs: 4000,
}

export function workerExecutionSnapshot(execution: WorkerExecution) {
  const mock = execution.mode === 'mock'
  const hybrid = execution.strategy === 'hybrid'
  return {
    execution,
    evidence: 'strict-exact' as const,
    budget: mock
      ? workerMockBudget
      : {
          ...preflightBudget,
          maxAttempts:
            preflightBudget.maxPrimaryAttempts +
            (hybrid ? preflightBudget.maxEscalationAttempts : 0),
        },
    providers: mock
      ? { mock: { model: 'deterministic-v1' } }
      : {
          ...(execution.strategy !== 'openai-only' && {
            groq: providerCatalog.groq,
          }),
          ...(execution.strategy !== 'groq-only' && {
            openai: providerCatalog.openai,
          }),
        },
  }
}
