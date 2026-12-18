'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import { ChevronRight, ListPlus, Search } from 'lucide-react'
import {
  acceptedSubmissionSchema,
  labels,
  paginated,
  policyListItemSchema,
  policySummarySchema,
  policyVersionResponseSchema,
  postingListItemSchema,
  processingStatusSchema,
} from '@gatekeeper/contracts'
import { api, pretty, searchString, time, useApi } from './client'
import { Badge, Confirm, Empty, Pagination, QueryState, Title } from './ui'

const postings = paginated(postingListItemSchema)
const policies = paginated(policyListItemSchema)
const versions = paginated(policySummarySchema)
export type Mode = 'mock' | 'live' | undefined
export const modeLabel = (mode: Mode) =>
  mode === 'mock'
    ? 'Mock inference'
    : mode === 'live'
      ? 'Live inference'
      : 'Execution mode unavailable'
export function usePolicies(selected?: string) {
  const policiesState = useApi('policies', policies)
  const slug = policiesState.data?.items[0]?.slug
  const versionsState = useApi(
    slug ? `policies/${slug}/versions?limit=100` : null,
    versions,
  )
  const version =
    versionsState.data?.items.find((item) => item.id === selected)?.version ??
    'active'
  const snapshot = useApi(
    slug ? `policies/${slug}/versions/${version}` : null,
    policyVersionResponseSchema,
  )
  return { slug, policiesState, versionsState, snapshot }
}

export function ClassifyAction({
  postingIds,
  mode,
  policyVersionId,
  children,
}: {
  postingIds: string[]
  mode: Mode
  policyVersionId?: string
  children: ReactNode
}) {
  const router = useRouter()
  const [key, setKey] = useState<string>()
  const batch = postingIds.length !== 1
  return (
    <>
      <button
        className="button primary"
        disabled={!mode || !postingIds.length || postingIds.length > 100}
        onClick={() => setKey(crypto.randomUUID())}
      >
        <ListPlus size={16} /> {children}
      </button>
      {key && (
        <Confirm
          title={
            batch ? 'Confirm batch classification' : 'Confirm classification'
          }
          action="Submit classification"
          onClose={() => setKey(undefined)}
          onConfirm={async () => {
            const accepted = await api(
              batch
                ? 'classifications/batch'
                : `postings/${postingIds[0]}/classifications`,
              acceptedSubmissionSchema,
              {
                method: 'POST',
                body: JSON.stringify({
                  key,
                  expectedMode: mode,
                  ...(batch && { postingIds }),
                  policyVersionId,
                }),
              },
            )
            router.push(`/workspace/processing/submission/${accepted.id}`)
          }}
        >
          <p>
            {postingIds.length}{' '}
            {postingIds.length === 1 ? 'posting' : 'postings'} ·{' '}
            {modeLabel(mode)}
          </p>
          <p>
            {policyVersionId
              ? 'The selected published policy version will be used.'
              : 'The active published policy will be pinned at submission.'}
            {mode === 'live' && ' This request may incur inference charges.'}
          </p>
        </Confirm>
      )}
    </>
  )
}

