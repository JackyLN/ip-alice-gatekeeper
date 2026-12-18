import { open, readFile, unlink } from 'node:fs/promises'
import type { LabelingOutcome } from '@gatekeeper/ai-harness'
import { sha256 } from './dataset.js'

export type EvaluationEntry =
  | { kind: 'dispatch'; jobId: string; reservedNano: number }
  | {
      kind: 'outcome'
      jobId: string
      outcome: LabelingOutcome
      status?: number
      remainingRequests?: number
      externalWaitMs?: number
      resumeAfter?: number
    }
  | { kind: 'not-admitted'; jobId: string; outcome: LabelingOutcome }
export type EvaluationJournal = ReturnType<typeof verifyJournal>

export function verifyJournal(
  text: string,
  freeze: unknown,
  allowed: ReadonlySet<string>,
) {
  if (!text.endsWith('\n'))
    throw new Error(
      'Incomplete journal line. Review the private checkpoint before resuming.',
    )
  const lines = text
    .trimEnd()
    .split('\n')
    .map((line) => JSON.parse(line))
  const fingerprint = sha256(JSON.stringify(freeze))
  if (
    lines[0]?.kind !== 'freeze' ||
    lines[0]?.fingerprint !== fingerprint ||
    sha256(JSON.stringify(lines[0].freeze)) !== fingerprint
  )
    throw new Error('Checkpoint configuration drift')
  const pending = new Map<string, number>()
  const completed = new Map<
    string,
    Extract<EvaluationEntry, { kind: 'outcome' }>
  >()
  let lastDispatch = 0
  let reservedNano = 0
  for (const row of lines.slice(1) as Array<
    EvaluationEntry & { startedAt?: number }
  >) {
    if (!allowed.has(row.jobId))
      throw new Error('Checkpoint contains an out-of-scope ID')
    if (row.kind === 'dispatch') {
      if (
        pending.has(row.jobId) ||
        completed.has(row.jobId) ||
        !Number.isSafeInteger(row.reservedNano) ||
        row.reservedNano <= 0 ||
        !Number.isSafeInteger(row.startedAt) ||
        row.startedAt! < lastDispatch
      )
        throw new Error('Invalid dispatch checkpoint')
      lastDispatch = row.startedAt!
      pending.set(row.jobId, row.reservedNano)
      reservedNano += row.reservedNano
      if (!Number.isSafeInteger(reservedNano))
        throw new Error('Invalid reserved spending')
    } else if (row.kind === 'not-admitted') {
      if (
        pending.has(row.jobId) ||
        completed.has(row.jobId) ||
        row.outcome.state !== 'failed' ||
        row.outcome.code !== 'INPUT_TOO_LARGE' ||
        row.outcome.trace.attempts.length ||
        row.outcome.trace.jobId !== row.jobId
      )
        throw new Error('Invalid input exclusion checkpoint')
      completed.set(row.jobId, { ...row, kind: 'outcome' })
    } else if (row.kind === 'outcome') {
      if (
        !pending.has(row.jobId) ||
        completed.has(row.jobId) ||
        row.outcome.trace.jobId !== row.jobId
      )
        throw new Error('Invalid outcome checkpoint')
      pending.delete(row.jobId)
      completed.set(row.jobId, row)
    } else throw new Error('Unknown checkpoint entry')
  }
  return { pending, completed, reservedNano, lastDispatch }
}

export async function withJournal<T>(
  path: string,
  freeze: unknown,
  allowed: ReadonlySet<string>,
  action: (
    state: EvaluationJournal,
    append: (entry: EvaluationEntry) => Promise<void>,
  ) => Promise<T>,
) {
  const lockPath = `${path}.active`
  const lock = await open(lockPath, 'wx', 0o600)
  try {
    await lock.writeFile(String(process.pid))
    const file = await open(path, 'a+', 0o600)
    try {
      if (((await file.stat()).mode & 0o077) !== 0)
        throw new Error('Evaluation journal must be owner-only')
      const write = async (entry: unknown) => {
        await file.appendFile(JSON.stringify(entry) + '\n')
        await file.sync()
      }
      const fingerprint = sha256(JSON.stringify(freeze))
      if (!(await file.stat()).size)
        await write({ kind: 'freeze', fingerprint, freeze })
      const state = verifyJournal(await readFile(path, 'utf8'), freeze, allowed)
      return await action(state, (entry) =>
        write({
          ...entry,
          ...(entry.kind === 'dispatch' && { startedAt: Date.now() }),
        }),
      )
    } finally {
      await file.close()
    }
  } finally {
    await lock.close()
    await unlink(lockPath)
  }
}
