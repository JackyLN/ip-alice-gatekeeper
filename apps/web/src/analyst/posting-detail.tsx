'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { ArrowLeft, ArrowUpRight, FileText } from 'lucide-react'
import { Fragment, useState } from 'react'
import type { FormEvent } from 'react'
import {
  backendZod,
  jobListItemSchema,
  paginated,
  postingFields,
  postingResponseSchema,
  policyListItemSchema,
  policyVersionResponseSchema,
  resultResponseSchema,
} from '@gatekeeper/contracts'
import type { PostingField } from '@gatekeeper/contracts'
import { evidenceSegments, exactLocations } from './evidence'
import type { Span } from './evidence'
import { api, pretty, searchString, time, useApi } from './client'
import { ClassifyAction } from './postings'
import type { Mode } from './postings'
import { Badge, Empty, ErrorNotice, Pagination, QueryState, Title } from './ui'

const historySchema = paginated(resultResponseSchema)
const currentSchema = backendZod.object({
  result: resultResponseSchema.nullable(),
})
const jobsSchema = paginated(jobListItemSchema)
const policyList = paginated(policyListItemSchema)

const readingFields = [
  'company_profile',
  'description',
  'requirements',
  'benefits',
] as const
const names: Record<string, string> = {
  company_profile: 'Company profile',
  salary_range: 'Salary range',
  has_company_logo: 'Company logo flag',
  has_questions: 'Screening questions flag',
}
const name = (field: PostingField) => names[field] ?? pretty(field)

