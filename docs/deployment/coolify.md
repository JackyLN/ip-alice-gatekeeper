# Gatekeeper Coolify demo

## Release boundary

Use the repository root and `docker-compose.coolify.yml` on branch `main`. Create a dedicated **Gatekeeper** project and **demo** environment, with a single Compose application. Set **instant deployment**, **auto deploy** and **preview deployments** to off. Run GitHub CI after pushes and PRs. A separate manual workflow dispatch is the release trigger.

Coolify's bootstrap credential is read locally from `COOLIFY_TOKEN` or `COOLIFY_API_KEY` in the ignored `.env`. Set `COOLIFY_URL` to the exact HTTPS instance origin. Check `GET /api/v1/version` with the bootstrap credential and inspect the installed version's API contract before provisioning. The GitHub repository was public when inspected. If that changes, prefer an installed GitHub App with read access to this repository, or a repository-specific read-only deploy key. Restrict the selected app to `main`.

## Compose and initialization

- Run web, API, worker, migrations, PostgreSQL 18 and Redis 8. Route only `https://gatekeeper.jackylenghia.com` to the **web** service on port **3000**. Use the server's established Coolify proxy and DNS configuration. Set the domain's A record to the proxy's public IPv4 or a CNAME to the approved upstream. Publish AAAA only if the proxy serves IPv6. Allow HTTPS certificate issuance and traffic over ports 80/443 at the proxy.
- The Compose file has no host port mappings. Private networks connect the API and data plane. Keep Coolify's proxy attachment scoped to web. Confirm the worker, API, Redis and PostgreSQL have no assigned public domains. Named volumes persist PostgreSQL and Redis across rebuilds. The one-shot migration service applies Prisma migrations and idempotently seeds the original policy v1 before API and worker start. The health route checks NestJS readiness, including PostgreSQL and Redis. Coolify must also report successful migration and healthy services.
- Set the runtime-only variables `POSTGRES_PASSWORD`, `REDIS_PASSWORD`, `GATEKEEPER_API_CREDENTIALS`, `GATEKEEPER_WEB_ACCOUNTS`, `GATEKEEPER_SESSION_KEY` and `GATEKEEPER_WEB_ORIGIN=https://gatekeeper.jackylenghia.com`. Use independent random database, Redis and session values. Keep each account's access key distinct from its API bearer token. Store only matching hashes as described in the README. An analyst can exercise ordinary classifications. Grant publisher access only to a designated operator who needs the policy walkthrough.
- The workflow expects Coolify's runtime `SOURCE_COMMIT` to contain the actual checkout revision. Do not configure it as a fixed secret or override. Confirm support on the installed version before first deployment. The health endpoint publishes only readiness and a validated Git SHA.
- Mock execution is the default. The manifest contains no credential values. Do not use the importer for this demo. Build-time API assets already contain the official and development aggregates. After an approved deployment, initialize the two stable synthetic postings and mock v1 decisions using an analyst account. Export the access key securely from a password manager or an interactive hidden prompt.

```sh
export GATEKEEPER_DEMO_ORIGIN=https://gatekeeper.jackylenghia.com
export GATEKEEPER_DEMO_ACTOR=demo-analyst
node scripts/seed-coolify-demo.mjs
```

The seed command requires `GATEKEEPER_DEMO_ACCESS_KEY` in its process environment. It uses authenticated same-origin routes and checks mock mode before writes. Stable source and submission IDs make repeat seeding safe for the same operator. Policy v1 stays active until a publisher explicitly changes it. No private evaluator files are needed at build or startup.

### Enable live Groq inference for reviewers

In the Coolify app's production environment, set `CLASSIFICATION_MODE=live`, `CLASSIFICATION_STRATEGY=groq-only`, `CLASSIFICATION_BUDGET_ID` to a stable ID for the review window, and `CLASSIFICATION_GROQ_CEILING_USD` to the approved shared cap. Store the Groq key as the runtime-only `COOLIFY_REVIEWER_GROQ_API_KEY` variable. The Compose manifest maps it to `GROQ_API_KEY` inside the worker only. The default limits are one concurrent request, six requests per minute and 8,000 tokens per minute. Reuse the same budget ID across deployments in that review window so persisted reservations continue to count against the cap.

