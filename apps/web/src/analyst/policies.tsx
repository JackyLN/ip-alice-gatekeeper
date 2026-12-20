'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { ArrowLeft, GitCompare, Plus, Trash2 } from 'lucide-react'
import { useState } from 'react'
import type { FormEvent } from 'react'
import {
  acceptedSubmissionSchema,
  backendZod,
  paginated,
  policyComparisonSchema,
  policyListItemSchema,
  policySummarySchema,
  policyVersionResponseSchema,
  uuidSchema,
} from '@gatekeeper/contracts'
import { api, searchString, time, useApi } from './client'
import { modeLabel } from './postings'
import type { Mode } from './postings'
import {
  Badge,
  Confirm,
  Empty,
  ErrorNotice,
  Pagination,
  QueryState,
  Title,
} from './ui'

const policyList = paginated(policyListItemSchema)
const versions = paginated(policySummarySchema)
type Version = backendZod.infer<typeof policyVersionResponseSchema>
type Props = {
  path: string[]
  query: Record<string, string>
  editor: boolean
  publisher: boolean
  mode: Mode
}

export function Policies({ path, query, editor, publisher, mode }: Props) {
  const [slug, version, action] = path
  if (!slug) return <PolicyList query={query} />
  if (!version)
    return <PolicyVersions slug={slug} editor={editor} query={query} />
  if (version === 'compare') return <Comparison slug={slug} query={query} />
  if (version === 'new')
    return editor ? (
      <NewDraft slug={slug} />
    ) : (
      <Empty title="Editor access required" />
    )
  return (
    <VersionPage
      slug={slug}
      version={version}
      editor={editor}
      publisher={publisher}
      mode={mode}
      action={action}
    />
  )
}