export function PostingList({
  query,
  review,
  analyst,
  mode,
}: {
  query: Record<string, string>
  review: boolean
  analyst: boolean
  mode: Mode
}) {
  const router = useRouter()
  const base = review ? '/workspace/review' : '/workspace/postings'
  const [selected, setSelected] = useState<string[]>([])
  const [search, setSearch] = useState(query.q ?? '')
  const [draftPolicyId, setDraftPolicyId] = useState(
    query.policyVersionId ?? '',
  )
  const [draftSection, setDraftSection] = useState(query.section ?? '')
  const { versionsState, snapshot } = usePolicies(draftPolicyId)
  const options = {
    q: query.q,
    label: review ? 'NEEDS_REVIEW' : query.label,
    section: query.section,
    policyVersionId: query.policyVersionId,
    status: query.status,
    sort: query.sort,
    after: query.after,
  }
  const listing = useApi(
    `postings?${searchString({ ...options, limit: '20' })}`,
    postings,
  )
  function filter(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    router.push(
      `${base}?${searchString(Object.fromEntries([...form.entries()].map(([key, value]) => [key, String(value)])))}`,
    )
  }
  const switchOne = (id: string) =>
    setSelected((previous) =>
      previous.includes(id)
        ? previous.filter((item) => item !== id)
        : [...previous, id],
    )
  return (
    <>
      <Title
        title={review ? 'Review Queue' : 'Job Postings'}
        description={
          review
            ? 'Investigate decisions that need an analyst’s judgment.'
            : 'Browse source records and manage classification requests.'
        }
        actions={
          analyst &&
          !review && (
            <>
              <Link className="button" href="/workspace/postings/new">
                Add posting
              </Link>
              <ClassifyAction
                postingIds={selected}
                mode={mode}
                policyVersionId={query.policyVersionId}
              >
                Classify selected
                {selected.length > 0 && ` (${selected.length})`}
              </ClassifyAction>
            </>
          )
        }
      />
      <section className="panel">
        <form className="filters" onSubmit={filter}>
          <label className="search-input">
            Search
            <span>
              <Search size={17} />
              <input
                name="q"
                maxLength={100}
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Title, description or source ID"
              />
            </span>
          </label>
          {!review && (
            <label>
              Decision
              <select name="label" defaultValue={query.label ?? ''}>
                <option value="">All decisions</option>
                {[...labels, 'UNCLASSIFIED'].map((label) => (
                  <option key={label} value={label}>
                    {pretty(label)}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label>
            Processing status
            <select name="status" defaultValue={query.status ?? ''}>
              <option value="">All states</option>
              {processingStatusSchema.options.map((status) => (
                <option key={status} value={status}>
                  {pretty(status)}
                </option>
              ))}
            </select>
          </label>
          <label>
            Policy version
            <select
              name="policyVersionId"
              value={draftPolicyId}
              onChange={(event) => {
                setDraftPolicyId(event.target.value)
                setDraftSection('')
              }}
            >
              <option value="">Active policy</option>
              {versionsState.data?.items
                .filter(({ state }) => state === 'PUBLISHED')
                .map((version) => (
                  <option key={version.id} value={version.id}>
                    {version.version}
                  </option>
                ))}
            </select>
          </label>
          <label>
            Policy section
            <select
              name="section"
              value={draftSection}
              onChange={(event) => setDraftSection(event.target.value)}
            >
              <option value="">All sections</option>
              {snapshot.data?.sections.map((section) => (
                <option key={section.key} value={section.key}>
                  {section.key} {section.title}
                </option>
              ))}
            </select>
          </label>
          <label>
            Sort by posting ID
            <select name="sort" defaultValue={query.sort ?? 'asc'}>
              <option value="asc">Ascending</option>
              <option value="desc">Descending</option>
            </select>
          </label>
          <div className="actions">
            <button className="button">Apply filters</button>
            <Link className="text-link" href={base}>
              Clear
            </Link>
          </div>
        </form>
        <QueryState state={listing}>
          {({ items, next }) => (
            <>
              {items.length ? (
                <div
                  className="table-scroll"
                  tabIndex={0}
                  aria-label="Scrollable posting table"
                >
                  <table className="postings-table">
                    <thead>
                      <tr>
                        {analyst && !review && (
                          <th className="check-col">
                            <input
                              type="checkbox"
                              aria-label="Select all postings on this page"
                              checked={items.every(({ id }) =>
                                selected.includes(id),
                              )}
                              onChange={(event) =>
                                setSelected(
                                  event.target.checked
                                    ? items.map(({ id }) => id)
                                    : [],
                                )
                              }
                            />
                          </th>
                        )}
                        <th scope="col">Posting</th>
                        <th scope="col">Decision</th>
                        {!review ? (
                          <th scope="col">Processing</th>
                        ) : (
                          <th scope="col">Rationale</th>
                        )}
                        <th scope="col">Classified</th>
                        <th scope="col">
                          <span className="sr-only">Open</span>
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {items.map(
                        ({
                          id,
                          source,
                          sourceId,
                          revision,
                          decision,
                          processing,
                        }) => {
                          const href = `/workspace/postings/${id}?${searchString({ from: review ? 'review' : undefined, policyVersionId: query.policyVersionId, decision: query.policyVersionId && decision ? processing?.id : undefined })}`
                          return (
                            <tr key={id}>
                              {analyst && !review && (
                                <td className="check-col">
                                  <input
                                    type="checkbox"
                                    aria-label={`Select ${revision.fields.title}`}
                                    checked={selected.includes(id)}
                                    onChange={() => switchOne(id)}
                                  />
                                </td>
                              )}
                              <th scope="row">
                                <Link href={href}>
                                  {revision.fields.title || 'Untitled posting'}
                                </Link>
                                <small>
                                  {source} · {sourceId}
                                  {revision.fields.location &&
                                    ` · ${revision.fields.location}`}
                                </small>
                              </th>
                              <td>
                                <Badge
                                  value={decision?.label ?? 'UNCLASSIFIED'}
                                />
                                {decision && (
                                  <small>
                                    {decision.policyVersion}
                                    {decision.provider === 'mock' && ' · Mock'}
                                  </small>
                                )}
                              </td>
                              {!review ? (
                                <td>
                                  {processing ? (
                                    <Link
                                      href={`/workspace/processing/job/${processing.id}`}
                                    >
                                      <Badge value={processing.status} />
                                    </Link>
                                  ) : (
                                    '—'
                                  )}
                                </td>
                              ) : (
                                <td className="rationale-preview">
                                  {decision?.rationale}
                                </td>
                              )}
                              <td>{time(decision?.createdAt)}</td>
                              <td>
                                <Link
                                  className="icon-button"
                                  href={href}
                                  aria-label={`Open ${revision.fields.title || 'posting'}`}
                                >
                                  <ChevronRight size={17} />
                                </Link>
                              </td>
                            </tr>
                          )
                        },
                      )}
                    </tbody>
                  </table>
                </div>
              ) : (
                <Empty
                  title={
                    review ? 'No decisions need review' : 'No postings match'
                  }
                >
                  <Link className="text-link" href={base}>
                    Clear filters
                  </Link>
                </Empty>
              )}
              <Pagination base={base} query={options} next={next} />
            </>
          )}
        </QueryState>
      </section>
    </>
  )
}
