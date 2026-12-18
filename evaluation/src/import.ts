import { readFile } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { createDatabase } from '@gatekeeper/database'
import { readDatabaseEnvironment } from '@gatekeeper/shared'
import {
  parseDevelopmentPostings,
  loadFixedIds,
  sha256,
  source,
} from './dataset.js'

const connectionString = readDatabaseEnvironment().DATABASE_URL
const corpus = new URL('../datasets/dev/pool.jsonl', import.meta.url)
const data = await readFile(corpus, 'utf8')
if (sha256(data) !== source.developmentPoolChecksum) {
  throw new Error('Development corpus differs from the pinned export')
}
const postings = parseDevelopmentPostings(data, await loadFixedIds())
if (postings.length !== 17480) {
  throw new Error('Development corpus size does not match the assignment')
}
const db = createDatabase(connectionString)
try {
  const inserted = await db.$transaction(
    async (tx) => {
      await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(701824)`
      const exists = await tx.datasetImport.findUnique({
        where: { id: source.name },
      })
      if (exists) {
        if (
          exists.revision !== source.revision ||
          exists.checksum !== source.checksum ||
          exists.count !== postings.length
        ) {
          throw new Error('Existing import differs from the pinned corpus')
        }
        return false
      }
      const entries = postings.map(({ jobId, fields }) => ({
        id: randomUUID(),
        jobId,
        fields,
      }))
      for (let offset = 0; offset < entries.length; offset += 500) {
        const batch = entries.slice(offset, offset + 500)
        await tx.jobPosting.createMany({
          data: batch.map(({ id, jobId }) => ({
            id,
            source: source.name,
            sourceId: jobId,
          })),
        })
        await tx.postingRevision.createMany({
          data: batch.map(({ id, fields }) => ({
            postingId: id,
            revision: 1,
            fields,
            sourceHash: sha256(JSON.stringify(fields)),
          })),
        })
      }
      await tx.datasetImport.create({
        data: {
          id: source.name,
          revision: source.revision,
          checksum: source.checksum,
          sourceCount: 17880,
          count: postings.length,
        },
      })
      return true
    },
    { timeout: 120_000 },
  )
  console.log(
    `${inserted ? 'Imported' : 'Already imported'} ${postings.length} development postings`,
  )
} finally {
  await db.$disconnect()
}
