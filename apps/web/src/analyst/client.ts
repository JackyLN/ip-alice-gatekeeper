'use client'

import { useEffect, useState } from 'react'
import { backendZod } from '@gatekeeper/contracts'

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message)
  }
}

export async function api<T>(
  path: string,
  schema: backendZod.ZodType<T>,
  options?: RequestInit,
) {
  let response: Response
  try {
    response = await fetch(`/api/workspace/${path}`, {
      ...options,
      cache: 'no-store',
      headers: { ...(options?.body && { 'content-type': 'application/json' }) },
    })
  } catch (error) {
    if (options?.signal?.aborted) throw error
    throw new ApiError(503, 'The workspace could not reach the API.')
  }
  if (!response.ok) {
    const body: { message?: unknown } = await response.json().catch(() => ({}))
    const fallbacks: Record<number, string> = {
      401: 'Your session has expired. Sign in again.',
      403: 'Your role does not grant access to this action.',
      404: 'This resource is unavailable.',
      409:
        typeof body.message === 'string'
          ? body.message
          : 'The record has changed. Refresh before trying again.',
      429: 'Submission limit reached. Try again in a minute.',
    }
    throw new ApiError(
      response.status,
      fallbacks[response.status] ??
        (typeof body.message === 'string'
          ? body.message
          : 'The request failed.'),
    )
  }
  const data = schema.safeParse(await response.json())
  if (!data.success)
    throw new ApiError(502, 'The API returned an unexpected response.')
  return data.data
}
type State<T> = { data?: T; error?: Error }
export function useApi<T>(
  path: string | null,
  schema: backendZod.ZodType<T>,
  pollMs = 0,
  stop?: (data: T) => boolean,
) {
  const [snapshot, setSnapshot] = useState<{
    path: string | null
    state: State<T>
  }>()
  const [generation, setGeneration] = useState(0)
  useEffect(() => {
    if (!path) return
    const controller = new AbortController()
    let timer: ReturnType<typeof setTimeout>
    async function load() {
      try {
        const data = await api(path!, schema, { signal: controller.signal })
        if (controller.signal.aborted) return
        setSnapshot({ path, state: { data } })
        if (pollMs && !stop?.(data)) timer = setTimeout(load, pollMs)
      } catch (error) {
        if (controller.signal.aborted) return
        setSnapshot((previous) => ({
          path,
          state: {
            data: previous?.path === path ? previous.state.data : undefined,
            error:
              error instanceof Error ? error : new Error('The request failed.'),
          },
        }))
        if (
          pollMs &&
          !(error instanceof ApiError && [401, 403, 404].includes(error.status))
        )
          timer = setTimeout(load, pollMs)
      }
    }
    void load()
    return () => {
      controller.abort()
      clearTimeout(timer)
    }
  }, [path, schema, generation, pollMs, stop])
  return {
    ...(snapshot?.path === path && snapshot.state),
    retry: () => setGeneration((previous) => previous + 1),
  }
}

export function searchString(data: Record<string, string | undefined>) {
  return new URLSearchParams(
    Object.entries(data).flatMap(([key, value]) =>
      value ? [[key, value]] : [],
    ),
  ).toString()
}
export const time = (value: string | null | undefined) =>
  value
    ? new Intl.DateTimeFormat('en', {
        dateStyle: 'medium',
        timeStyle: 'short',
      }).format(new Date(value))
    : '—'
export const number = (value: number) =>
  new Intl.NumberFormat('en').format(value)
export function pretty(label: string) {
  const value = label.replaceAll('_', ' ').toLowerCase()
  return value[0]?.toUpperCase() + value.slice(1)
}
