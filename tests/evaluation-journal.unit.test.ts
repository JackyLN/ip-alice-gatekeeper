import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it, vi } from 'vitest'
import {
  diagnosticPromptVersion,
  readLiveConfiguration,
} from '../packages/ai-harness/src/index.js'
import { runCheckpointed } from '../evaluation/src/checkpointed-inference.js'
import { loadDevelopmentPolicy } from '../evaluation/src/development-policy.js'
import {
  verifyJournal,
  withJournal,
} from '../evaluation/src/evaluation-journal.js'

it('recovers reserved interrupted dispatches and rejects drift or out-of-scope IDs', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'gatekeeper-evaluation-'))
  const path = join(directory, 'journal.jsonl')
  const freeze = { policy: 'synthetic-v1', prompt: 'locked' }
  const allowed = new Set(['synthetic-1', 'synthetic-2'])
  try {
    await expect(
      withJournal(path, freeze, allowed, async (_, append) => {
        await append({
          kind: 'dispatch',
          jobId: 'synthetic-1',
          reservedNano: 300,
        })
        throw new Error('Interrupted')
      }),
    ).rejects.toThrow('Interrupted')
    await withJournal(path, freeze, allowed, async (state, append) => {
      expect(state.pending.get('synthetic-1')).toBe(300)
      expect(state.reservedNano).toBe(300)
      await append({
        kind: 'dispatch',
        jobId: 'synthetic-2',
        reservedNano: 400,
      })
      await append({
        kind: 'outcome',
        jobId: 'synthetic-2',
        outcome: {
          state: 'failed',
          code: 'PROVIDER_REJECTION',
          trace: {
            executionId: 'synthetic-execution',
            jobId: 'synthetic-2',
            promptVersion: 'locked',
            policySnapshot: {
              id: 'synthetic-policy',
              version: 'v1',
              contentHash: null,
            },
            latencyMs: 1,
            attempts: [],
          },
        },
      })
    })
    const saved = await readFile(path, 'utf8')
    const state = verifyJournal(saved, freeze, allowed)
    expect(state.completed.size).toBe(1)
    expect(state.reservedNano).toBe(700)
    expect(() =>
      verifyJournal(saved, { ...freeze, prompt: 'drift' }, allowed),
    ).toThrow(/drift/)
    expect(() =>
      verifyJournal(saved, freeze, new Set(['synthetic-2'])),
    ).toThrow(/out-of-scope/)
    expect(() => verifyJournal(saved.trimEnd(), freeze, allowed)).toThrow(
      /Incomplete/,
    )
  } finally {
    await rm(directory, { recursive: true })
  }
})

it('reserves before transport, stops for provider quota and does not resend on resume', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'gatekeeper-evaluation-'))
  const path = join(directory, 'journal.jsonl')
  const freeze = { policy: 'synthetic', prompt: diagnosticPromptVersion }
  const postings = [
    { jobId: 'synthetic-1', fields: { title: 'Library assistant' } },
    { jobId: 'synthetic-2', fields: { title: 'Catalog assistant' } },
  ]
  const allowed = new Set(postings.map(({ jobId }) => jobId))
  const policy = await loadDevelopmentPolicy('v1')
  const config = readLiveConfiguration({
    GROQ_API_KEY: 'fixture',
    LLM_STRATEGY: 'groq-only',
    LLM_MAX_PRIMARY_ATTEMPTS: '1',
  })
  let reservedBeforeFetch = false
  const transport = vi.fn(async () => {
    const state = verifyJournal(await readFile(path, 'utf8'), freeze, allowed)
    reservedBeforeFetch =
      state.pending.has('synthetic-1') && state.reservedNano > 0
    return Response.json(
      {
        choices: [
          {
            finish_reason: 'stop',
            message: {
              content: JSON.stringify({
                job_id: 'synthetic-1',
                label: 'ALLOWED',
                policy_sections: [],
                evidence: [],
                rationale: 'The synthetic posting has no applicable rule.',
                confidence: 0.8,
                policy_version: 'v1',
              }),
            },
          },
        ],
        usage: { prompt_tokens: 10, completion_tokens: 20 },
      },
      {
        headers: {
          'x-ratelimit-remaining-requests': '1',
          'x-ratelimit-reset-requests': '2m',
        },
      },
    )
  })
  const options = {
    path,
    freeze,
    postings,
    config,
    prompt: diagnosticPromptVersion,
    policy,
    ceilingUsd: 0.1,
    fetch: transport,
  }
  try {
    const first = await runCheckpointed(options)
    expect(first).toMatchObject({
      stop: 'provider-quota',
      observed: 1,
      unresolved: 0,
      unstarted: 1,
    })
    expect(reservedBeforeFetch).toBe(true)
    expect((await runCheckpointed(options)).resumeAfter).toBe(first.resumeAfter)
    expect(transport).toHaveBeenCalledOnce()
  } finally {
    await rm(directory, { recursive: true })
  }
})
