import { PrismaPg } from '@prisma/adapter-pg'
import { PrismaClient } from './generated/prisma/client.js'

export type { Prisma, PrismaClient } from './generated/prisma/client.js'

export function createDatabase(connectionString: string) {
  return new PrismaClient({
    adapter: new PrismaPg({
      connectionString,
      connectionTimeoutMillis: 2000,
      statement_timeout: 5000,
    }),
  })
}

export async function databaseReady(db: PrismaClient) {
  try {
    await db.$queryRaw`SELECT 1`
    return true
  } catch {
    return false
  }
}

export {
  contentDigest,
  policyContent,
  publishedSnapshot,
} from './policy-snapshot.js'
