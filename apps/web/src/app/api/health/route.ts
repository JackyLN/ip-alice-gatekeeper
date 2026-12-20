export const dynamic = 'force-dynamic'

export async function GET() {
  let ready = false
  try {
    const upstream = process.env.INTERNAL_API_URL
    if (upstream) {
      const response = await fetch(new URL('/ready', upstream), {
        cache: 'no-store',
        signal: AbortSignal.timeout(3000),
      })
      const result: unknown = response.ok ? await response.json() : null
      ready = Boolean(
        result &&
        typeof result === 'object' &&
        'status' in result &&
        result.status === 'ready',
      )
    }
  } catch {
    // The external probe must not disclose internal dependency errors.
  }
  const revision = process.env.GATEKEEPER_REVISION
  return Response.json(
    {
      status: ready ? 'ready' : 'unavailable',
      revision: revision && /^[0-9a-f]{40}$/u.test(revision) ? revision : null,
    },
    { status: ready ? 200 : 503, headers: { 'Cache-Control': 'no-store' } },
  )
}
