# Run locally

Use Docker with Compose V2. Mock inference is the default and requires no provider account.

## Start the stack

Clone the repository and enter its root. If you already have a local `.env`, keep it and check that the two database service passwords are configured. For a fresh clone, run:

```sh
git clone https://github.com/JackyLN/ip-alice-gatekeeper.git
cd ip-alice-gatekeeper
(umask 077; set -C; printf 'POSTGRES_PASSWORD=%s\nREDIS_PASSWORD=%s\n' "$(openssl rand -hex 24)" "$(openssl rand -hex 24)" > .env)
docker compose up --build
```

Visit [http://127.0.0.1:3000/](http://127.0.0.1:3000/) for system status and [http://127.0.0.1:3000/docs](http://127.0.0.1:3000/docs) for the guides. Migrations seed policy v1. The initial posting list is empty until you add your own sample.

The analyst workspace requires a locally configured account. Follow the [repository setup for analyst accounts](https://github.com/JackyLN/ip-alice-gatekeeper#analyst-workspace), then use the [synthetic demo walkthrough](/docs/try-it). Run `docker compose down` to stop the stack and retain its named volumes.

## Run the isolated integration suite

With Node and pnpm at the versions specified in the repository, install dependencies and Chromium, then run:

```sh
pnpm install --frozen-lockfile
pnpm build
pnpm exec playwright install chromium
pnpm test:phase3
```

The suite creates temporary accounts and an isolated mock Compose project. It exercises single and batch jobs, exact evidence, and policy publication and backfill with synthetic data.
