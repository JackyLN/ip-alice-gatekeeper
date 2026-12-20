import Link from 'next/link'
import { ArrowUpRight } from 'lucide-react'
import { Title } from './ui'

const repository = 'https://github.com/JackyLN/ip-alice-gatekeeper/blob/main/'

const guides = [
  ['System overview', 'Local setup and analyst workflows.', 'README.md'],
  [
    'Production architecture',
    'AWS topology, scaling assumptions and operational controls.',
    'DESIGN.md',
  ],
  [
    'AI harness',
    'Runtime policy, structured output and exact source evidence.',
    'README.md#run-the-phase-2a-labeling-harness',
  ],
  [
    'API and integration',
    'Authorization, submission, job status and policy endpoints.',
    'docs/api.md',
  ],
  [
    'Evaluation methodology',
    'Dataset separation, scoring and the frozen protocol.',
    'EVALUATION.md',
  ],
  [
    'Evaluation results and limits',
    'Official results, error analysis and independent development evidence.',
    'RESULTS.md',
  ],
  [
    'Policy adaptation demo',
    'Publish a rule and compare the versioned decisions on a synthetic fixture.',
    'README.md#phase-3-backend-and-policy-demo',
  ],
] as const

export function Documentation() {
  return (
    <>
      <Title
        title="Documentation"
        description="Guides maintained with the Gatekeeper repository."
      />
      <div className="documentation-grid">
        {guides.map(([title, description, href]) => (
          <section key={title} className="panel panel-body stack">
            <h2>
              <Link className="text-link" href={repository + href}>
                {title}
                <ArrowUpRight size={15} aria-hidden="true" />
              </Link>
            </h2>
            <p className="muted">{description}</p>
          </section>
        ))}
      </div>
    </>
  )
}
