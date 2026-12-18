import { redirect } from 'next/navigation'
import { identify } from '../../../lib/backend'
import { sessionAccount } from '../../../lib/session'
import { Workspace } from '../../../analyst/workspace'

export const dynamic = 'force-dynamic'

export default async function AnalystPage({
  params,
  searchParams,
}: {
  params: Promise<{ path?: string[] }>
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const account = await sessionAccount()
  if (!account) redirect('/sign-in')
  const identity = await identify(account.token).catch(() => undefined)
  if (identity === undefined)
    return (
      <main id="main" className="session-page">
        <section className="panel login-panel">
          <h1>Workspace unavailable</h1>
          <p>The Gatekeeper API is temporarily unavailable.</p>
          <a href="/workspace" className="button primary">
            Retry workspace
          </a>
        </section>
      </main>
    )
  if (!identity || identity.actor !== account.actor) redirect('/sign-in')
  const [{ path = [] }, raw] = await Promise.all([params, searchParams])
  const query = Object.fromEntries(
    Object.entries(raw).flatMap(([key, value]) =>
      typeof value === 'string' ? [[key, value]] : [],
    ),
  )
  return <Workspace identity={identity} path={path} query={query} />
}
