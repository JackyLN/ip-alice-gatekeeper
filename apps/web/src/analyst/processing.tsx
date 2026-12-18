'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { ArrowLeft, ArrowUpRight, RefreshCw } from 'lucide-react'
import {
  backendZod,
  jobDetailSchema,
  jobListItemSchema,
  paginated,
  processingStatusSchema,
  submissionListItemSchema,
  submissionResponseSchema,
  workloadSchema,
} from '@gatekeeper/contracts'
import { pretty, searchString, time, useApi } from './client'
import { Badge, Empty, Pagination, QueryState, Title } from './ui'

const jobs = paginated(jobListItemSchema)
const submissions = paginated(submissionListItemSchema)
type Job = backendZod.infer<typeof jobDetailSchema>
type Submission = backendZod.infer<typeof submissionResponseSchema>
const terminal = (job: Job) => Boolean(job.finishedAt)
const complete = (submission: Submission) => submission.pending === 0
const root = '/workspace/processing'

export function Processing({
  path,
  query,
}: {
  path: string[]
  query: Record<string, string>
}) {
  if (path[0] === 'job' && path[1]) return <JobDetail id={path[1]} />
  if (path[0] === 'submission' && path[1])
    return <SubmissionDetail id={path[1]} />
  return <ProcessingList key={JSON.stringify(query)} query={query} />
}
function ProcessingList({ query }: { query: Record<string, string> }) {
  const router = useRouter()
  const groups = query.view === 'submissions'
  const filter = { workload: query.workload, after: query.after, limit: '20' }
  const list = useApi(
    groups
      ? null
      : `processing-jobs?${searchString({ ...filter, status: query.status })}`,
    jobs,
    6000,
  )
  const batches = useApi(
    groups ? `submissions?${searchString(filter)}` : null,
    submissions,
    6000,
  )
  return (
    <>
      <Title
        title="Processing Jobs"
        description="Track individual classifications and grouped workloads."
        actions={
          <button
            className="button"
            onClick={groups ? batches.retry : list.retry}
          >
            <RefreshCw size={16} /> Refresh
          </button>
        }
      />
      <section className="panel">
        <nav className="tabs" aria-label="Processing views">
          <Link aria-current={!groups ? 'page' : undefined} href={root}>
            Jobs
          </Link>
          <Link
            aria-current={groups ? 'page' : undefined}
            href={`${root}?view=submissions`}
          >
            Submissions
          </Link>
        </nav>
        <form
          className="filters"
          onSubmit={(event) => {
            event.preventDefault()
            const form = new FormData(event.currentTarget)
            router.push(
              `${root}?${searchString({ view: query.view, workload: String(form.get('workload')), status: groups ? undefined : String(form.get('status')) })}`,
            )
          }}
        >
          <label>
            Workload
            <select name="workload" defaultValue={query.workload ?? ''}>
              <option value="">All workloads</option>
              {workloadSchema.options.map((value) => (
                <option key={value} value={value}>
                  {value === 'LIVE' ? 'Single classification' : pretty(value)}
                </option>
              ))}
            </select>
          </label>
          {!groups && (
            <label>
              State
              <select name="status" defaultValue={query.status ?? ''}>
                <option value="">All states</option>
                {processingStatusSchema.options.map((value) => (
                  <option key={value} value={value}>
                    {pretty(value)}
                  </option>
                ))}
              </select>
            </label>
          )}
          <button className="button">Apply filters</button>
        </form>
        {groups ? (
          <QueryState state={batches}>
            {({ items, next }) => (
              <>
                {items.length ? (
                  <div className="table-scroll">
                    <table>
                      <thead>
                        <tr>
                          <th>Submission</th>
                          <th>Workload</th>
                          <th>Policy</th>
                          <th>Requested by</th>
                          <th>Submitted</th>
                        </tr>
                      </thead>
                      <tbody>
                        {items.map((item) => (
                          <tr key={item.id}>
                            <th>
                              <Link
                                className="text-link"
                                href={`${root}/submission/${item.id}`}
                              >
                                {item.id.slice(0, 8)}
                              </Link>
                              {item.reason && <small>{item.reason}</small>}
                            </th>
                            <td>
                              {item.workload === 'LIVE'
                                ? 'Single'
                                : pretty(item.workload)}
                            </td>
                            <td>{item.policyVersion.version}</td>
                            <td>{item.actor}</td>
                            <td>{time(item.createdAt)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <Empty title="No matching submissions" />
                )}
                <Pagination base={root} query={query} next={next} />
              </>
            )}
          </QueryState>
        ) : (
          <QueryState state={list}>
            {({ items, next }) => (
              <>
                {items.length ? (
                  <div className="table-scroll">
                    <table>
                      <thead>
                        <tr>
                          <th>Job</th>
                          <th>Workload</th>
                          <th>State</th>
                          <th>Policy and model</th>
                          <th>Attempts</th>
                          <th>Submitted</th>
                        </tr>
                      </thead>
                      <tbody>
                        {items.map((job) => (
                          <tr key={job.id}>
                            <th>
                              <Link
                                className="text-link"
                                href={`${root}/job/${job.id}`}
                              >
                                {job.id.slice(0, 8)}
                              </Link>
                              {job.errorCode && <small>{job.errorCode}</small>}
                            </th>
                            <td>
                              {job.workload === 'LIVE'
                                ? 'Single'
                                : pretty(job.workload)}
                            </td>
                            <td>
                              <Badge value={job.status} />
                            </td>
                            <td>
                              {job.policyVersion.version}
                              <small>{job.configuration.model}</small>
                            </td>
                            <td>{job.attemptsMade}</td>
                            <td>{time(job.createdAt)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <Empty title="No matching processing jobs" />
                )}
                <Pagination base={root} query={query} next={next} />
              </>
            )}
          </QueryState>
        )}
      </section>
    </>
  )
}
function JobDetail({ id }: { id: string }) {
  const state = useApi(`classifications/${id}`, jobDetailSchema, 2500, terminal)
  return (
    <>
      <Link className="back-link" href={root}>
        <ArrowLeft size={16} /> Processing Jobs
      </Link>
      <Title title="Classification job" description={id} />
      <QueryState state={state}>
        {(job) => (
          <div className="stack">
            <section className="panel">
              <header className="panel-header between">
                <h2>Processing state</h2>
                <Badge value={job.status} />
              </header>
              <div className="panel-body stack">
                {job.errorCode && (
                  <p className="notice error">
                    Technical outcome · {job.errorCode}
                  </p>
                )}
                <dl className="metadata-grid">
                  <div>
                    <dt>Policy version</dt>
                    <dd>{job.policyVersion.version}</dd>
                  </div>
                  <div>
                    <dt>Workload</dt>
                    <dd>
                      {job.workload === 'LIVE'
                        ? 'Single classification'
                        : pretty(job.workload)}
                    </dd>
                  </div>
                  <div>
                    <dt>Provider and model</dt>
                    <dd>
                      {job.configuration.provider} · {job.configuration.model}
                    </dd>
                  </div>
                  <div>
                    <dt>Prompt</dt>
                    <dd>{job.configuration.prompt}</dd>
                  </div>
                  <div>
                    <dt>Submitted</dt>
                    <dd>{time(job.createdAt)}</dd>
                  </div>
                  <div>
                    <dt>Finished</dt>
                    <dd>{time(job.finishedAt)}</dd>
                  </div>
                </dl>
                <div className="actions">
                  {job.configuration.provider === 'mock' && (
                    <Badge value="MOCK" />
                  )}
                  {job.result?.output && (
                    <Badge value={job.result.output.label} />
                  )}
                  <Link
                    className="text-link"
                    href={`/workspace/postings/${job.postingId}${job.result ? `?decision=${job.id}` : ''}`}
                  >
                    View posting <ArrowUpRight size={14} />
                  </Link>
                </div>
              </div>
            </section>
            <section className="panel">
              <header className="panel-header">
                <h2>Execution attempts</h2>
              </header>
              {job.attempts.length ? (
                job.attempts.map((attempt) => (
                  <section className="source-field" key={attempt.number}>
                    <h3>Attempt {attempt.number}</h3>
                    <p className="muted">
                      {time(attempt.startedAt)} ·{' '}
                      {attempt.errorCode ??
                        (attempt.finishedAt ? 'Completed' : 'In progress')}
                    </p>
                    {attempt.trace?.attempts.length ? (
                      <div className="table-scroll">
                        <table>
                          <thead>
                            <tr>
                              <th>Provider</th>
                              <th>Outcome</th>
                              <th>Input / output / reasoning</th>
                              <th>Latency</th>
                              <th>Estimated usage cost</th>
                            </tr>
                          </thead>
                          <tbody>
                            {attempt.trace.attempts.map((call) => (
                              <tr key={call.number}>
                                <td>
                                  {call.provider}
                                  <small>{call.model}</small>
                                </td>
                                <td>
                                  {pretty(call.outcome)}
                                  <small>
                                    {call.error ?? call.retry?.reason}
                                  </small>
                                </td>
                                <td>
                                  {call.usage.inputTokens ?? '—'} /{' '}
                                  {call.usage.outputTokens ?? '—'} /{' '}
                                  {call.usage.reasoningTokens ?? '—'}
                                </td>
                                <td>{call.latencyMs} ms</td>
                                <td>
                                  {call.cost.status === 'estimated'
                                    ? `$${call.cost.usd.toFixed(6)}`
                                    : 'Unavailable'}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    ) : null}
                  </section>
                ))
              ) : (
                <Empty title="No attempts recorded yet" />
              )}
            </section>
          </div>
        )}
      </QueryState>
    </>
  )
}
function SubmissionDetail({ id }: { id: string }) {
  const state = useApi(
    `submissions/${id}`,
    submissionResponseSchema,
    2500,
    complete,
  )
  return (
    <>
      <Link className="back-link" href={`${root}?view=submissions`}>
        <ArrowLeft size={16} /> Submissions
      </Link>
      <Title title="Submission progress" description={id} />
      <QueryState state={state}>
        {(submission) => (
          <>
            <section className="panel panel-body stack">
              <div className="between">
                <h2>
                  {submission.workload === 'LIVE'
                    ? 'Single classification'
                    : pretty(submission.workload)}{' '}
                  · {submission.policyVersion.version}
                </h2>
                <Badge
                  value={
                    submission.pending
                      ? 'RUNNING'
                      : submission.failed
                        ? 'COMPLETED_WITH_FAILURES'
                        : 'SUCCEEDED'
                  }
                />
              </div>
              <p className="muted">
                {time(submission.createdAt)} · Submitted by {submission.actor}
              </p>
              {submission.reason && <p>{submission.reason}</p>}
              <progress
                aria-label="Items finished"
                value={submission.completed + submission.failed}
                max={submission.total}
              />
              <dl className="metadata-grid">
                <div>
                  <dt>Requested</dt>
                  <dd>{submission.total}</dd>
                </div>
                <div>
                  <dt>Completed</dt>
                  <dd>{submission.completed}</dd>
                </div>
                <div>
                  <dt>Failed</dt>
                  <dd>{submission.failed}</dd>
                </div>
                <div>
                  <dt>Pending</dt>
                  <dd>{submission.pending}</dd>
                </div>
              </dl>
            </section>
            <section className="panel progress-jobs">
              <header className="panel-header">
                <h2>Classification jobs</h2>
              </header>
              <ul className="history-list">
                {submission.jobs.map((job) => (
                  <li key={job.id}>
                    <Link href={`${root}/job/${job.id}`}>
                      <span className="break-all">{job.id}</span>
                      <Badge value={job.status} />
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          </>
        )}
      </QueryState>
    </>
  )
}
