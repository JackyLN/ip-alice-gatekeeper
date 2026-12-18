import { readFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import {
  policyOutputRulesSchema,
  policySnapshotSchema,
} from '@gatekeeper/contracts'

const v1Rules = JSON.parse(
  await readFile(
    new URL(
      '../../../policies/recruitment-fraud-v1-output-rules.json',
      import.meta.url,
    ),
    'utf8',
  ),
) as { policyContentHash: string; outputRules: unknown }

export function contentDigest(content: unknown) {
  return createHash('sha256').update(JSON.stringify(content)).digest('hex')
}

export function resolveOutputRules(
  contentHash: string | null,
  stored: unknown,
) {
  return policyOutputRulesSchema.parse(
    stored ??
      (contentHash === v1Rules.policyContentHash ? v1Rules.outputRules : {}),
  )
}

export function policyContent(row: {
  title: string
  description: string
  exceptions: string[]
  sections: { key: string; title: string; rule: string }[]
  contentHash: string | null
  outputRules: unknown
}) {
  return {
    title: row.title,
    description: row.description,
    exceptions: row.exceptions,
    sections: row.sections.map(({ key, title, rule }) => ({
      key,
      title,
      rule,
    })),
    outputRules: resolveOutputRules(row.contentHash, row.outputRules),
  }
}

export function publishedSnapshot(
  row: Parameters<typeof policyContent>[0] & {
    id: string
    version: string
    state: string
  },
) {
  if (row.state !== 'PUBLISHED') throw new Error('Policy is unpublished')
  return policySnapshotSchema.parse({
    ...policyContent(row),
    id: row.id,
    version: row.version,
    contentHash: row.contentHash,
  })
}
