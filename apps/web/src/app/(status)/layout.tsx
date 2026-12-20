import Link from 'next/link'
import { Activity, BookOpen, ShieldCheck } from 'lucide-react'

export const metadata = { title: 'System status | Gatekeeper' }

export default function StatusLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <div className="shell">
      <aside className="sidebar">
        <Link href="/" className="brand">
          <span className="brand-icon">
            <ShieldCheck size={22} aria-hidden="true" />
          </span>
          <span>
            Gatekeeper<small>Trust &amp; Safety</small>
          </span>
        </Link>
        <nav aria-label="Primary navigation">
          <Link href="/" aria-current="page" className="nav-link">
            <Activity size={18} aria-hidden="true" /> System status
          </Link>
          <Link href="/docs" className="nav-link">
            <BookOpen size={18} aria-hidden="true" /> Documentation
          </Link>
          <Link href="/workspace" className="nav-link">
            Analyst workspace
          </Link>
        </nav>
      </aside>
      <div className="workspace">
        <header className="topbar">
          <nav aria-label="Breadcrumb">
            <span>Workspace</span>
            <span aria-hidden="true">/</span>
            <span aria-current="page">System status</span>
          </nav>
        </header>
        <main id="main" tabIndex={-1}>
          {children}
        </main>
      </div>
    </div>
  )
}
