import { readWebEnvironment } from '@gatekeeper/shared'
import { identitySchema } from '@gatekeeper/contracts'

export async function backend(
  path: string,
  token?: string,
  method = 'GET',
  body?: string,
) {
  const url = new URL(readWebEnvironment().INTERNAL_API_URL)
  const [pathname, search] = path.split('?', 2)
  url.pathname = pathname!
  url.search = search ?? ''
  return fetch(url, {
    cache: 'no-store',
    redirect: 'error',
    method,
    body,
    headers: {
      ...(token && { authorization: `Bearer ${token}` }),
      ...(body && { 'content-type': 'application/json' }),
    },
    signal: AbortSignal.timeout(7000),
  })
}

export async function identify(token: string) {
  const response = await backend('/v1/me', token)
  if (response.status === 401 || response.status === 403) return null
  if (!response.ok) throw new Error('Identity service unavailable')
  return identitySchema.parse(await response.json())
}