function HighlightedText({
  text,
  spans,
  focus,
}: {
  text: string
  spans: Span[]
  focus?: string
}) {
  return evidenceSegments(text, spans).map(({ offset, active, chunk }) => {
    return (
      <Fragment key={offset}>
        {active
          .filter(({ start }) => start === offset)
          .map(({ id }) => (
            <span
              className="quote-anchor"
              key={id}
              id={id}
              tabIndex={-1}
              aria-label="Evidence location"
            />
          ))}
        {active.length ? (
          <mark
            className={
              active.some(({ id }) => id === focus)
                ? 'selected-mark'
                : undefined
            }
          >
            {chunk}
          </mark>
        ) : (
          chunk
        )}
      </Fragment>
    )
  })
}
const isNew = (id: string) => id === 'new'
function PostingForm() {
  const router = useRouter()
  const [error, setError] = useState<Error>()
  const [busy, setBusy] = useState(false)
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    setBusy(true)
    setError(undefined)
    try {
      const saved = await api('postings', postingResponseSchema, {
        method: 'POST',
        body: JSON.stringify({
          sourceId: data.get('sourceId'),
          fields: Object.fromEntries(
            postingFields.map((field) => [field, data.get(field) ?? '']),
          ),
        }),
      })
      router.push(`/workspace/postings/${saved.id}`)
    } catch (problem) {
      setError(problem as Error)
    } finally {
      setBusy(false)
    }
  }
  return (
    <>
      <Link className="back-link" href="/workspace/postings">
        <ArrowLeft size={16} /> Job Postings
      </Link>
      <Title title="Add posting" />
      <form className="panel panel-body editor-form" onSubmit={submit}>
        {error && <ErrorNotice error={error} />}
        <div className="form-grid">
          <label>
            Source ID
            <input
              name="sourceId"
              required
              maxLength={128}
              pattern={String.raw`[a-zA-Z0-9][a-zA-Z0-9._\-]*`}
            />
          </label>
          <label>
            Title
            <input name="title" required />
          </label>
        </div>
        {readingFields.map((field) => (
          <label key={field}>
            {name(field)}
            <textarea name={field} rows={3} />
          </label>
        ))}
        <details>
          <summary>Additional source fields</summary>
          <div className="form-grid">
            {postingFields
              .filter(
                (field) =>
                  field !== 'title' &&
                  !(readingFields as readonly string[]).includes(field),
              )
              .map((field) => (
                <label key={field}>
                  {name(field)}
                  <input name={field} />
                </label>
              ))}
          </div>
        </details>
        <div>
          <button className="button primary" disabled={busy}>
            {busy ? 'Saving…' : 'Save posting'}
          </button>
        </div>
      </form>
    </>
  )
}
export function PostingDetail(props: {
  id: string
  query: Record<string, string>
  analyst: boolean
  mode: Mode
}) {
  if (isNew(props.id))
    return props.analyst ? (
      <PostingForm />
    ) : (
      <Empty title="Analyst access required" />
    )
  return <Investigation {...props} />
}
function Investigation({
  id,
  query,
  analyst,
  mode,
}: {
  id: string
  query: Record<string, string>
  analyst: boolean
  mode: Mode
}) {
  const posting = useApi(`postings/${id}`, postingResponseSchema)
  const current = useApi(
    `postings/${id}/classifications/current`,
    currentSchema,
  )
  const history = useApi(
    `postings/${id}/classifications?${searchString({ after: query.after, limit: '20' })}`,
    historySchema,
  )
  const selectedJob = useApi(
    query.decision ? `classifications/${query.decision}` : null,
    jobDecisionSchema,
  )
  const jobs = useApi(
    `processing-jobs?postingId=${id}&limit=5`,
    jobsSchema,
    6000,
  )
  const [focus, setFocus] = useState<string>()
  const pinned = query.decision
    ? selectedJob.data?.result?.output?.job_id === id
      ? selectedJob.data.result
      : undefined
    : query.policyVersionId
      ? history.data?.items.find(
          (item) => item.policyVersionId === query.policyVersionId,
        )
      : current.data?.result
  const policies = useApi(pinned ? 'policies?limit=1' : null, policyList)
  const policySlug = policies.data?.items[0]?.slug
  const policy = useApi(
    policySlug && pinned
      ? `policies/${policySlug}/versions/${pinned.policyVersion.version}`
      : null,
    policyVersionResponseSchema,
  )
  const revisionId = pinned?.postingRevisionId
  const historical = useApi(
    revisionId && posting.data && posting.data.revision.id !== revisionId
      ? `postings/${id}/revisions/${revisionId}`
      : null,
    postingResponseSchema,
  )
  const source =
    historical.data ??
    (revisionId && posting.data?.revision.id !== revisionId
      ? undefined
      : posting.data)
  const back =
    query.from === 'review' ? '/workspace/review' : '/workspace/postings'
  const detail = `/workspace/postings/${id}`
  const spans = source
    ? exactLocations(source.revision.fields, pinned?.evidence ?? [])
    : []
  const fields = source?.revision.fields
  const activeDecision = pinned?.output
  const visibleFields = fields
    ? readingFields.filter((field) => fields[field])
    : []
  const metadata = fields
    ? postingFields.filter(
        (field) =>
          field !== 'title' &&
          !(readingFields as readonly string[]).includes(field) &&
          fields[field],
      )
    : []

  function jump(anchor: string) {
    setFocus(anchor)
    const element = document.getElementById(anchor)
    element?.focus({ preventScroll: true })
    element?.scrollIntoView({ block: 'center' })
  }

  return (
    <>
      <Link className="back-link" href={back}>
        <ArrowLeft size={16} />{' '}
        {query.from === 'review' ? 'Review Queue' : 'Job Postings'}
      </Link>
      <QueryState state={posting}>
        {(row) => (
          <Title
            title={row.revision.fields.title || 'Untitled posting'}
            description={`${row.source} · ${row.sourceId}${row.revision.fields.location ? ` · ${row.revision.fields.location}` : ''}`}
            actions={
              analyst && (
                <ClassifyAction
                  postingIds={[id]}
                  mode={mode}
                  policyVersionId={query.policyVersionId}
                >
                  Classify posting
                </ClassifyAction>
              )
            }
          />
        )}
      </QueryState>
      {historical.error && (
        <ErrorNotice error={historical.error} retry={historical.retry} />
      )}
      <div className="investigation">
        <section className="panel source-pane" aria-label="Original posting">
          <header className="panel-header between">
            <h2>
              <FileText size={17} /> Original posting
            </h2>
            {source && (
              <span className="muted">Revision {source.revision.revision}</span>
            )}
          </header>
          {fields && (
            <>
              {spans.some(({ field }) => field === 'title') && (
                <section className="source-field">
                  <h2>Title</h2>
                  <p className="source-text">
                    <HighlightedText
                      text={fields.title}
                      spans={spans.filter(({ field }) => field === 'title')}
                      focus={focus}
                    />
                  </p>
                </section>
              )}
              {visibleFields.map((field) => (
                <section
                  className="source-field"
                  key={field}
                  id={`source-${field}`}
                >
                  <h2>{name(field)}</h2>
                  <p className="source-text">
                    <HighlightedText
                      text={fields[field]}
                      spans={spans.filter((span) => span.field === field)}
                      focus={focus}
                    />
                  </p>
                </section>
              ))}
              {!visibleFields.length && (
                <Empty title="No posting body supplied" />
              )}
              {metadata.length > 0 && (
                <section className="source-field">
                  <h2>Source metadata</h2>
                  <dl className="metadata-grid">
                    {metadata.map((field) => (
                      <div key={field}>
                        <dt>{name(field)}</dt>
                        <dd>
                          <HighlightedText
                            text={fields[field]}
                            spans={spans.filter((span) => span.field === field)}
                            focus={focus}
                          />
                        </dd>
                      </div>
                    ))}
                  </dl>
                </section>
              )}
            </>
          )}
        </section>
        <aside
          className="stack decision-pane"
          aria-label="Classification investigation"
        >
          <section className="panel decision-card">
            <header className="panel-header between">
              <h2>Classification decision</h2>
              {pinned?.configuration.provider === 'mock' && (
                <Badge value="MOCK" />
              )}
            </header>
            <div className="panel-body stack">
              {(selectedJob.error ?? current.error) && (
                <ErrorNotice
                  error={(selectedJob.error ?? current.error)!}
                  retry={query.decision ? selectedJob.retry : current.retry}
                />
              )}
              {activeDecision && pinned ? (
                <>
                  <div className="between">
                    <Badge value={activeDecision.label} />
                    <span className="muted">
                      {activeDecision.policy_version}
                    </span>
                  </div>
                  <div>
                    <h3>Decision rationale</h3>
                    <p>{activeDecision.rationale}</p>
                  </div>
                  {activeDecision.policy_sections.length > 0 && (
                    <div>
                      <h3>Matched policy sections</h3>
                      <ul className="matched-sections">
                        {activeDecision.policy_sections.map((key) => {
                          const section =
                            policy.data?.id === pinned.policyVersionId
                              ? policy.data.sections.find(
                                  (value) => value.key === key,
                                )
                              : undefined
                          return (
                            <li key={key}>
                              {section ? (
                                <Link
                                  className="text-link"
                                  href={`/workspace/policies/${policySlug}/${pinned.policyVersion.version}#${encodeURIComponent(key)}`}
                                >
                                  {key} · {section.title}
                                </Link>
                              ) : (
                                key
                              )}
                            </li>
                          )
                        })}
                      </ul>
                    </div>
                  )}
                  <div>
                    <h3>Verified evidence</h3>
                    {pinned.evidence.length ? (
                      <ol className="evidence-list">
                        {pinned.evidence.map(({ quote, truncated }, index) => {
                          const occurrences = spans.filter(({ id }) =>
                            id.startsWith(`quote-${index}-`),
                          )
                          return (
                            <li key={index}>
                              <blockquote>{quote}</blockquote>
                              <div className="evidence-links">
                                {occurrences.map((span) => (
                                  <button
                                    className="text-link"
                                    key={span.id}
                                    onClick={() => jump(span.id)}
                                  >
                                    {name(span.field)} · {span.start}{' '}
                                    <ArrowUpRight size={13} />
                                  </button>
                                ))}
                                {fields && !occurrences.length && (
                                  <small>
                                    Stored location does not match this source
                                    revision.
                                  </small>
                                )}
                                {truncated && (
                                  <small>
                                    Additional occurrences omitted by the
                                    verifier.
                                  </small>
                                )}
                              </div>
                            </li>
                          )
                        })}
                      </ol>
                    ) : (
                      <p className="muted">No evidence quotes supplied.</p>
                    )}
                    <p className="fine-print">
                      Exact matches verify the quoted text and location. Assess
                      whether each quote supports the cited rule.
                    </p>
                  </div>
                  <details className="provenance">
                    <summary>Execution provenance</summary>
                    <div className="stack provenance-body">
                      <dl className="metadata-grid">
                        <div>
                          <dt>Execution strategy</dt>
                          <dd>
                            {pinned.configuration.provider} ·{' '}
                            {pinned.configuration.model}
                          </dd>
                        </div>
                        <div>
                          <dt>Prompt</dt>
                          <dd>{pinned.configuration.prompt}</dd>
                        </div>
                        <div>
                          <dt>Model-reported confidence</dt>
                          <dd>{activeDecision.confidence.toFixed(2)}</dd>
                        </div>
                        <div>
                          <dt>Classified</dt>
                          <dd>{time(pinned.createdAt)}</dd>
                        </div>
                      </dl>
                      <div>
                        <h3>Policy snapshot hash</h3>
                        <code className="break-all">
                          {pinned.policyVersion.contentHash}
                        </code>
                      </div>
                      <Link
                        className="text-link"
                        href={`/workspace/processing/job/${pinned.jobId}`}
                      >
                        View execution details <ArrowUpRight size={14} />
                      </Link>
                    </div>
                  </details>
                </>
              ) : (
                <p className="muted">
                  {current.data || history.data || selectedJob.data
                    ? 'No classification for this selection.'
                    : 'Loading decision…'}
                </p>
              )}
            </div>
          </section>
          <section className="panel">
            <header className="panel-header">
              <h2>Classification history</h2>
            </header>
            <QueryState state={history}>
              {({ items, next }) => (
                <>
                  {items.length ? (
                    <ul className="history-list">
                      {items.map((result) => (
                        <li key={result.id}>
                          <Link
                            aria-current={
                              pinned?.id === result.id ? 'true' : undefined
                            }
                            href={`${detail}?${searchString({ ...query, decision: result.jobId })}`}
                          >
                            <span>
                              <strong>{result.policyVersion.version}</strong>
                              <small>
                                {time(result.createdAt)}
                                {result.configuration.provider === 'mock' &&
                                  ' · Mock'}
                              </small>
                            </span>
                            {result.output && (
                              <Badge value={result.output.label} />
                            )}
                          </Link>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <Empty title="No earlier decisions" />
                  )}
                  <Pagination base={detail} query={query} next={next} />
                </>
              )}
            </QueryState>
          </section>
          <section className="panel">
            <header className="panel-header">
              <h2>Recent processing</h2>
            </header>
            <QueryState state={jobs}>
              {({ items }) =>
                items.length ? (
                  <ul className="history-list">
                    {items.map((job) => (
                      <li key={job.id}>
                        <Link href={`/workspace/processing/job/${job.id}`}>
                          <span>
                            <strong>{job.policyVersion.version}</strong>
                            <small>
                              {job.errorCode ?? time(job.createdAt)}
                            </small>
                          </span>
                          <Badge value={job.status} />
                        </Link>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <Empty title="No submitted jobs" />
                )
              }
            </QueryState>
          </section>
        </aside>
      </div>
    </>
  )
}
const jobDecisionSchema = backendZod.object({
  result: resultResponseSchema.nullable(),
})
