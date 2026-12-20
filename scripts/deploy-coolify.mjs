/* global fetch, AbortSignal */
import process from 'node:process'
import console from 'node:console'
import { URL } from 'node:url'

import { appendFile } from 'node:fs/promises'
import { setTimeout as sleep } from 'node:timers/promises'

const { env } = process
const revision = /^[0-9a-f]{40}$/u
const publicId = /^[a-zA-Z0-9-]{8,64}$/u
class DeploymentError extends Error {}

const receipt = {
  selected: env.GITHUB_SHA,
  deployment: 'Pending',
  deployed: 'Unverified',
  live: 'Unverified',
}

async function request(url, token, method = 'GET') {
  const response = await fetch(url, {
    method,
    headers: {
      Accept: 'application/json',
      ...(token && { Authorization: `Bearer ${token}` }),
    },
    redirect: 'error',
    cache: 'no-store',
    signal: AbortSignal.timeout(15_000),
  })
  if (!response.ok)
    throw new DeploymentError(`HTTP ${response.status} from ${url.pathname}`)
  return response.json()
}

async function deploy() {
  const origin = new URL(env.COOLIFY_URL ?? '')
  const app = env.COOLIFY_APPLICATION_UUID
  const method = env.COOLIFY_DEPLOY_METHOD
  const token = env.COOLIFY_DEPLOY_TOKEN
  const statusToken = env.COOLIFY_STATUS_TOKEN || token
  if (
    env.GITHUB_REF !== 'refs/heads/main' ||
    !revision.test(receipt.selected ?? '') ||
    origin.protocol !== 'https:' ||
    origin.href !== `${origin.origin}/` ||
    !publicId.test(app ?? '') ||
    !token ||
    !['POST', 'GET'].includes(method)
  )
    throw new DeploymentError(
      'Invalid main revision or Coolify environment configuration',
    )

  const trigger = new URL('/api/v1/deploy', origin)
  trigger.searchParams.set('uuid', app)
  let result
  try {
    result = await request(trigger, token, method)
  } catch {
    throw new DeploymentError(
      'Coolify did not return a usable dispatch receipt. Inspect its deployment queue before retrying.',
    )
  }
  const [deployment] = Array.isArray(result.deployments)
    ? result.deployments
    : []
  if (
    result.deployments?.length !== 1 ||
    deployment?.resource_uuid !== app ||
    !publicId.test(deployment.deployment_uuid ?? '')
  ) {
    throw new DeploymentError(
      'Coolify did not return one deployment ID for Gatekeeper',
    )
  }
  receipt.deployment = deployment.deployment_uuid
  const statusUrl = new URL(`/api/v1/deployments/${receipt.deployment}`, origin)
  const deadline = Date.now() + 17 * 60_000
  let completed = false
  while (Date.now() < deadline) {
    const status = await request(statusUrl, statusToken)
    if (
      status.deployment_uuid !== receipt.deployment ||
      (status.application_uuid && status.application_uuid !== app)
    ) {
      throw new DeploymentError(
        'Coolify returned a deployment with a different identity',
      )
    }
    if (revision.test(status.commit ?? '')) receipt.deployed = status.commit
    if (status.status === 'finished') {
      completed = true
      break
    }
    if (!['queued', 'in_progress'].includes(status.status)) {
      throw new DeploymentError(
        'Coolify reported a failed, cancelled or unknown deployment status',
      )
    }
    await sleep(10_000)
  }
  if (!completed)
    throw new DeploymentError(
      'Coolify deployment did not finish before the deadline',
    )
  if (receipt.deployed !== receipt.selected) {
    throw new DeploymentError(
      'Coolify deployed an unverified or different Git revision',
    )
  }
  const healthUrl = new URL('https://gatekeeper.jackylenghia.com/api/health')
  const readyDeadline = Date.now() + 3 * 60_000
  while (Date.now() < readyDeadline) {
    const health = await request(healthUrl).catch(() => null)
    if (revision.test(health?.revision ?? '')) receipt.live = health.revision
    if (health?.status === 'ready' && health.revision === receipt.selected)
      return
    await sleep(5_000)
  }
  throw new DeploymentError(
    'HTTPS readiness did not confirm the selected revision',
  )
}

let outcome = 'Passed'
try {
  await deploy()
} catch (error) {
  outcome =
    error instanceof DeploymentError
      ? error.message
      : 'Coolify or HTTPS request failed'
  console.error(outcome)
  process.exitCode = 1
} finally {
  const summary = [
    '## Gatekeeper demo deployment',
    '',
    `- Selected revision: ${revision.test(receipt.selected ?? '') ? receipt.selected : 'Invalid'}`,
    `- Coolify deployment: ${receipt.deployment}`,
    `- Coolify checkout revision: ${receipt.deployed}`,
    `- HTTPS revision: ${receipt.live}`,
    `- Result: ${outcome}`,
    '',
  ].join('\n')
  if (env.GITHUB_STEP_SUMMARY)
    await appendFile(env.GITHUB_STEP_SUMMARY, summary)
}