Keep provider escalation and fallback disabled. After redeploying, check the **Live inference** badge and follow the README walkthrough with one new synthetic posting. To return to mock mode, set `CLASSIFICATION_MODE=mock`, remove the reviewer key and redeploy.

## GitHub environment configuration

In **Settings → Environments**, create `gatekeeper-demo` and allow deployments from branch `main` only. Add these environment variables and secrets.

| Kind | Name | Value |
| --- | --- | --- |
| Variable | `COOLIFY_URL` | Confirmed HTTPS instance origin |
| Variable | `COOLIFY_APPLICATION_UUID` | Dedicated Gatekeeper application UUID |
| Variable | `COOLIFY_DEPLOY_METHOD` | `GET` or `POST`, as verified against the installed version |
| Secret | `COOLIFY_DEPLOY_TOKEN` | Long-term deploy-only credential |
| Optional secret | `COOLIFY_STATUS_TOKEN` | Dedicated read credential if required to read deployment status |

Create distinct tokens in Coolify's **Keys & Tokens → API tokens** with `deploy` or `read` only. Use resource scoping if supported by the installed release. If access is team-wide, use the narrowest available team and document its reach. Never reuse the bootstrap credential in Actions. Set each secret in the GitHub UI, or with `gh secret set COOLIFY_DEPLOY_TOKEN --env gatekeeper-demo` and the equivalent status command, entering values through the protected prompt. Revoke the temporary bootstrap token after remote setup and verification are complete.

## First deployment after approval

1. Push the approved changes to `main` and wait for **Gatekeeper CI** to pass for that exact SHA.
2. Resolve DNS and confirm there is a single Gatekeeper domain attachment. Back up any existing app data before the release.
3. In **Actions → Deploy Gatekeeper demo → Run workflow**, select `main`. The workflow checks current branch head and the latest push CI result for that SHA. It dispatches only the configured UUID, captures the deployment identifier and waits for success, then verifies the checkout revision and HTTPS readiness revision.
4. If the installed webhook deploys the latest branch head, a push between verification and Coolify's checkout can change the delivered commit. The workflow detects a mismatch and fails even if Coolify's deployment completed. Avoid pushing during the release window. An immutable GHCR image pinned by digest is an optional future release path.
5. Seed the synthetic fixtures and verify authenticated workspace and aggregate reports. An ambiguous dispatch failure requires inspecting the Coolify queue before rerunning.

## Backups and recovery

Schedule private PostgreSQL backups and verify restores. Keep a copy of the application settings and runtime secret references in approved secret storage. Preserve all volumes and use a compatible known-good revision for an application rollback. If migrations are incompatible, restore the pre-release database to an isolated target and switch after verifying data and app compatibility. Check HTTPS readiness, proxy routing, database and queue health after rollback. The checked workflow intentionally does not auto-rollback after a mismatch or partial deployment.

## Local verification

Run `pnpm test:phase3` and `bash scripts/test-coolify-compose.sh`. The latter uses a disposable project, temporary mock credentials and a loopback web override for testing. It checks the deployment manifest for unpublished ports, repeated synthetic initialization across PostgreSQL/Redis restart, authenticated aggregates and release readiness.

## Current bootstrap checkpoint

The API at `https://coolify.whoisvi.cloud` reports Coolify **4.7.13**. The provided key authenticated and created `demo` inside the existing dedicated `gatekeeper-bootstrap` project. Its visible application and service lists were empty. Server, destination and GitHub App enumeration returned HTTP 403. A Coolify administrator can grant temporary discovery access or select the target server and destination directly in the UI, check free capacity and existing domain attachments, and return the undeployed app UUID. The authoritative DNS server and Cloudflare and Google public resolvers now return the A record `187.127.220.131` for `gatekeeper.jackylenghia.com`. The host responds on HTTP with 503 and serves the Traefik default certificate on HTTPS. The intended Coolify server and the app-specific route and certificate still need verification.

