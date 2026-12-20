'use client'

import Link from 'next/link'
import { ArrowUpRight } from 'lucide-react'
import {
  backendZod,
  evaluationListItemSchema,
  paginated,
} from '@gatekeeper/contracts'
import { workspaceEvaluationReportsSchema } from '@gatekeeper/contracts/evaluation-reports'
import { number, searchString, time, useApi } from './client'
import { Badge, Empty, Pagination, QueryState, Title } from './ui'

const stored = paginated(evaluationListItemSchema)
type Reports = backendZod.infer<typeof workspaceEvaluationReportsSchema>
type Report = Reports['reports'][number]
const typeName = {
  official: 'Official holdout · measured live',
  development: 'Historical fraud · development',
  replay: 'Offline routing replay',
  'live-hybrid': 'Measured live hybrid',
  validation: 'Untouched development validation',
  synthetic: 'Synthetic policy conformance',
  'live-application': 'Live application verification',
}
const path = '/workspace/evaluation'
const counts = ['ALLOWED', 'VIOLATING', 'NEEDS_REVIEW', 'FAILED'] as const
const percent = (value?: number | null) =>
  value == null ? 'Undefined' : `${(value * 100).toFixed(1)}%`
const entries = (value?: number | null) =>
  value == null ? 'Unavailable' : number(value)
const milliseconds = (value?: number | null) =>
  value == null ? 'Unavailable' : `${number(value)} ms`

const views = [
  ['official', 'Official evaluation'],
  ['comparison', 'Model comparison'],
  ['errors', 'Error analysis'],
  ['methodology', 'Methodology'],
  ['experiments', 'Supporting reports'],
] as const

