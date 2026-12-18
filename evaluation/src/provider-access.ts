import { readFile } from 'node:fs/promises'
import { parseEnv } from 'node:util'
import { readLiveConfiguration } from '@gatekeeper/ai-harness'

const timeoutMs = 10_000

async function checkProvider(
  profile: NonNullable<ReturnType<typeof readLiveConfiguration>['groq']>,
) {
  const { apiKey, baseUrl, model, provider } = profile
  const endpoint =
    provider === 'groq' ? '/models' : `/models/${encodeURIComponent(model)}`
  try {
    const response = await fetch(baseUrl + endpoint, {
      method: 'GET',
      headers: { Authorization: `Bearer ${apiKey}` },
      redirect: 'error',
      signal: AbortSignal.timeout(timeoutMs),
    })
    let metadataVisible = false
    if (response.ok) {
      const body = (await response.json()) as {
        id?: string
        data?: { id?: string; active?: boolean }[]
      }
      metadataVisible =
        provider === 'groq'
          ? Array.isArray(body.data) &&
            body.data.some((item) => item.id === model && item.active !== false)
          : body.id === model
    } else {
      void response.body?.cancel().catch(() => {})
    }
    return { provider, model, httpStatus: response.status, metadataVisible }
  } catch {
    return {
      provider,
      model,
      metadataVisible: false,
      error: 'metadata_request_failed',
    }
  }
}

async function main() {
  // Parse the file without exporting credentials to the process environment.
  const env = parseEnv(
    await readFile(new URL('../../.env', import.meta.url), 'utf8'),
  )
  const { groq, openai } = readLiveConfiguration({
    ...env,
    LLM_STRATEGY: 'hybrid',
  })
  if (!groq || !openai) throw new Error('Provider profiles unavailable')
  const results = await Promise.all([
    checkProvider(groq),
    checkProvider(openai),
  ])
  console.log(JSON.stringify(results, null, 2))
  if (results.some(({ metadataVisible }) => !metadataVisible))
    process.exitCode = 1
}

try {
  await main()
} catch (error) {
  // Configuration validation uses fixed error messages, but IO and unexpected
  // errors can include user-specific details. Report only the failed stage.
  console.error(
    'Provider metadata check could not load or validate the local profiles.',
  )
  if (
    error instanceof Error &&
    /^(?:Set (?:GROQ|OPENAI)_API_KEY|Invalid (?:GROQ|OPENAI|LLM)_[A-Z_]+|Unsupported (?:GROQ|OPENAI)_MODEL|Configure separate provider credentials)/u.test(
      error.message,
    )
  ) {
    console.error(error.message)
  }
  process.exitCode = 1
}
