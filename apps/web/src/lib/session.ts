import { createHash, createHmac, timingSafeEqual } from 'node:crypto'
import { cookies } from 'next/headers'
import type { NextRequest } from 'next/server'

const cookieName = 'gatekeeper_session'
const lifetime = 8 * 60 * 60
type Account = { actor: string; passwordSha256: string; token: string }
function accounts(): Account[] {
  const raw: unknown = JSON.parse(process.env.GATEKEEPER_WEB_ACCOUNTS ?? '[]')
  if (!Array.isArray(raw)) throw new Error('Invalid analyst accounts')
  const actors = new Set<string>()
  for (const account of raw) {
    if (
      !account ||
      typeof account.actor !== 'string' ||
      !/^[a-zA-Z0-9_.-]{1,64}$/u.test(account.actor) ||
      typeof account.passwordSha256 !== 'string' ||
      !/^[a-f0-9]{64}$/u.test(account.passwordSha256) ||
      typeof account.token !== 'string' ||
      !/^[a-zA-Z0-9_-]{32,256}$/u.test(account.token) ||
      actors.has(account.actor)
    )
      throw new Error('Invalid analyst account')
    actors.add(account.actor)
  }
  return raw as Account[]
}
function signature(payload: string, account: Account) {
  const key = process.env.GATEKEEPER_SESSION_KEY
  if (!key || !/^[a-fA-F0-9]{64}$/u.test(key))
    throw new Error('Invalid session signing key')
  return createHmac('sha256', Buffer.from(key, 'hex'))
    .update(JSON.stringify([payload, account.passwordSha256, account.token]))
    .digest('hex')
}
function equalHex(first: string, second: string) {
  return (
    /^[a-f0-9]{64}$/u.test(first) &&
    timingSafeEqual(Buffer.from(first, 'hex'), Buffer.from(second, 'hex'))
  )
}
export function openSession(actor: string, password: string) {
  const account = accounts().find((entry) => entry.actor === actor)
  const passwordHash = createHash('sha256').update(password).digest('hex')
  if (
    !equalHex(account?.passwordSha256 ?? '0'.repeat(64), passwordHash) ||
    !account
  )
    return null
  const payload = Buffer.from(
    JSON.stringify({
      actor,
      expires: Math.floor(Date.now() / 1000) + lifetime,
    }),
  ).toString('base64url')
  return { account, cookie: `${payload}.${signature(payload, account)}` }
}
export async function sessionAccount() {
  const value = (await cookies()).get(cookieName)?.value
  if (!value || value.length > 1024) return null
  const [payload, mac, extra] = value.split('.')
  if (!payload || !mac || extra !== undefined) return null
  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString())
    if (
      typeof data.actor !== 'string' ||
      !Number.isSafeInteger(data.expires) ||
      data.expires <= Date.now() / 1000
    )
      return null
    const account = accounts().find((entry) => entry.actor === data.actor)
    return account && equalHex(mac, signature(payload, account))
      ? account
      : null
  } catch {
    return null
  }
}
export function requestOrigin(request: NextRequest) {
  const configured = process.env.GATEKEEPER_WEB_ORIGIN
  if (configured) {
    const url = new URL(configured)
    if (
      url.protocol !== 'https:' &&
      !(url.protocol === 'http:' && isLoopback(url.hostname))
    )
      throw new Error('Analyst origin requires HTTPS or loopback')
    return url.origin
  }
  const host = request.headers.get('host')
  if (!host) return null
  const url = new URL(`http://${host}`)
  return isLoopback(url.hostname) && url.host === host ? url.origin : null
}
function isLoopback(host: string) {
  return ['localhost', '127.0.0.1', '[::1]'].includes(host)
}
export function sameOrigin(request: NextRequest) {
  const origin = requestOrigin(request)
  return Boolean(
    origin &&
    request.headers.get('origin') === origin &&
    (!request.headers.has('sec-fetch-site') ||
      request.headers.get('sec-fetch-site') === 'same-origin'),
  )
}
export async function setSession(request: NextRequest, value: string) {
  const origin = requestOrigin(request)
  if (!origin) throw new Error('Missing analyst origin')
  const secure = new URL(origin).protocol === 'https:'
  ;(await cookies()).set(cookieName, value, {
    httpOnly: true,
    sameSite: 'strict',
    secure,
    path: '/',
    maxAge: value ? lifetime : 0,
  })
}
