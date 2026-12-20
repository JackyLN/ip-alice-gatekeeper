'use client'

import Link from 'next/link'
import { useState } from 'react'
import {
  Activity,
  BookOpen,
  ClipboardList,
  Files,
  LayoutDashboard,
  ListChecks,
  Menu,
  PanelLeftClose,
  Scale,
  ScanEye,
  ChevronDown,
} from 'lucide-react'
import { executionResponseSchema, roleSchema } from '@gatekeeper/contracts'
import type { identitySchema, backendZod } from '@gatekeeper/contracts'
import { Overview } from './overview'
import { PostingList } from './postings'
import { PostingDetail } from './posting-detail'
import { Policies } from './policies'
import { Evaluation } from './evaluation'
import { Processing } from './processing'
import { Documentation } from './documentation'
import { Badge, Brand, Empty, ErrorNotice } from './ui'
import { pretty, useApi } from './client'

type Identity = backendZod.infer<typeof identitySchema>
const groups = [
  {
    title: 'Workspace',
    items: [
      { slug: '', label: 'Overview', icon: LayoutDashboard },
      { slug: 'postings', label: 'Job Postings', icon: Files },
      { slug: 'review', label: 'Review Queue', icon: ScanEye },
      { slug: 'policies', label: 'Policies', icon: Scale },
    ],
  },
  {
    title: 'Analysis and operations',
    items: [
      {
        slug: 'evaluation',
        label: 'Evaluation',
        icon: ListChecks,
        analyst: true,
      },
      { slug: 'processing', label: 'Processing Jobs', icon: ClipboardList },
    ],
  },
  {
    title: 'Resources',
    items: [{ slug: 'documentation', label: 'Documentation', icon: BookOpen }],
  },
] as const
export function Workspace({
  identity,
  path,
  query,
}: {
  identity: Identity
  path: string[]
  query: Record<string, string>
}) {
  const [collapsed, setCollapsed] = useState(false)
  const [mobile, setMobile] = useState(false)
  const [error, setError] = useState<Error>()
  const [section = '', id] = path
  const level = roleSchema.options.indexOf(identity.role)
  const settings = useApi('execution', executionResponseSchema)
  const mode = settings.data?.execution.mode
  const navigation = groups.map(({ title, items }) => ({
    title,
    items: [...items].filter((entry) => !('analyst' in entry) || level >= 1),
  }))
  const active = navigation
    .flatMap(({ items }) => items)
    .find((entry) => entry.slug === section)
  async function logout() {
    try {
      const response = await fetch('/api/session', { method: 'DELETE' })
      if (!response.ok) throw new Error('Sign-out failed. Try again.')
      window.location.replace('/sign-in')
    } catch (problem) {
      setError(
        problem instanceof Error ? problem : new Error('Sign-out failed.'),
      )
    }
  }
  return (
    <div
      className={`analyst-shell${collapsed ? ' rail-collapsed' : ''}${mobile ? ' mobile-open' : ''}`}
    >
      <aside className="analyst-sidebar" id="workspace-nav">
        <Brand />
        <nav aria-label="Primary navigation">
          {navigation.map(({ title, items }) => (
            <div className="nav-group" key={title}>
              <p className="nav-group-title">{title}</p>
              {items.map(({ slug, label, icon: Icon }) => (
                <Link
                  key={slug}
                  href={slug ? `/workspace/${slug}` : '/workspace'}
                  aria-label={label}
                  title={label}
                  aria-current={section === slug ? 'page' : undefined}
                  onClick={() => setMobile(false)}
                >
                  <Icon size={18} aria-hidden="true" />
                  <span>{label}</span>
                </Link>
              ))}
            </div>
          ))}
        </nav>
        <Link href="/" className="rail-footer" title="System status">
          <Activity size={17} />
          <span>System status</span>
        </Link>
      </aside>
      <div className="analyst-workspace">
        <header className="analyst-topbar">
          <div className="topbar-left">
            <button
              className="icon-button desktop-menu"
              aria-controls="workspace-nav"
              aria-expanded={!collapsed}
              aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              onClick={() => setCollapsed(!collapsed)}
            >
              <PanelLeftClose size={19} />
            </button>
            <button
              className="icon-button mobile-menu"
              aria-controls="workspace-nav"
              aria-expanded={mobile}
              aria-label="Toggle navigation"
              onClick={() => setMobile(!mobile)}
            >
              <Menu size={21} />
            </button>
            <nav aria-label="Breadcrumb">
              <Link href="/workspace">Workspace</Link>
              <span aria-hidden="true">/</span>
              <span aria-current="page">
                {active?.label ?? 'Page unavailable'}
              </span>
            </nav>
          </div>
          <div className="session-top">
            {mode && <Badge value={mode === 'mock' ? 'MOCK' : 'LIVE_MODE'} />}
            <details className="session-menu">
              <summary aria-label={`Account menu for ${identity.actor}`}>
                <span className="avatar" aria-hidden="true">
                  {identity.actor.slice(0, 2).toUpperCase()}
                </span>
                <span className="actor-name">{identity.actor}</span>
                <ChevronDown size={14} />
              </summary>
              <div className="session-dropdown">
                <strong>{identity.actor}</strong>
                <small>{pretty(identity.role)}</small>
                <button className="button" onClick={logout}>
                  Sign out
                </button>
              </div>
            </details>
          </div>
        </header>
        <main id="main" tabIndex={-1} className="analyst-main">
          {error && <ErrorNotice error={error} />}
          {section === '' ? (
            <Overview analyst={level >= 1} />
          ) : section === 'postings' && id ? (
            <PostingDetail
              key={id}
              id={id}
              query={query}
              analyst={level >= 1}
              mode={mode}
            />
          ) : section === 'postings' || section === 'review' ? (
            <PostingList
              key={`${section}:${JSON.stringify(query)}`}
              query={query}
              review={section === 'review'}
              analyst={level >= 1}
              mode={mode}
            />
          ) : section === 'policies' ? (
            <Policies
              key={path.join('/')}
              path={path.slice(1)}
              query={query}
              editor={level >= 2}
              publisher={level >= 3}
              mode={mode}
            />
          ) : section === 'evaluation' && level >= 1 ? (
            <Evaluation query={query} />
          ) : section === 'documentation' ? (
            <Documentation />
          ) : section === 'processing' ? (
            <Processing path={path.slice(1)} query={query} />
          ) : (
            <Empty title="Page unavailable">
              <Link href="/workspace">Return to Overview</Link>
            </Empty>
          )}
        </main>
      </div>
    </div>
  )
}