function PolicyList({ query }: { query: Record<string, string> }) {
  const list = useApi(
    `policies?${searchString({ after: query.after })}`,
    policyList,
  )
  return (
    <>
      <Title
        title="Policies"
        description="Manage recruitment policy versions and publication."
      />
      <section className="panel">
        <QueryState state={list}>
          {({ items, next }) => (
            <>
              {items.length ? (
                <div className="table-scroll">
                  <table>
                    <thead>
                      <tr>
                        <th>Policy</th>
                        <th>Publication</th>
                      </tr>
                    </thead>
                    <tbody>
                      {items.map(({ id, slug, activeVersionId }) => (
                        <tr key={id}>
                          <th>
                            <Link
                              className="text-link"
                              href={`/workspace/policies/${slug}`}
                            >
                              {slug
                                .split('-')
                                .map(
                                  (word) =>
                                    word[0]?.toUpperCase() + word.slice(1),
                                )
                                .join(' ')}
                            </Link>
                          </th>
                          <td>
                            {activeVersionId ? (
                              <Link
                                href={`/workspace/policies/${slug}/active`}
                                className="text-link"
                              >
                                View active version
                              </Link>
                            ) : (
                              'No published version'
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <Empty title="No policies available" />
              )}
              <Pagination
                base="/workspace/policies"
                query={query}
                next={next}
              />
            </>
          )}
        </QueryState>
      </section>
    </>
  )
}

function PolicyVersions({
  slug,
  editor,
  query,
}: {
  slug: string
  editor: boolean
  query: Record<string, string>
}) {
  const base = `/workspace/policies/${slug}`
  const list = useApi(
    `policies/${slug}/versions?${searchString({ after: query.after })}`,
    versions,
  )
  const active = useApi(
    `policies/${slug}/versions/active`,
    policyVersionResponseSchema,
  )
  return (
    <>
      <Link className="back-link" href="/workspace/policies">
        <ArrowLeft size={16} /> Policies
      </Link>
      <Title
        title="Policy versions"
        description={active.data?.title}
        actions={
          <>
            <Link className="button" href={`${base}/compare`}>
              <GitCompare size={16} /> Compare versions
            </Link>
            {editor && (
              <Link className="button primary" href={`${base}/new`}>
                <Plus size={16} /> Create draft
              </Link>
            )}
          </>
        }
      />
      <section className="panel">
        <QueryState state={list}>
          {({ items, next }) => (
            <>
              {items.length ? (
                <div
                  className="table-scroll"
                  tabIndex={0}
                  role="region"
                  aria-label="Policy versions"
                >
                  <table className="policy-versions-table">
                    <thead>
                      <tr>
                        <th>Version and title</th>
                        <th>State</th>
                        <th>Published by</th>
                        <th>Published</th>
                      </tr>
                    </thead>
                    <tbody>
                      {items.map((version) => (
                        <tr key={version.id}>
                          <th>
                            <Link
                              className="text-link"
                              href={`${base}/${version.version}`}
                            >
                              {version.version}
                            </Link>
                            <small>{version.title}</small>
                          </th>
                          <td>
                            <Badge
                              value={
                                version.id === active.data?.id
                                  ? 'ACTIVE'
                                  : version.state
                              }
                            />
                          </td>
                          <td>{version.publishedBy ?? '—'}</td>
                          <td>{time(version.publishedAt)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <Empty title="No policy versions" />
              )}
              <Pagination base={base} query={query} next={next} />
            </>
          )}
        </QueryState>
      </section>
    </>
  )
}
function NewDraft({ slug }: { slug: string }) {
  const source = useApi(
    `policies/${slug}/versions/active`,
    policyVersionResponseSchema,
  )
  return (
    <>
      <Link className="back-link" href={`/workspace/policies/${slug}`}>
        <ArrowLeft size={16} /> Policy versions
      </Link>
      <Title
        title="Create policy draft"
        description="Start with the active policy and edit the sections that need to change."
      />
      <QueryState state={source}>
        {(active) => <DraftEditor slug={slug} initial={active} create />}
      </QueryState>
    </>
  )
}

function VersionPage({
  slug,
  version,
  editor,
  publisher,
  mode,
  action,
}: {
  slug: string
  version: string
  editor: boolean
  publisher: boolean
  mode: Mode
  action?: string
}) {
  const result = useApi(
    `policies/${slug}/versions/${version}`,
    policyVersionResponseSchema,
  )
  const active = useApi(
    `policies/${slug}/versions/active`,
    policyVersionResponseSchema,
  )
  const [publishing, setPublishing] = useState(false)
  const base = `/workspace/policies/${slug}`
  return (
    <>
      <Link className="back-link" href={base}>
        <ArrowLeft size={16} /> Policy versions
      </Link>
      <QueryState state={result}>
        {(data) => (
          <>
            <Title
              title={action === 'edit' ? 'Edit policy draft' : data.title}
              description={`Version ${data.version}`}
              actions={
                <>
                  <Badge
                    value={data.id === active.data?.id ? 'ACTIVE' : data.state}
                  />
                  {editor && data.state === 'DRAFT' && action !== 'edit' && (
                    <Link
                      className="button"
                      href={`${base}/${data.version}/edit`}
                    >
                      Edit draft
                    </Link>
                  )}
                  {publisher && data.state === 'DRAFT' && action !== 'edit' && (
                    <button
                      className="button primary"
                      onClick={() => setPublishing(true)}
                    >
                      Publish version
                    </button>
                  )}
                  {publisher && data.state === 'PUBLISHED' && (
                    <Link
                      className="button primary"
                      href={`${base}/${data.version}/backfill`}
                    >
                      Start backfill
                    </Link>
                  )}
                </>
              }
            />
            {action === 'edit' ? (
              editor && data.state === 'DRAFT' ? (
                <DraftEditor slug={slug} initial={data} />
              ) : (
                <Empty title="This version is read-only" />
              )
            ) : action === 'backfill' ? (
              publisher && data.state === 'PUBLISHED' ? (
                <Backfill version={data} mode={mode} />
              ) : (
                <Empty title="A published version and publisher access are required" />
              )
            ) : (
              <PolicyContent data={data} />
            )}
            {publishing && (
              <Confirm
                title={`Publish ${data.version}?`}
                action="Publish version"
                onClose={() => setPublishing(false)}
                onConfirm={async () => {
                  await api(
                    `policies/${slug}/versions/${data.version}/publish`,
                    policyVersionResponseSchema,
                    {
                      method: 'POST',
                      body: JSON.stringify({
                        draftRevision: data.draftRevision,
                      }),
                    },
                  )
                  result.retry()
                  active.retry()
                }}
              >
                <p>
                  This version becomes active for new requests. Existing jobs
                  and decisions keep their original policy snapshots.
                </p>
                {active.data && (
                  <Link
                    className="text-link"
                    href={`${base}/compare?${searchString({ from: active.data.version, to: data.version })}`}
                  >
                    Compare with {active.data.version} before publishing
                  </Link>
                )}
              </Confirm>
            )}
          </>
        )}
      </QueryState>
    </>
  )
}

function PolicyContent({ data }: { data: Version }) {
  return (
    <div className="policy-content">
      <section className="panel">
        <header className="panel-header">
          <h2>Policy sections</h2>
          <p>{data.description}</p>
        </header>
        {data.sections.map((section) => (
          <section className="source-field" key={section.key} id={section.key}>
            <h2>
              {section.key} · {section.title}
            </h2>
            <p className="source-text">{section.rule}</p>
            {data.outputRules.reviewOnlySections.includes(section.key) && (
              <small className="muted">Review-only section</small>
            )}
          </section>
        ))}
      </section>
      <section className="panel">
        <header className="panel-header">
          <h2>Exceptions</h2>
        </header>
        {data.exceptions.length ? (
          <ul className="exception-list">
            {data.exceptions.map((value, index) => (
              <li key={index}>{value}</li>
            ))}
          </ul>
        ) : (
          <Empty title="No exceptions defined" />
        )}
        {data.contentHash && (
          <div className="panel-body">
            <details>
              <summary>Publication details</summary>
              <dl className="metadata-grid">
                <div>
                  <dt>Published</dt>
                  <dd>{time(data.publishedAt)}</dd>
                </div>
                <div>
                  <dt>Publisher</dt>
                  <dd>{data.publishedBy ?? 'Initial seed'}</dd>
                </div>
                <div>
                  <dt>Snapshot hash</dt>
                  <dd className="break-all">{data.contentHash}</dd>
                </div>
              </dl>
            </details>
          </div>
        )}
      </section>
    </div>
  )
}

function DraftEditor({
  slug,
  initial,
  create,
}: {
  slug: string
  initial: Version
  create?: boolean
}) {
  const router = useRouter()
  const [sections, setSections] = useState(
    initial.sections.map((section, index) => ({
      ...section,
      id: index,
      review: initial.outputRules.reviewOnlySections.includes(section.key),
    })),
  )
  const [nextId, setNextId] = useState(sections.length)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<Error>()
  function update(
    id: number,
    field: 'key' | 'title' | 'rule' | 'review',
    value: string | boolean,
  ) {
    setSections((previous) =>
      previous.map((entry) =>
        entry.id === id ? { ...entry, [field]: value } : entry,
      ),
    )
  }
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setBusy(true)
    setError(undefined)
    const form = new FormData(event.currentTarget)
    try {
      const result = await api(
        `policies/${slug}/versions${create ? '' : `/${initial.version}`}`,
        policyVersionResponseSchema,
        {
          method: create ? 'POST' : 'PATCH',
          body: JSON.stringify({
            ...(create
              ? { version: form.get('version') }
              : { draftRevision: initial.draftRevision }),
            title: form.get('title'),
            description: form.get('description'),
            exceptions: String(form.get('exceptions'))
              .split('\n')
              .map((line) => line.trim())
              .filter(Boolean),
            sections: sections.map(({ key, title, rule }) => ({
              key,
              title,
              rule,
            })),
            outputRules: {
              reviewOnlySections: sections
                .filter(({ review }) => review)
                .map(({ key }) => key),
            },
          }),
        },
      )
      router.push(`/workspace/policies/${slug}/${result.version}`)
    } catch (problem) {
      setError(problem as Error)
    } finally {
      setBusy(false)
    }
  }
  return (
    <form className="stack" onSubmit={save}>
      {error && <ErrorNotice error={error} />}
      <section className="panel panel-body editor-form">
        <h2>Version details</h2>
        {create && (
          <label>
            Version name
            <input
              name="version"
              required
              maxLength={64}
              placeholder="e.g. v2"
            />
          </label>
        )}
        <label>
          Policy title
          <input
            name="title"
            required
            maxLength={250}
            defaultValue={initial.title}
          />
        </label>
        <label>
          Policy description
          <textarea
            name="description"
            rows={3}
            required
            maxLength={4000}
            defaultValue={initial.description}
          />
        </label>
        <label>
          Exceptions, one per line
          <textarea
            name="exceptions"
            rows={4}
            defaultValue={initial.exceptions.join('\n')}
          />
        </label>
      </section>
      <section className="panel">
        <header className="panel-header between">
          <h2>Policy sections</h2>
          <button
            type="button"
            className="button"
            disabled={sections.length >= 100}
            onClick={() => {
              setSections([
                ...sections,
                { id: nextId, key: '', title: '', rule: '', review: false },
              ])
              setNextId(nextId + 1)
            }}
          >
            <Plus size={16} /> Add section
          </button>
        </header>
        {sections.map((section, index) => (
          <fieldset key={section.id} className="source-field editor-form">
            <legend className="sr-only">Section {index + 1}</legend>
            <div className="form-grid section-heading">
              <label>
                Section ID
                <input
                  required
                  value={section.key}
                  maxLength={64}
                  onChange={(event) =>
                    update(section.id, 'key', event.target.value)
                  }
                />
              </label>
              <label>
                Section title
                <input
                  required
                  value={section.title}
                  maxLength={250}
                  onChange={(event) =>
                    update(section.id, 'title', event.target.value)
                  }
                />
              </label>
              <button
                type="button"
                className="icon-button"
                disabled={sections.length === 1}
                aria-label={`Remove section ${index + 1}`}
                onClick={() =>
                  setSections(sections.filter(({ id }) => id !== section.id))
                }
              >
                <Trash2 size={17} />
              </button>
            </div>
            <label>
              Rule
              <textarea
                rows={3}
                maxLength={4000}
                required
                value={section.rule}
                onChange={(event) =>
                  update(section.id, 'rule', event.target.value)
                }
              />
            </label>
            <label className="check-label">
              <input
                type="checkbox"
                checked={section.review}
                onChange={(event) =>
                  update(section.id, 'review', event.target.checked)
                }
              />{' '}
              Review-only section
            </label>
          </fieldset>
        ))}
      </section>
      <div className="actions">
        <button className="button primary" disabled={busy}>
          {busy ? 'Saving…' : 'Save draft'}
        </button>
        <Link
          className="button"
          href={`/workspace/policies/${slug}${create ? '' : `/${initial.version}`}`}
        >
          Cancel
        </Link>
      </div>
    </form>
  )
}

function Comparison({
  slug,
  query,
}: {
  slug: string
  query: Record<string, string>
}) {
  const router = useRouter()
  const base = `/workspace/policies/${slug}`
  const list = useApi(`policies/${slug}/versions?limit=100`, versions)
  const result = useApi(
    query.from && query.to
      ? `policies/${slug}/compare?${searchString({ from: query.from, to: query.to })}`
      : null,
    policyComparisonSchema,
  )
  return (
    <>
      <Link className="back-link" href={base}>
        <ArrowLeft size={16} /> Policy versions
      </Link>
      <Title title="Compare policy versions" />
      <section className="panel">
        <QueryState state={list}>
          {({ items }) => (
            <form
              key={`${query.from}:${query.to}`}
              className="filters"
              onSubmit={(event) => {
                event.preventDefault()
                const form = new FormData(event.currentTarget)
                router.push(
                  `${base}/compare?${searchString({ from: String(form.get('from')), to: String(form.get('to')) })}`,
                )
              }}
            >
              <label>
                From
                <select name="from" required defaultValue={query.from ?? ''}>
                  <option value="">Select version</option>
                  {items.map((item) => (
                    <option key={item.id}>{item.version}</option>
                  ))}
                </select>
              </label>
              <label>
                To
                <select name="to" required defaultValue={query.to ?? ''}>
                  <option value="">Select version</option>
                  {items.map((item) => (
                    <option key={item.id}>{item.version}</option>
                  ))}
                </select>
              </label>
              <button className="button primary">Compare</button>
            </form>
          )}
        </QueryState>
        {query.from && query.to && (
          <QueryState state={result}>
            {({ from, to }) => {
              const keys = [
                ...new Set(
                  [...from.sections, ...to.sections].map(({ key }) => key),
                ),
              ]
              const changes = keys.map((key) => {
                const left = from.sections.find(
                  (section) => section.key === key,
                )
                const right = to.sections.find((section) => section.key === key)
                const leftReview =
                  from.outputRules.reviewOnlySections.includes(key)
                const rightReview =
                  to.outputRules.reviewOnlySections.includes(key)
                const change = !left
                  ? 'ADDED'
                  : !right
                    ? 'REMOVED'
                    : left.title !== right.title ||
                        left.rule !== right.rule ||
                        leftReview !== rightReview
                      ? 'CHANGED'
                      : 'UNCHANGED'
                return { key, left, right, leftReview, rightReview, change }
              })
              const changed = changes.filter(
                ({ change }) => change !== 'UNCHANGED',
              ).length
              const ordered = changes.toSorted(
                (a, b) =>
                  Number(a.change === 'UNCHANGED') -
                  Number(b.change === 'UNCHANGED'),
              )
              return (
                <>
                  <p className="panel-body muted">
                    {changed} of {changes.length} sections changed. Review the
                    exceptions below.
                  </p>
                  <div
                    className="table-scroll"
                    tabIndex={0}
                    role="region"
                    aria-label="Policy section changes"
                  >
                    <table className="comparison-table">
                      <thead>
                        <tr>
                          <th>Change</th>
                          <th>{from.version}</th>
                          <th>{to.version}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {ordered.map(
                          ({
                            key,
                            left,
                            right,
                            leftReview,
                            rightReview,
                            change,
                          }) => {
                            return (
                              <tr key={key}>
                                <th>
                                  <strong>{key}</strong>
                                  <small>
                                    <Badge value={change} />
                                  </small>
                                </th>
                                {[
                                  { section: left, review: leftReview },
                                  { section: right, review: rightReview },
                                ].map(({ section, review }, index) => (
                                  <td key={index}>
                                    {section ? (
                                      <>
                                        <strong>{section.title}</strong>
                                        <p>{section.rule}</p>
                                        {review && <small>Review-only</small>}
                                      </>
                                    ) : (
                                      '—'
                                    )}
                                  </td>
                                ))}
                              </tr>
                            )
                          },
                        )}
                        <tr>
                          <th>Exceptions</th>
                          <td>{from.exceptions.join('\n') || '—'}</td>
                          <td>{to.exceptions.join('\n') || '—'}</td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                </>
              )
            }}
          </QueryState>
        )}
      </section>
    </>
  )
}
function Backfill({ version, mode }: { version: Version; mode: Mode }) {
  const router = useRouter()
  const [draft, setDraft] = useState<{
    key: string
    postingIds: string[]
    reason: string
  }>()
  const [error, setError] = useState<Error>()
  function review(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const postingIds = String(form.get('ids'))
      .trim()
      .split(/[\s,]+/u)
    if (
      postingIds.length > 100 ||
      new Set(postingIds).size !== postingIds.length ||
      postingIds.some((id) => !uuidSchema.safeParse(id).success)
    ) {
      setError(new Error('Enter between 1 and 100 distinct posting UUIDs.'))
      return
    }
    setError(undefined)
    setDraft({
      postingIds,
      reason: String(form.get('reason')).trim(),
      key: crypto.randomUUID(),
    })
  }
  return (
    <section className="panel panel-body">
      <h2>Reclassify under {version.version}</h2>
      <p className="muted">
        Select up to 100 postings by their Gatekeeper IDs. Find each ID in the
        posting’s URL.
      </p>
      <form className="editor-form" onSubmit={review}>
        {error && <ErrorNotice error={error} />}
        <label>
          Posting IDs
          <textarea
            name="ids"
            required
            rows={5}
            maxLength={4000}
            placeholder="One UUID per line"
          />
        </label>
        <label>
          Reason
          <input name="reason" required maxLength={240} />
        </label>
        <div>
          <button className="button primary" disabled={!mode}>
            Review backfill
          </button>
        </div>
      </form>
      {draft && (
        <Confirm
          title="Confirm policy backfill"
          action="Start backfill"
          onClose={() => setDraft(undefined)}
          onConfirm={async () => {
            const receipt = await api('backfills', acceptedSubmissionSchema, {
              method: 'POST',
              body: JSON.stringify({
                ...draft,
                expectedMode: mode,
                policyVersionId: version.id,
              }),
            })
            router.push(`/workspace/processing/submission/${receipt.id}`)
          }}
        >
          <p>
            {draft.postingIds.length} postings · policy {version.version} ·{' '}
            {modeLabel(mode)}
          </p>
          <p>
            Previous decisions stay in history.
            {mode === 'live' && ' This backfill may incur inference charges.'}
          </p>
        </Confirm>
      )}
    </section>
  )
}
