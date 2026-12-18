import {
  Activity,
  Database,
  HardDrive,
  Layers3,
  ShieldCheck,
} from 'lucide-react'
import {
  activePolicySummarySchema,
  datasetSummarySchema,
  readinessSchema,
} from '@gatekeeper/contracts'
import { readWebEnvironment } from '@gatekeeper/shared'
import { DataTable, Status } from '../../components/ui'
import { RefreshStatus } from '../../components/refresh'

export const dynamic = 'force-dynamic'

async function query(path: string) {
  try {
    const base = readWebEnvironment().INTERNAL_API_URL
    const response = await fetch(new URL(path, base), {
      cache: 'no-store',
      signal: AbortSignal.timeout(3500),
    })
    if (!response.ok && !(path === '/ready' && response.status === 503))
      return undefined
    return (await response.json()) as unknown
  } catch {
    return undefined
  }
}

const status = (value?: boolean) =>
  value === undefined ? 'unknown' : value ? 'healthy' : 'unavailable'

export default async function SystemStatus() {
  const [health, readiness, dataset, policy] = await Promise.all([
    query('/health'),
    query('/ready'),
    query('/dataset/summary'),
    query('/policies/active'),
  ])
  const checks = readinessSchema.safeParse(readiness).data?.checks
  const summary = datasetSummarySchema.safeParse(dataset).data
  const active = activePolicySummarySchema.safeParse(policy).data
  const services = [
    {
      name: 'Gatekeeper API',
      detail: 'NestJS HTTP service',
      icon: Activity,
      healthy: Boolean(health),
    },
    {
      name: 'PostgreSQL',
      detail: 'Posting and policy storage',
      icon: Database,
      healthy: checks?.database,
    },
    {
      name: 'Redis',
      detail: 'Queue transport',
      icon: HardDrive,
      healthy: checks?.redis,
    },
  ]
  return (
    <div className="content">
      <div className="page-header">
        <div>
          <h1>System status</h1>
          <p>
            Check service connectivity, imported postings and the active policy.
          </p>
        </div>
        <RefreshStatus />
      </div>
      <section className="panel" aria-labelledby="services-title">
        <div className="panel-header">
          <h2 id="services-title">Service health</h2>
        </div>
        <DataTable
          caption="Gatekeeper service health"
          columns={['Service', 'Status']}
        >
          {services.map(({ name, detail, icon: Icon, healthy }) => (
            <tr key={name}>
              <th scope="row">
                <div className="service-name">
                  <Icon size={17} aria-hidden="true" />
                  <div>
                    {name}
                    <small>{detail}</small>
                  </div>
                </div>
              </th>
              <td>
                <Status state={status(healthy)} />
              </td>
            </tr>
          ))}
        </DataTable>
      </section>
      <div className="summary-grid">
        <section className="panel summary" aria-labelledby="data-title">
          <h2 id="data-title">
            <Layers3 size={18} aria-hidden="true" /> Dataset
          </h2>
          <p className="summary-value">
            {summary
              ? new Intl.NumberFormat('en').format(summary.postings)
              : 'Unavailable'}
          </p>
          <p>
            {summary
              ? 'Imported job postings'
              : 'Dataset storage could not be queried.'}
          </p>
        </section>
        <section className="panel summary" aria-labelledby="policy-title">
          <h2 id="policy-title">
            <ShieldCheck size={18} aria-hidden="true" /> Active policy
          </h2>
          <p className="summary-value">
            {active ? active.version : 'Unavailable'}
          </p>
          <p>{active?.title ?? 'No active policy could be retrieved.'}</p>
        </section>
      </div>
    </div>
  )
}
