import { readFile } from 'node:fs/promises'
import { policySeedSchema, policySnapshotSchema } from '@gatekeeper/contracts'
import { sha256 } from './dataset.js'

const approved = {
  v1: {
    policy: 'recruitment-fraud-v1.json',
    rules: 'recruitment-fraud-v1-output-rules.json',
  },
} as const

export async function loadDevelopmentPolicy(version: string) {
  if (!Object.hasOwn(approved, version))
    throw new Error('Policy version is not approved for the development CLI')
  const { policy, rules } = approved[version as keyof typeof approved]
  const load = async (name: string) =>
    JSON.parse(
      await readFile(
        new URL(`../../policies/${name}`, import.meta.url),
        'utf8',
      ),
    )
  const {
    slug,
    version: loadedVersion,
    title,
    description,
    exceptions,
    sections,
  } = policySeedSchema.parse(await load(policy))
  const { policyContentHash, outputRules } = await load(rules)
  const content = { title, description, exceptions, sections }
  if (
    loadedVersion !== version ||
    sha256(JSON.stringify(content)) !== policyContentHash
  ) {
    throw new Error('Approved policy data and output rules do not match')
  }
  const snapshot = { version, ...content, outputRules }
  const contentHash = sha256(JSON.stringify(snapshot))
  return policySnapshotSchema.parse({
    ...snapshot,
    id: `${slug}:${version}:${contentHash}`,
    contentHash,
  })
}
