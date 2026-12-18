'use client'

import Link from 'next/link'
import { ArrowUpRight, FlaskConical } from 'lucide-react'
import {
  backendZod,
  evaluationListItemSchema,
  evaluationReportsSchema,
  paginated,
} from '@gatekeeper/contracts'
import { number, searchString, time, useApi } from './client'
import { Badge, Empty, Pagination, QueryState, Title } from './ui'

const stored = paginated(evaluationListItemSchema)
type Report = backendZod.infer<
  typeof evaluationReportsSchema
>['reports'][number]
const typeName = {
  development: 'Historical fraud · development',
  replay: 'Offline routing replay',
  'live-hybrid': 'Measured live hybrid',
  validation: 'Untouched development validation',
  synthetic: 'Synthetic policy conformance',
}
const path = '/workspace/evaluation'
const counts = ['ALLOWED', 'VIOLATING', 'NEEDS_REVIEW', 'FAILED'] as const
const percent = (value?: number | null) =>
  value == null ? 'Undefined' : `${(value * 100).toFixed(1)}%`
const entries = (value?: number | null) =>
  value == null ? 'Unavailable' : number(value)
const milliseconds = (value?: number | null) =>
  value == null ? 'Unavailable' : `${number(value)} ms`

export function Evaluation({ query }: { query: Record<string, string> }) {
  const reports = useApi('evaluation-reports', evaluationReportsSchema)
  const database = useApi(
    `evaluations?${searchString({ after: query.after })}`,
    stored,
  )
  return (
    <>
      <Title
        title="Evaluation"
        description="Review measured development results and their sample boundaries."
      />
      <div className="notice">
        <FlaskConical size={18} />
        <div>
          <strong>Official benchmark pending</strong>
          <p>The fixed 400-posting evaluation has not been run.</p>
        </div>
      </div>
      <QueryState state={reports}>
        {({ reports: items, source }) => {
          const selected =
            items.find(({ id }) => id === query.report) ?? items[0]
          return (
            <div className="overview-grid evaluation-grid">
              <section className="panel">
                <header className="panel-header">
                  <h2>Development reports</h2>
                  <p>Preliminary observations</p>
                </header>
                <ul className="history-list report-list">
                  {items.map((report) => (
                    <li key={report.id}>
                      <Link
                        href={`${path}?report=${report.id}`}
                        aria-current={
                          report.id === selected?.id ? 'true' : undefined
                        }
                      >
                        <span>
                          <strong>{report.title}</strong>
                          <small>
                            {typeName[report.kind]} · {report.sampleSize}{' '}
                            observations
                          </small>
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
              {selected ? (
                <ReportPanel report={selected} source={source} />
              ) : (
                <Empty title="No development reports" />
              )}
            </div>
          )
        }}
      </QueryState>
      <section className="panel progress-jobs">
        <header className="panel-header">
          <h2>Stored evaluation runs</h2>
        </header>
        <QueryState state={database}>
          {({ items, next }) => (
            <>
              {items.length ? (
                <div className="table-scroll">
                  <table>
                    <thead>
                      <tr>
                        <th>Run</th>
                        <th>Snapshot</th>
                        <th>State</th>
                        <th>Finished</th>
                      </tr>
                    </thead>
                    <tbody>
                      {items.map((item) => (
                        <tr key={item.id}>
                          <th>
                            <details>
                              <summary>{item.id.slice(0, 8)}</summary>
                              <dl className="metadata-grid">
                                <div>
                                  <dt>Dataset revision</dt>
                                  <dd>{item.datasetRevision}</dd>
                                </div>
                                <div>
                                  <dt>Partition digest</dt>
                                  <dd className="break-all">
                                    {item.partitionHash}
                                  </dd>
                                </div>
                                {Object.entries(
                                  item.metrics &&
                                    typeof item.metrics === 'object'
                                    ? item.metrics
                                    : {},
                                )
                                  .filter(
                                    ([, value]) =>
                                      typeof value === 'number' ||
                                      value === null,
                                  )
                                  .map(([key, value]) => (
                                    <div key={key}>
                                      <dt>{key}</dt>
                                      <dd>
                                        {value === null ? 'Undefined' : value}
                                      </dd>
                                    </div>
                                  ))}
                              </dl>
                            </details>
                          </th>
                          <td>
                            {item.policyVersion.version}
                            <small>
                              {item.configuration.provider} ·{' '}
                              {item.configuration.model} ·{' '}
                              {item.configuration.prompt}
                            </small>
                          </td>
                          <td>
                            <Badge value={item.status} />
                          </td>
                          <td>{time(item.finishedAt)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <Empty title="No runs stored in this workspace" />
              )}
              <Pagination base={path} query={query} next={next} />
            </>
          )}
        </QueryState>
      </section>
    </>
  )
}
function ReportPanel({ report, source }: { report: Report; source: string }) {
  const headline =
    report.kind === 'synthetic'
      ? [['Policy agreement', percent(report.agreement)]]
      : report.matrix
        ? [
            ['Precision', percent(report.precision)],
            ['Recall', percent(report.recall)],
            ['F1', percent(report.f1)],
            ['Definitive coverage', percent(report.coverage)],
          ]
        : []
  return (
    <div className="stack">
      <section className="panel panel-body stack">
        <div>
          <p className="muted">{typeName[report.kind]}</p>
          <h2>{report.title}</h2>
        </div>
        <dl className="metadata-grid">
          <div>
            <dt>Partition</dt>
            <dd>{report.partition}</dd>
          </div>
          <div>
            <dt>Observed sample</dt>
            <dd>
              {report.sampleSize}
              {report.pending
                ? ` of ${report.sampleSize + report.pending}`
                : ''}
            </dd>
          </div>
          <div>
            <dt>Provider / model</dt>
            <dd>{report.models}</dd>
          </div>
          <div>
            <dt>Policy / prompt</dt>
            <dd>
              {report.policy} · {report.prompt}
            </dd>
          </div>
        </dl>
        {report.note && <p className="notice">{report.note}</p>}
        {headline.length > 0 && (
          <dl className="metadata-grid evaluation-headline">
            {headline.map(([key, value]) => (
              <div key={key}>
                <dt>{key}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
        )}
        <Link className="text-link" href={source}>
          Phase 2B report and methodology <ArrowUpRight size={15} />
        </Link>
      </section>
      {report.matrix && (
        <section className="panel">
          <header className="panel-header">
            <h2>Historical-label confusion matrix</h2>
          </header>
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th scope="col">Historical label</th>
                  <th scope="col">Allowed</th>
                  <th scope="col">Violating</th>
                  <th scope="col">Review</th>
                  <th scope="col">Failed</th>
                </tr>
              </thead>
              <tbody>
                {(['legitimate', 'fraud'] as const).map((row) => (
                  <tr key={row}>
                    <th scope="row">
                      {row === 'fraud' ? 'Fraud' : 'Legitimate'}
                    </th>
                    {counts.map((count) => (
                      <td key={count}>{report.matrix![row][count]}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
      <section className="panel panel-body stack">
        <h2>Operational measurements</h2>
        <dl className="metadata-grid">
          <div>
            <dt>Needs review</dt>
            <dd>{entries(report.review)}</dd>
          </div>
          <div>
            <dt>Technical failures</dt>
            <dd>{entries(report.failed)}</dd>
          </div>
          <div>
            <dt>Exact evidence validity</dt>
            <dd>{percent(report.evidence)}</dd>
          </div>
          <div>
            <dt>Escalation rate</dt>
            <dd>{percent(report.escalations)}</dd>
          </div>
          <div>
            <dt>Input / billed output / reasoning tokens</dt>
            <dd>
              {entries(report.input)} / {entries(report.output)} /{' '}
              {entries(report.reasoning)}
            </dd>
          </div>
          <div>
            <dt>Usage reports</dt>
            <dd>{entries(report.reports)}</dd>
          </div>
          <div>
            <dt>End-to-end p50 / p95</dt>
            <dd>
              {milliseconds(report.p50)} / {milliseconds(report.p95)}
            </dd>
          </div>
          <div>
            <dt>Usage-derived cost / 1,000</dt>
            <dd>
              {report.costPerThousand == null
                ? 'Unavailable'
                : `$${report.costPerThousand.toFixed(3)}`}
            </dd>
          </div>
        </dl>
      </section>
    </div>
  )
}
