import type { Metadata } from 'next'
import Link from 'next/link'
import { Activity, ShieldCheck } from 'lucide-react'
import '@fontsource-variable/inter'
import './globals.css'

export const metadata: Metadata = {
  title: 'System status | Gatekeeper',
  description: 'Gatekeeper Trust & Safety workspace',
}

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>
        <a className="skip-link" href="#main">
          Skip to main content
        </a>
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
      </body>
    </html>
  )
}
