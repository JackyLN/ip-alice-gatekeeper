import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { ArrowUpRight, ShieldCheck } from 'lucide-react'
import Markdown from 'react-markdown'
import remarkGfm from 'remark-gfm'

const guides = [
  { slug: '', title: 'Project overview', file: 'overview.md' },
  { slug: 'try-it', title: 'Try the demo', file: 'try-it.md' },
  { slug: 'architecture', title: 'Architecture', file: 'architecture.md' },
  { slug: 'results', title: 'Evaluation results', file: 'results.md' },
  { slug: 'local-setup', title: 'Run locally', file: 'local-setup.md' },
  { slug: 'api', title: 'API reference', file: 'api.md' },
] as const

type Route = { params: Promise<{ slug?: string[] }> }

function lookup(slug: string[] = []) {
  return guides.find((page) => page.slug === slug.join('/')) ?? notFound()
}

function href(slug: string) {
  return slug ? `/docs/${slug}` : '/docs'
}

export const dynamicParams = false

export function generateStaticParams() {
  return guides.map(({ slug }) => ({ slug: slug ? [slug] : [] }))
}

export async function generateMetadata({ params }: Route) {
  const guide = lookup((await params).slug)
  return { title: `${guide.title} | Gatekeeper Documentation` }
}

export default async function PublicDocs({ params }: Route) {
  const guide = lookup((await params).slug)
  const markdown = await readFile(
    join(process.cwd(), 'docs-content', guide.file),
    'utf8',
  )

  return (
    <div className="public-docs">
      <header className="public-docs-header">
        <Link href="/docs" className="public-docs-brand">
          <span className="brand-icon">
            <ShieldCheck size={20} aria-hidden="true" />
          </span>
          Gatekeeper
        </Link>
        <nav aria-label="Gatekeeper">
          <Link href="/">System status</Link>
          <Link href="/workspace">
            Analyst workspace <ArrowUpRight size={15} aria-hidden="true" />
          </Link>
        </nav>
      </header>
      <div className="public-docs-grid">
        <aside className="public-docs-sidebar">
          <nav aria-label="Documentation pages">
            {guides.map((item) => (
              <Link
                key={item.slug}
                href={href(item.slug)}
                aria-current={guide === item ? 'page' : undefined}
              >
                {item.title}
              </Link>
            ))}
          </nav>
        </aside>
        <main id="main" tabIndex={-1} className="public-docs-main">
          <article className="public-docs-article">
            <Markdown
              skipHtml
              remarkPlugins={[remarkGfm]}
              components={{
                table: ({ children }) => (
                  <div
                    className="table-scroll"
                    tabIndex={0}
                    role="region"
                    aria-label="Documentation table"
                  >
                    <table>{children}</table>
                  </div>
                ),
              }}
            >
              {markdown}
            </Markdown>
          </article>
        </main>
      </div>
    </div>
  )
}
