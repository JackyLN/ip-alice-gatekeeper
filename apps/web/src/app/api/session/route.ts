import { NextRequest, NextResponse } from 'next/server'
import { readJsonText, RequestBodyError } from '../../../lib/request-body'
import { identify } from '../../../lib/backend'
import { openSession, sameOrigin, setSession } from '../../../lib/session'

const response = (message: string, status: number) =>
  NextResponse.json(
    { message },
    { status, headers: { 'cache-control': 'no-store' } },
  )

export async function POST(request: NextRequest) {
  try {
    if (!sameOrigin(request)) return response('Request origin rejected', 403)
    const data: unknown = JSON.parse(await readJsonText(request, 2048))
    const { actor, password } =
      data && typeof data === 'object' ? (data as Record<string, unknown>) : {}
    if (
      typeof actor !== 'string' ||
      actor.length > 64 ||
      typeof password !== 'string' ||
      password.length > 256
    )
      return response('Invalid sign-in details', 400)
    const session = openSession(actor, password)
    if (!session || (await identify(session.account.token))?.actor !== actor)
      return response('Incorrect account or access key', 401)
    await setSession(request, session.cookie)
    return response('Signed in', 200)
  } catch (error) {
    if (error instanceof RequestBodyError)
      return response(error.message, error.status)
    if (error instanceof SyntaxError)
      return response('Invalid sign-in details', 400)
    return response('Sign-in is temporarily unavailable', 503)
  }
}
export async function DELETE(request: NextRequest) {
  if (!sameOrigin(request)) return response('Request origin rejected', 403)
  await setSession(request, '')
  return response('Signed out', 200)
}
