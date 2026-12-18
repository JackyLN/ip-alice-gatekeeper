import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { policySeedSchema } from '@gatekeeper/contracts'
import { readDatabaseEnvironment } from '@gatekeeper/shared'
import { createDatabase } from './index.js'

const source = await readFile(
  new URL('../../../policies/recruitment-fraud-v1.json', import.meta.url),
  'utf8',
)
const { slug, version, title, description, exceptions, sections } =
  policySeedSchema.parse(JSON.parse(source))
const contentHash = createHash('sha256')
  .update(JSON.stringify({ title, description, exceptions, sections }))
  .digest('hex')
const db = createDatabase(readDatabaseEnvironment().DATABASE_URL)
try {
  const created = await db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(701823)`
    const policy = await tx.policy.upsert({
      where: { slug },
      update: {},
      create: { slug },
    })
    const where = { policyId_version: { policyId: policy.id, version } }
    const saved = await tx.policyVersion.findUnique({ where })
    if (saved) {
      if (saved.state !== 'PUBLISHED' || saved.contentHash !== contentHash) {
        throw new Error('Stored policy v1 differs from the seed')
      }
      return false
    }
    const draft = await tx.policyVersion.create({
      data: {
        policyId: policy.id,
        version,
        title,
        description,
        exceptions,
        sections: {
          create: sections.map((section, index) => ({
            ...section,
            position: index + 1,
          })),
        },
      },
    })
    await tx.policyVersion.update({
      where: { id: draft.id },
      data: { state: 'PUBLISHED', contentHash, publishedAt: new Date() },
    })
    if (!policy.activeVersionId) {
      await tx.policy.update({
        where: { id: policy.id },
        data: { activeVersionId: draft.id },
      })
    }
    return true
  })
  console.log(
    created
      ? 'Published recruitment fraud policy v1'
      : 'Recruitment fraud policy v1 already seeded',
  )
} finally {
  await db.$disconnect()
}