export function Evaluation({ query }: { query: Record<string, string> }) {
  const view =
    views.find(([key]) => key === query.view)?.[0] ??
    (query.report ? 'experiments' : 'official')
  const reports = useApi('evaluation-reports', workspaceEvaluationReportsSchema)
  const database = useApi(
    view === 'experiments'
      ? `evaluations?${searchString({ after: query.after })}`
      : null,
    stored,
  )
  return (
    <>
      <Title
        title="Evaluation"
        description="Review the fixed holdout benchmark, development experiments and live application checks."
      />
      <nav className="view-nav" aria-label="Evaluation sections">
        {views.map(([key, label]) => (
          <Link
            key={key}
            href={key === 'official' ? path : `${path}?view=${key}`}
            aria-current={view === key ? 'page' : undefined}
          >
            {label}
          </Link>
        ))}
      </nav>
      <QueryState state={reports}>
        {({ reports: items, source, officialDetails, comparisonIds }) => {
          const official = items.find(({ kind }) => kind === 'official')
          if (view === 'errors') return <ErrorAnalysis report={official} />
          if (view === 'methodology')
            return <Methodology report={official} details={officialDetails} />
          if (view === 'comparison')
            return (
              <Comparison
                reports={(comparisonIds ?? []).flatMap((id) => {
                  const report = items.find((item) => item.id === id)
                  return report ? [report] : []
                })}
              />
            )
          if (view === 'official')
            return official ? (
              <ReportPanel
                report={official}
                source={source}
                details={officialDetails}
              />
            ) : (
              <Empty title="No official aggregate available" />
            )
          const experiments = items.filter(({ kind }) => kind !== 'official')
          const selected =
            experiments.find(({ id }) => id === query.report) ?? experiments[0]
          return (
            <div className="overview-grid evaluation-grid">
              <section className="panel">
                <header className="panel-header">
                  <h2>Supporting reports</h2>
                </header>
                <ul className="history-list report-list">
                  {experiments.map((report) => (
                    <li key={report.id}>
                      <Link
                        href={`${path}?view=experiments&report=${report.id}`}
                        aria-current={
                          report.id === selected?.id ? 'page' : undefined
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
                <Empty title="No experiment reports" />
              )}
            </div>
          )
        }}
      </QueryState>
      {view === 'experiments' && (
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
      )}
    </>
  )
}
function ReportPanel({
  report,
  source,
  details,
}: {
  report: Report
  source: string
  details?: Reports['officialDetails']
}) {
  const headline =
    report.kind === 'synthetic'
      ? [['Policy agreement', percent(report.agreement)]]
      : report.matrix
        ? [
            ['Precision', percent(report.precision)],
            ['Recall', percent(report.recall)],
            ['F1', percent(report.f1)],
            [
              report.kind === 'official'
                ? 'Fraud triage recall'
                : 'Definitive coverage',
              percent(
                report.kind === 'official'
                  ? report.triageRecall
                  : report.coverage,
              ),
            ],
          ]
        : []
  const official = report.kind === 'official'
  const supplemental: string[][] = official
    ? [
        ['Definitive coverage', percent(report.coverage)],
        [
          'Legitimate postings sent to review',
          percent(report.legitimateReviewRate),
        ],
        [
          'Structured output pass rate',
          details
            ? `${details.schema.passes}/${details.schema.dispatches}`
            : percent(report.structuredOutputPassRate),
        ],
        [
          'Provider p50 / p95',
          `${milliseconds(report.providerP50)} / ${milliseconds(report.providerP95)}`,
        ],
        [
          'Rate scheduling p50 / p95',
          `${milliseconds(report.admissionP50)} / ${milliseconds(report.admissionP95)}`,
        ],
      ]
    : []
  if (details)
    supplemental.push([
      'Scheduler to outcome p50 / p95',
      `${milliseconds(details.scheduledMs.p50)} / ${milliseconds(details.scheduledMs.p95)}`,
    ])
  return (
    <div className="stack evaluation-content">
      <section
        className={`panel panel-body stack${official ? ' official-score' : ''}`}
      >
        <div className="report-heading">
          <h2>{report.title}</h2>
          <p className="muted">{typeName[report.kind]}</p>
        </div>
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
        <Link className="text-link" href={report.reportUrl ?? source}>
          {official
            ? 'Official results and methodology'
            : 'Experiment report and methodology'}{' '}
          <ArrowUpRight size={15} />
        </Link>
      </section>
      {official && report.matrix && <Distribution matrix={report.matrix} />}
      {report.matrix && (
        <section className="panel">
          <header className="panel-header">
            <h2>Historical-label confusion matrix</h2>
          </header>
          <div
            className="table-scroll"
            tabIndex={0}
            role="region"
            aria-label="Historical-label confusion matrix"
          >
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
                      <td key={count}>
                        <span
                          className={`matrix-value${official ? ' matrix-' + count.toLowerCase() : ''}`}
                        >
                          {report.matrix![row][count]}
                        </span>
                      </td>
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
            <dd>
              {entries(report.review)}
              {official &&
                report.review != null &&
                ` (${percent(report.review / report.sampleSize)})`}
            </dd>
          </div>
          <div>
            <dt>Technical failures</dt>
            <dd>
              {entries(report.failed)}
              {official &&
                report.failed != null &&
                ` (${percent(report.failed / report.sampleSize)})`}
            </dd>
          </div>
          <div>
            <dt>Exact evidence validity</dt>
            <dd>
              {details
                ? `${details.evidence.passes}/${details.evidence.checked}`
                : percent(report.evidence)}
            </dd>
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
            <dt>{official ? 'Harness p50 / p95' : 'End-to-end p50 / p95'}</dt>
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
          {report.totalCostUsd != null && (
            <div>
              <dt>Total usage-derived cost</dt>
              <dd>${report.totalCostUsd.toFixed(6)}</dd>
            </div>
          )}
          {supplemental.map(([key, value]) => (
            <div key={key}>
              <dt>{key}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
      </section>
      {official && (
        <details className="panel panel-body provenance">
          <summary>Frozen configuration and metric definitions</summary>
          <Methodology report={report} details={details} embedded />
        </details>
      )}
    </div>
  )
}

const outcomeNames = ['Allowed', 'Violating', 'Needs review', 'Failed'] as const

function Distribution({ matrix }: { matrix: NonNullable<Report['matrix']> }) {
  const values = counts.map(
    (label) => matrix.fraud[label] + matrix.legitimate[label],
  )
  return (
    <section className="panel panel-body stack">
      <h2>Classification distribution</h2>
      <div className="outcome-bar" aria-hidden="true">
        {values.map((count, index) => (
          <span
            key={counts[index]}
            className={`outcome-${index}`}
            style={{ flexGrow: count }}
          />
        ))}
      </div>
      <ul className="outcome-legend">
        {values.map((count, index) => (
          <li key={counts[index]}>
            <span aria-hidden="true" className={`outcome-${index}`} />
            {outcomeNames[index]} <strong>{number(count)}</strong>
          </li>
        ))}
      </ul>
    </section>
  )
}

function Comparison({ reports }: { reports: Report[] }) {
  if (!reports.length) return <Empty title="No paired comparison available" />
  return (
    <section className="panel">
      <header className="panel-header">
        <h2>Paired development comparison</h2>
        <p className="muted">
          {reports[0]!.sampleSize} postings with the same inputs for both
          providers. Replays reuse saved results and have no measured runtime
          latency.
        </p>
        <p className="muted table-scroll-hint">
          Scroll the table to compare all metrics.
        </p>
      </header>
      <div
        className="table-scroll"
        tabIndex={0}
        role="region"
        aria-label="Paired strategy metrics"
      >
        <table className="strategy-table">
          <thead>
            <tr>
              {[
                'Strategy',
                'Precision',
                'Recall',
                'F1',
                'Fraud triage',
                'Review',
                'Failed',
                'USD / 1,000',
                'End-to-end p50 / p95',
              ].map((label) => (
                <th key={label} scope="col">
                  {label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {reports.map((report) => {
              const gold = report.matrix?.fraud
              const positive = gold
                ? Object.values(gold).reduce((sum, count) => sum + count, 0)
                : 0
              return (
                <tr key={report.id}>
                  <th scope="row">
                    <Link
                      className="text-link"
                      href={`${path}?view=experiments&report=${report.id}`}
                    >
                      {report.title}
                    </Link>
                    <small>
                      {report.kind === 'replay'
                        ? 'Offline replay'
                        : 'Measured first attempts'}
                    </small>
                  </th>
                  <td>{percent(report.precision)}</td>
                  <td>{percent(report.recall)}</td>
                  <td>{percent(report.f1)}</td>
                  <td>
                    {gold && positive
                      ? `${gold.VIOLATING + gold.NEEDS_REVIEW}/${positive}`
                      : 'Unavailable'}
                  </td>
                  <td>{entries(report.review)}</td>
                  <td>{entries(report.failed)}</td>
                  <td>
                    {report.costPerThousand == null
                      ? 'Unavailable'
                      : `$${report.costPerThousand.toFixed(3)}`}
                  </td>
                  <td>
                    {report.kind === 'replay'
                      ? 'Unmeasured'
                      : `${milliseconds(report.p50)} / ${milliseconds(report.p95)}`}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </section>
  )
}

const findings = [
  [
    'Insufficient evidence',
    'Some historical fraud ads described ordinary work. The available text did not establish prohibited conduct or verify who actually posted the ad.',
  ],
  [
    'Masked contact information',
    'An email placeholder establishes an email route but cannot establish that the address was personal. A masked link leaves the destination unknown.',
  ],
  [
    'Ambiguous policy interpretation',
    'Routine courier and escrow duties can meet a literal reading of the forwarding rule. Enforcement needs explicit treatment of legitimate operating contexts.',
  ],
  [
    'Conservative review',
    'An organization named in a duties paragraph may still be a client rather than the employer. Review is defensible when the relationship is unresolved, and creates work for analysts.',
  ],
  [
    'Historical fraud versus policy',
    'An interview-stage ID request can plausibly violate the written policy even when the historical dataset marks the posting legitimate.',
  ],
  [
    'Input-limit failures',
    'Oversized prompts failed before dispatch. These postings remained in the official denominator and generated no provider charges.',
  ],
] as const

function ErrorAnalysis({ report }: { report?: Report }) {
  return (
    <section className="panel panel-body stack">
      <div>
        <h2>Observed error categories</h2>
        <p className="muted">
          Themes from the selected-case audit. They illustrate failure
          mechanisms and do not estimate their frequency.
        </p>
      </div>
      <dl className="analysis-findings">
        {findings.map(([title, body]) => (
          <div key={title}>
            <dt>{title}</dt>
            <dd>{body}</dd>
          </div>
        ))}
      </dl>
      {report?.reportUrl && (
        <Link
          className="text-link"
          href={`${report.reportUrl}#misclassification-analysis`}
        >
          Read the sanitized audit <ArrowUpRight size={14} />
        </Link>
      )}
    </section>
  )
}

function Methodology({
  report,
  details,
  embedded,
}: {
  report?: Report
  details?: Reports['officialDetails']
  embedded?: boolean
}) {
  return (
    <div
      className={embedded ? 'stack provenance-body' : 'panel panel-body stack'}
    >
      {!embedded && <h2>Evaluation methodology</h2>}
      <dl className="analysis-findings">
        <div>
          <dt>Dataset isolation</dt>
          <dd>
            The assignment holdout is fixed and separate from prompt development
            and model selection. Historical labels are joined to locked
            predictions in the restricted scorer.
          </dd>
        </div>
        <div>
          <dt>Historical fraud and policy</dt>
          <dd>
            Historical fraud is the benchmark target. Gatekeeper classifies the
            supplied text under the published policy, and the two judgments can
            disagree.
          </dd>
        </div>
        <div>
          <dt>Binary scoring and triage</dt>
          <dd>
            Only Violating is a positive prediction. Review and technical
            failures stay in the denominator as binary negatives. Triage recall
            also includes fraud postings sent to review.
          </dd>
        </div>
        <div>
          <dt>Evidence verification</dt>
          <dd>
            Exact matching checks the quote and source location. Semantic
            correctness requires checking whether the quote supports the cited
            policy criterion.
          </dd>
        </div>
        <div>
          <dt>Reproducibility</dt>
          <dd>
            The scorer verifies the checkpoint and frozen configuration. The
            private journal can be scored offline without provider calls.
          </dd>
        </div>
      </dl>
      {details && (
        <dl className="metadata-grid">
          <div>
            <dt>Dispatch policy</dt>
            <dd>{details.attemptPolicy}</dd>
          </div>
          <div>
            <dt>Scorer</dt>
            <dd>{details.scorer}</dd>
          </div>
          <div>
            <dt>Freeze SHA-256</dt>
            <dd>
              <code>{details.freezeSha256}</code>
            </dd>
          </div>
          <div>
            <dt>Policy SHA-256</dt>
            <dd>
              <code>{details.policySha256}</code>
            </dd>
          </div>
        </dl>
      )}
      {report?.reportUrl && (
        <Link
          className="text-link"
          href={`${report.reportUrl}#offline-reproduction`}
        >
          Offline reproduction instructions <ArrowUpRight size={14} />
        </Link>
      )}
    </div>
  )
}
