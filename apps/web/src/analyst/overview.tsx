'use client'

import Link from 'next/link'
import {
  ArrowRight,
  CircleCheck,
  ClipboardList,
  Files,
  ScanEye,
  ShieldCheck,
} from 'lucide-react'
import {
  datasetSummarySchema,
  jobListItemSchema,
  operationsResponseSchema,
  paginated,
  policyListItemSchema,
  readinessSchema,
} from '@gatekeeper/contracts'
import { number, time, useApi } from './client'
import { Badge, Empty, QueryState, Title } from './ui'

const jobs = paginated(jobListItemSchema)
const policies = paginated(policyListItemSchema)

export function Overview({ analyst }: { analyst: boolean }) {
  const dataset = useApi('dataset/summary', datasetSummarySchema)
  const operations = useApi(
    analyst ? 'operations' : null,
    operationsResponseSchema,
    10_000,
  )
  const recent = useApi('processing-jobs?limit=5', jobs, 10_000)
  const policy = useApi('policies?limit=1', policies)
  const health = useApi('ready', readinessSchema, 10_000)
  const data = operations.data
  const counts = Object.fromEntries(
    data?.currentLabels.map(({ label, _count }) => [label, _count]) ?? [],
  )
  const classified = Object.values(counts).reduce(
    (sum, count) => sum + count,
    0,
  )
  const pending = data?.jobs
    .filter(({ status }) => !['SUCCEEDED', 'FAILED'].includes(status))
    .reduce((sum, { _count }) => sum + _count, 0)
  const failed = data?.jobs
    .filter(({ status }) => status === 'FAILED')
    .reduce((sum, { _count }) => sum + _count, 0)
  const metrics = [
    { name: 'Total postings', value: dataset.data?.postings, icon: Files },
    {
      name: 'Classified under active policy',
      value: data && classified,
      icon: ShieldCheck,
    },
    {
      name: 'Needs review',
      value: data && (counts.NEEDS_REVIEW ?? 0),
      icon: ScanEye,
    },
    { name: 'Jobs in progress', value: pending, icon: ClipboardList },
  ]
  return (
    <>
      <Title
        title="Overview"
        description="Monitor recruitment moderation and classification activity."
        actions={
          <Link className="button primary" href="/workspace/postings">
            Browse postings <ArrowRight size={16} />
          </Link>
        }
      />
      <div className="metric-grid">
        {metrics
          .filter((item) => analyst || item.name === 'Total postings')
          .map(({ name, value, icon: Icon }) => (
            <section className="panel metric" key={name}>
              <header>
                <span>{name}</span>
                <Icon size={18} />
              </header>
              <strong>{value === undefined ? '—' : number(value)}</strong>
            </section>
          ))}
      </div>
      <div className="overview-grid">
        <section className="panel">
          <header className="panel-header between">
            <h2>Recent processing</h2>
            <Link href="/workspace/processing" className="text-link">
              View jobs <ArrowRight size={14} />
            </Link>
          </header>
          <QueryState state={recent}>
            {({ items }) =>
              items.length ? (
                <div className="table-scroll">
                  <table>
                    <thead>
                      <tr>
                        <th>Job</th>
                        <th>State</th>
                        <th>Submitted</th>
                      </tr>
                    </thead>
                    <tbody>
                      {items.map((job) => (
                        <tr key={job.id}>
                          <td>
                            <Link
                              className="text-link"
                              href={`/workspace/processing/job/${job.id}`}
                            >
                              {job.id.slice(0, 8)}
                            </Link>
                          </td>
                          <td>
                            <Badge value={job.status} />
                          </td>
                          <td>{time(job.createdAt)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <Empty title="No processing jobs">
                  <p>Submitted jobs appear here.</p>
                </Empty>
              )
            }
          </QueryState>
        </section>
        <div className="stack">
          {analyst && (
            <section className="panel">
              <header className="panel-header">
                <h2>Current decisions</h2>
              </header>
              <QueryState state={operations}>
                {() => (
                  <dl className="list-metrics">
                    <div>
                      <dt>
                        <Badge value="ALLOWED" />
                      </dt>
                      <dd>{number(counts.ALLOWED ?? 0)}</dd>
                    </div>
                    <div>
                      <dt>
                        <Badge value="VIOLATING" />
                      </dt>
                      <dd>{number(counts.VIOLATING ?? 0)}</dd>
                    </div>
                    <div>
                      <dt>
                        <Badge value="NEEDS_REVIEW" />
                      </dt>
                      <dd>{number(counts.NEEDS_REVIEW ?? 0)}</dd>
                    </div>
                    <div>
                      <dt>Unclassified</dt>
                      <dd>
                        {dataset.data
                          ? number(
                              Math.max(0, dataset.data.postings - classified),
                            )
                          : '—'}
                      </dd>
                    </div>
                    <div>
                      <dt>Failed jobs across versions</dt>
                      <dd>{number(failed ?? 0)}</dd>
                    </div>
                  </dl>
                )}
              </QueryState>
            </section>
          )}
          <section className="panel">
            <header className="panel-header">
              <h2>Workspace status</h2>
            </header>
            <div className="panel-body stack">
              <QueryState state={health}>
                {({ checks }) => (
                  <div className="health-line">
                    <CircleCheck size={17} />{' '}
                    {checks.database && checks.redis
                      ? 'Database and queue operational'
                      : 'Service degraded'}
                  </div>
                )}
              </QueryState>
              <QueryState state={policy}>
                {({ items }) =>
                  items[0] ? (
                    <Link
                      className="text-link"
                      href={`/workspace/policies/${items[0].slug}/active`}
                    >
                      View active policy <ArrowRight size={14} />
                    </Link>
                  ) : (
                    <p>No active policy.</p>
                  )
                }
              </QueryState>
            </div>
          </section>
        </div>
      </div>
    </>
  )
}
