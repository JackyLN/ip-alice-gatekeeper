import { NextRequest, NextResponse } from 'next/server'
import { readJsonText, RequestBodyError } from '../../../../lib/request-body'
import { backend } from '../../../../lib/backend'
import { sameOrigin, sessionAccount } from '../../../../lib/session'

const reads = new Set([
  'me',
  'execution',
  'postings',
  'policies',
  'operations',
  'evaluations',
  'evaluation-reports',
  'submissions',
  'processing-jobs',
  'classifications',
])
const foundation = new Set(['dataset/summary', 'ready', 'health'])
const operations = {
  POST: [
    /^postings$/,
    /^postings\/[a-f\d-]+\/classifications$/u,
    /^classifications\/batch$/u,
    /^backfills$/u,
    /^policies\/[\w.-]+\/versions(?:\/[\w.-]+\/publish)?$/u,
  ],
  PATCH: [/^policies\/[\w.-]+\/versions\/[\w.-]+$/u],
}
type Context = { params: Promise<{ path: string[] }> }
const status = (message: string, code: number) =>
  NextResponse.json(
    { message },
    { status: code, headers: { 'cache-control': 'no-store' } },
  )

async function proxy(request: NextRequest, context: Context) {
  try {
    const { path } = await context.params
    const route = path.join('/')
    if (
      path.some(
        (value) => !/^[\w.-]+$/u.test(value) || value === '.' || value === '..',
      )
    )
      return status('Workspace path unavailable', 404)
    const method = request.method
    const mutation = method === 'POST' || method === 'PATCH'
    if (mutation && !sameOrigin(request))
      return status('Request origin rejected', 403)
    if (
      mutation
        ? !operations[method].some((pattern) => pattern.test(route))
        : !reads.has(path[0] ?? '') && !foundation.has(route)
    )
      return status('Workspace path unavailable', 404)
    const account = await sessionAccount()
    if (!account) return status('Sign in to continue', 401)
    const body = mutation ? await readJsonText(request, 32_000) : undefined
    const result = await backend(
      `${foundation.has(route) ? '' : '/v1'}/${route}${request.nextUrl.search}`,
      account.token,
      method,
      body,
    )
    return new NextResponse(result.body, {
      status: result.status,
      headers: {
        'cache-control': 'no-store',
        'content-type': 'application/json',
        'x-content-type-options': 'nosniff',
      },
    })
  } catch (error) {
    if (error instanceof RequestBodyError)
      return status(error.message, error.status)
    return status('The Gatekeeper API is temporarily unavailable', 503)
  }
}
export const GET = proxy
export const POST = proxy
export const PATCH = proxy
