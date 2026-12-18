import { z } from 'zod'

const port = z.coerce.number().int().min(1).max(65535)
const databaseUrl = z.url({ protocol: /^postgres(ql)?$/ })
const redisUrl = z.url({ protocol: /^rediss?$/ })

function readEnvironment<T>(schema: z.ZodType<T>): T {
  const result = schema.safeParse(process.env)
  if (!result.success) {
    const names = result.error.issues
      .map(({ path }) => path.join('.'))
      .join(', ')
    throw new Error(`Invalid environment variables: ${names}`)
  }
  return result.data
}

export const readDatabaseEnvironment = () =>
  readEnvironment(z.object({ DATABASE_URL: databaseUrl }))

export const readApiEnvironment = () =>
  readEnvironment(
    z.object({
      API_PORT: port.default(3001),
      DATABASE_URL: databaseUrl,
      REDIS_URL: redisUrl,
    }),
  )

export const readWorkerEnvironment = () =>
  readEnvironment(
    z.object({
      WORKER_HEALTH_PORT: port.default(3002),
      DATABASE_URL: databaseUrl,
      REDIS_URL: redisUrl,
    }),
  )

export const readWebEnvironment = () =>
  readEnvironment(
    z.object({ INTERNAL_API_URL: z.url({ protocol: /^https?$/ }) }),
  )
