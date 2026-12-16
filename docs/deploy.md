# Staging deploys

Struct staging runs on Railway in the project `struct`, which has one environment, `staging`, and two services:

- **Postgres**: Railway's Postgres 18 template with a 5 GB volume in EU West. It is reachable only over the private network. There is no TCP proxy, so it has no public address.
- **api**: the `Dockerfile` at the repo root, served at `https://api-staging-df1afbac.up.railway.app`. It has no GitHub source, so commits never deploy on their own.

Staging uses the development instance of the Clerk application `struct`. It holds test data only.

## Deploying

Only merged `main` deploys. From a clean checkout of `origin/main`, with the Railway CLI signed in as Ben:

```sh
scripts/staging.sh deploy
```

The script refuses local changes or any commit other than `origin/main`. It uploads the checkout with `railway up`, waits for the deployment, then checks `/health`, that REST and `POST /import` refuse a missing token, and that `/mcp` answers with the OAuth challenge and discovery metadata for `PUBLIC_URL`. Railway then:

1. builds the image,
2. runs migrations in a separate container (`node server/main.ts migrate`), and stops the deploy if they fail,
3. starts `node server/main.ts serve` and moves traffic over once `GET /health` returns 200,
4. sends SIGTERM to the previous deployment, which has 30 seconds to finish open requests before Railway stops it.

To roll back, check out the earlier `main` commit and run `railway up` with the same flags, or use **Redeploy** on an earlier deployment in the dashboard. Rolling back never reverses a migration.

## Configuration

`scripts/staging.sh configure` applies the api service settings and variables. It is safe to re-run. It needs the Clerk CLI signed in as Ben. It pulls the development keys into a private temporary directory, sends them to Railway over stdin and deletes the directory. Nothing is printed or written to the repository.

| Variable | Value |
| --- | --- |
| `DATABASE_URL` | `${{Postgres.DATABASE_URL}}`, the private connection string |
| `PORT` | `8080`, the port the public domain targets |
| `PUBLIC_URL` | The public origin, without a path. The API receives it as `publicUrl`, which turns on `/mcp`. See [mcp.md](mcp.md). |
| `CLERK_PUBLISHABLE_KEY` | The development publishable key. The token issuer is derived from it. |
| `CLERK_SECRET_KEY` | The development secret key |
| `CLERK_JWT_KEY` | The PEM public key from the issuer's `/.well-known/jwks.json`. Rerun `configure` if Clerk rotates its keys. |
| `CLERK_AUTHORIZED_PARTIES` | Optional. Comma-separated browser origins allowed as `azp` and `Origin`. Unset in staging. |

`server/config.ts` validates these at startup. An invalid or missing variable stops the server and names the variable without printing its value. Migrations need only `DATABASE_URL`.

## Migrations

`server/migrate.ts` applies `server/migrations/*.sql` in name order, records each file in `schema_migrations` and runs everything in one transaction under an advisory lock. A failure applies nothing, and repeated or concurrent runs are safe. `npm run test:db` and `scripts/smoke-image.sh` use the same runner.

- Add a new numbered file for every change. Never edit an applied one.
- Leave out `begin` and `commit`. The runner refuses files that manage their own transaction.
- The previous deployment still serves traffic while migrations run. Keep each migration compatible with the code before it, for example add a nullable column, deploy, then tighten it later.

## Checking the image locally

```sh
bash scripts/smoke-image.sh
```

This builds the real image and runs it against a disposable Postgres on a private Docker network. It checks that migrations apply once and then do nothing, that health, auth rejection, a save, an import, the MCP challenge, discovery and an OAuth tool call all work, that SIGTERM exits cleanly, and that the save survives a restart. It uses a throwaway signing key from `server/fixtures.ts`, never Clerk. CI runs it on every pull request.

The image contains only `package.json`, the lockfile, production packages, `server/` and `src/domain/`. `.dockerignore` keeps tests, `server/fixtures.ts`, `server/local.ts`, `server/seed.sql` and shell scripts out.
