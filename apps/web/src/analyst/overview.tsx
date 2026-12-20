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
  paginated,
  policyListItemSchema,
  readinessSchema,
} from '@gatekeeper/contracts'
import { workspaceOperationsSchema } from '@gatekeeper/contracts/evaluation-reports'
import { number, pretty, time, useApi } from './client'
import { Badge, Empty, QueryState, Title } from './ui'

const jobs = paginated(jobListItemSchema)
const policies = paginated(policyListItemSchema)

export function Overview({ analyst }: { analyst: boolean }) {
  const dataset = useApi('dataset/summary', datasetSummarySchema)
  const operations = useApi(
    analyst ? 'operations' : null,
    workspaceOperationsSchema,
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
  const coverage =
    data && dataset.data?.postings
      ? ((classified / dataset.data.postings) * 100).toFixed(1) + '%'
      : undefined
  const metrics = [
    { name: 'Total postings', value: dataset.data?.postings, icon: Files },
    {
      name: 'Classified under active policy',
      value: data && classified,
      icon: ShieldCheck,
      detail: coverage
        ? `${coverage} of postings · ${data?.activePolicy?.version ?? 'Policy unavailable'}`
        : undefined,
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
          .map(({ name, value, icon: Icon, detail }) => (
            <section className="panel metric" key={name}>
              <header>
                <span>{name}</span>
                <Icon size={18} />
              </header>
              <strong>{value === undefined ? '—' : number(value)}</strong>
              {detail && <small className="muted">{detail}</small>}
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
              <header className="panel-header between">
                <h2>Current decisions</h2>
                <Link className="text-link" href="/workspace/review">
                  Open review queue <ArrowRight size={14} />
                </Link>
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
                      Active policy
                      {data?.activePolicy
                        ? ` · ${data.activePolicy.version}`
                        : ''}{' '}
                      <ArrowRight size={14} />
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
      {analyst && (
        <QueryState state={operations}>
          {({ jobs, usage }) => (
            <div className="overview-grid dashboard-detail">
              <section className="panel">
                <header className="panel-header">
                  <h2>Processing by workload</h2>
                </header>
                {jobs.length ? (
                  <div
                    className="table-scroll"
                    tabIndex={0}
                    role="region"
                    aria-label="Processing by workload"
                  >
                    <table>
                      <thead>
                        <tr>
                          <th>Workload</th>
                          <th>State</th>
                          <th>Jobs</th>
                        </tr>
                      </thead>
                      <tbody>
                        {jobs.map(({ workload, status, _count }) => (
                          <tr key={`${workload}-${status}`}>
                            <th scope="row">{pretty(workload)}</th>
                            <td>
                              <Badge value={status} />
                            </td>
                            <td>{number(_count)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <Empty title="No processing activity" />
                )}
              </section>
              <section className="panel panel-body stack">
                <h2>Live provider usage</h2>
                {usage.attempts ? (
                  <>
                    <dl className="metadata-grid">
                      <div>
                        <dt>Terminal worker attempts</dt>
                        <dd>{number(usage.attempts)}</dd>
                      </div>
                      <div>
                        <dt>Attempts with priced usage</dt>
                        <dd>{number(usage.costReports)}</dd>
                      </div>
                      <div>
                        <dt>Reported input / output tokens</dt>
                        <dd>
                          {usage.inputTokens == null
                            ? '—'
                            : number(usage.inputTokens)}{' '}
                          /{' '}
                          {usage.outputTokens == null
                            ? '—'
                            : number(usage.outputTokens)}
                        </dd>
                      </div>
                      <div>
                        <dt>Usage-derived cost</dt>
                        <dd>
                          {usage.costUsd == null
                            ? 'Unavailable'
                            : `$${usage.costUsd.toFixed(6)}`}
                        </dd>
                      </div>
                    </dl>
                    <p className="muted">
                      Totals from recorded live attempts in this workspace.
                      Missing usage is excluded from token and cost sums.
                    </p>
                  </>
                ) : (
                  <p className="muted">
                    No live worker attempts have been recorded.
                  </p>
                )}
              </section>
            </div>
          )}
        </QueryState>
      )}
    </>
  )
}
