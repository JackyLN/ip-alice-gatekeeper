'use client'

import Link from 'next/link'
import { AlertCircle, ChevronRight, ShieldCheck, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { ApiError, pretty, searchString } from './client'

export function Brand({ href = '/workspace' }: { href?: string }) {
  return (
    <Link href={href} className="analyst-brand">
      <span className="analyst-mark">
        <ShieldCheck size={21} aria-hidden="true" />
      </span>
      <span>
        Gatekeeper<small>Trust &amp; Safety Platform</small>
      </span>
    </Link>
  )
}

export function Title({
  title,
  description,
  actions,
}: {
  title: string
  description?: string
  actions?: ReactNode
}) {
  return (
    <header className="analyst-heading">
      <div>
        <h1>{title}</h1>
        {description && <p>{description}</p>}
      </div>
      {actions && <div className="actions">{actions}</div>}
    </header>
  )
}

export function Badge({ value }: { value: string }) {
  return (
    <span className={`pill pill-${value.toLowerCase()}`}>
      {value === 'MOCK'
        ? 'Mock inference'
        : value === 'LIVE_MODE'
          ? 'Live inference'
          : pretty(value)}
    </span>
  )
}

export function ErrorNotice({
  error,
  retry,
}: {
  error: Error
  retry?: () => void
}) {
  return (
    <div className="notice error" role="alert">
      <AlertCircle size={18} aria-hidden="true" />
      <div>
        {error.message}
        {error instanceof ApiError && error.status === 401 && (
          <p>
            <Link href="/sign-in">Sign in</Link>
          </p>
        )}
      </div>
      {retry && (
        <button type="button" className="button" onClick={retry}>
          Retry
        </button>
      )}
    </div>
  )
}

export function QueryState<T>({
  state,
  children,
}: {
  state: { data?: T; error?: Error; retry: () => void }
  children: (data: T) => ReactNode
}) {
  return (
    <>
      {state.error && <ErrorNotice error={state.error} retry={state.retry} />}
      {state.data !== undefined
        ? children(state.data)
        : !state.error && (
            <p className="loading" role="status">
              Loading…
            </p>
          )}
    </>
  )
}

export function Empty({
  title,
  children,
}: {
  title: string
  children?: ReactNode
}) {
  return (
    <div className="empty">
      <h2>{title}</h2>
      {children && <div>{children}</div>}
    </div>
  )
}

export function Pagination({
  base,
  query,
  next,
}: {
  base: string
  query: Record<string, string | undefined>
  next: string | null
}) {
  return (
    (query.after || next) && (
      <nav className="pagination" aria-label="Pagination">
        {query.after && (
          <Link
            className="button"
            href={`${base}?${searchString({ ...query, after: undefined })}`}
          >
            First page
          </Link>
        )}
        {next && (
          <Link
            className="button"
            href={`${base}?${searchString({ ...query, after: next })}`}
          >
            Next page <ChevronRight size={15} />
          </Link>
        )}
      </nav>
    )
  )
}

export function Confirm({
  title,
  action,
  children,
  onConfirm,
  onClose,
}: {
  title: string
  action: string
  children?: ReactNode
  onConfirm: () => Promise<void>
  onClose: () => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const cancel = useRef<HTMLButtonElement>(null)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<Error>()
  useEffect(() => {
    const element = dialog.current
    element?.showModal()
    cancel.current?.focus()
    return () => element?.close()
  }, [])
  async function submit() {
    setPending(true)
    setError(undefined)
    try {
      await onConfirm()
      onClose()
    } catch (problem) {
      setError(
        problem instanceof Error
          ? problem
          : new Error('The action did not complete.'),
      )
    } finally {
      setPending(false)
    }
  }
  return (
    <dialog
      ref={dialog}
      className="confirm-dialog"
      aria-labelledby="confirm-title"
      onCancel={(event) => {
        event.preventDefault()
        if (!pending) onClose()
      }}
    >
      <header>
        <h2 id="confirm-title">{title}</h2>
        <button
          disabled={pending}
          aria-label="Close confirmation"
          className="icon-button"
          onClick={onClose}
        >
          <X size={18} />
        </button>
      </header>
      <div className="dialog-copy">{children}</div>
      {error && <ErrorNotice error={error} />}
      <footer>
        <button
          className="button"
          onClick={onClose}
          disabled={pending}
          ref={cancel}
        >
          Cancel
        </button>
        <button className="button primary" onClick={submit} disabled={pending}>
          {pending ? 'Submitting…' : action}
        </button>
      </footer>
    </dialog>
  )
}
