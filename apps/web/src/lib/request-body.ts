export class RequestBodyError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message)
  }
}

export async function readJsonText(request: Request, maximumBytes: number) {
  if (!request.headers.get('content-type')?.startsWith('application/json'))
    throw new RequestBodyError(415, 'Expected JSON request')
  const reader = request.body?.getReader()
  if (!reader) throw new RequestBodyError(400, 'Missing JSON request')
  const decoder = new TextDecoder()
  let body = ''
  let length = 0
  for (;;) {
    const chunk = await reader.read()
    if (chunk.done) break
    length += chunk.value.length
    if (length > maximumBytes) {
      await reader.cancel()
      throw new RequestBodyError(413, 'Request is too large')
    }
    body += decoder.decode(chunk.value, { stream: true })
  }
  return body + decoder.decode()
}