For this release, Coolify dispatch uses **POST** `/api/v1/deploy?uuid=<application UUID>`, with a separate read capability for `GET /api/v1/deployments/<deployment UUID>`. Set `COOLIFY_DEPLOY_METHOD=POST`. The selected release's source confirms runtime injection of the checkout SHA through `SOURCE_COMMIT`. The workflow uses the result of the CI run for the exact Git SHA and reports branch drift rather than claiming the webhook pins a commit.

The GitHub `gatekeeper-demo` environment exists with a `main` branch rule. `COOLIFY_URL` and `COOLIFY_DEPLOY_METHOD` have been set. The remaining GitHub configuration is the application UUID and the separate deployment and status credentials. The bootstrap token is absent from GitHub. The deployment manifest and workflow are available on GitHub main.

### Manual app setup if discovery remains restricted

In Coolify, open **Projects → gatekeeper-bootstrap → demo → New resource → Public Repository**. Select the intended server and its destination. Enter `https://github.com/JackyLN/ip-alice-gatekeeper`, branch `main`, base directory `/`, and Docker Compose as the build pack. Set the Compose location to `/docker-compose.coolify.yml` once the approved push makes the file available. Disable automatic and preview deployments in the app settings, leave instant deployment off, and configure only the `web` service domain as `https://gatekeeper.jackylenghia.com:3000` in Coolify's service mapping. The client URL has no explicit port. Save the configuration without selecting Deploy. Send the app UUID and confirm the target domain has no conflicting resources.

### Provisioned application

The team-wide bootstrap key verified the sole reachable Coolify host, its `coolify` Docker destination, and the absence of a conflicting Gatekeeper domain. Gatekeeper was created as an undeployed public-repository Compose application in `gatekeeper-bootstrap → demo` with UUID `gqdrsgh15jjcsyyy87octnl4`. Automatic and preview deployment are disabled. Only web has a configured domain. The six runtime values were saved as runtime-only and provider keys are absent. Demo access keys are held in the ignored, owner-only local file `.env.gatekeeper-demo`.

The GitHub environment now contains the application UUID. CI passed on commit `293855a`. The GitHub environment holds the app-scoped deploy token, which also has read access for polling. Coolify generates an environment entry for `SOURCE_COMMIT` from the Compose reference.

### Local verification result

Frozen install, lint, formatting, types, production build, 80 unit tests, 10 integration tests and seven browser tests passed. The deployment manifest passed a separate mock smoke test with clean migrations, v1, authenticated aggregate parity, two stable synthetic fixtures, private service ports, and persistence across restart. A simulated Coolify dispatch verified application and deployment identities, separate credentials, exact revision acceptance and rejection of drift. The live release path remains pending the first deployment approval.


## First deployment and revision handling

The first Actions dispatch reached Coolify and failed during Compose interpolation because the generated `SOURCE_COMMIT` entry did not provide a value. For the retry, the operator pinned the app checkout and set the runtime `SOURCE_COMMIT` to the same CI-tested SHA `293855aab0a55b501fd26b720b97859df7ee987b`. The workflow and public readiness endpoint independently confirmed that revision. HTTP redirects to HTTPS, the hostname has a trusted Let's Encrypt certificate, and the authenticated seed command created two synthetic v1 mock decisions. [Successful deployment](https://github.com/JackyLN/ip-alice-gatekeeper/actions/runs/50617418929)

Before deploying a newer commit, update both the Coolify app's checkout pin and `SOURCE_COMMIT` to the new successful CI SHA. The app-scoped Actions token can dispatch and read status. Changing the pin and environment requires a separate Coolify write credential. If the pins are stale, the workflow refuses to report success for a different revision.
