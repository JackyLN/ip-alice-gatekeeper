'use client'

import Link from 'next/link'
import { ArrowRight, LockKeyhole } from 'lucide-react'
import { useState } from 'react'
import type { FormEvent } from 'react'
import { Brand, ErrorNotice } from './ui'

export function SignIn() {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<Error>()
  async function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const fields = new FormData(event.currentTarget)
    setBusy(true)
    setError(undefined)
    try {
      const response = await fetch('/api/session', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          actor: fields.get('actor'),
          password: fields.get('password'),
        }),
      })
      if (!response.ok) throw new Error((await response.json()).message)
      window.location.replace('/workspace')
    } catch (problem) {
      setError(
        problem instanceof Error ? problem : new Error('Sign-in failed.'),
      )
      setBusy(false)
    }
  }
  return (
    <main className="session-page" id="main">
      <div className="login-wrap">
        <Brand href="/" />
        <section className="panel login-panel">
          <header>
            <span className="login-symbol">
              <LockKeyhole size={19} />
            </span>
            <h1>Sign in to Gatekeeper</h1>
            <p>Use your analyst account to open the workspace.</p>
          </header>
          {error && <ErrorNotice error={error} />}
          <form method="post" onSubmit={signIn} className="editor-form">
            <label>
              Account
              <input
                autoComplete="username"
                name="actor"
                maxLength={64}
                required
              />
            </label>
            <label>
              Access key
              <input
                type="password"
                autoComplete="current-password"
                name="password"
                maxLength={256}
                required
              />
            </label>
            <button className="button primary" disabled={busy}>
              {busy ? 'Signing in…' : 'Sign in'} <ArrowRight size={16} />
            </button>
          </form>
        </section>
        <Link className="status-link" href="/">
          System status
        </Link>
      </div>
    </main>
  )
}
