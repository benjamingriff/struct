# Remote MCP with Clerk OAuth

Connectors such as claude.ai reach the planner at `<PUBLIC_URL>/mcp` and sign in with Clerk over OAuth. They act for the same Clerk user as the mobile app, so a connector sees exactly the plans that user sees on the phone. There is no personal token or static secret for agents.

## How a connector signs in

1. It sends `POST /mcp` with no token and gets 401 with `WWW-Authenticate: Bearer scope="profile", resource_metadata="<PUBLIC_URL>/.well-known/oauth-protected-resource/mcp"`.
2. It reads that metadata (RFC 9728). `resource` is `<PUBLIC_URL>/mcp` and `authorization_servers` is the Clerk Frontend API URL, which is the `issuer` the API already uses for session tokens.
3. It signs the person in through Clerk with PKCE, asking for `resource=<PUBLIC_URL>/mcp` (RFC 8707) and the `profile` scope.
4. It calls `/mcp` with the access token. The API builds the planner for the token's `sub`, the Clerk user ID that the mobile session carries too.

## What /mcp accepts

`server/oauth.ts` holds the rules and `server/oauth.test.ts` proves them.

| Token | Result |
| --- | --- |
| Clerk OAuth access token, JWT (`typ` `at+jwt`) or opaque (`oat_`), `aud` containing exactly `<PUBLIC_URL>/mcp`, `iss` equal to `issuer` when it is a JWT, `profile` scope, `sub` starting `user_` | Accepted |
| None | 401, bare challenge |
| Mobile session token, JWT template, API key, M2M token, any other audience (including `<PUBLIC_URL>`, a trailing slash or none), another issuer or signing key, expired, revoked, non-user subject | 401, `error="invalid_token"` |
| Valid token without `profile` | 403, `error="insufficient_scope"` |
| Opaque token while Clerk's Backend API is down or refuses the secret key | 500, no challenge, so the connector keeps its token |

The audience check is an exact string match with no URL normalisation. The REST routes accept only mobile session tokens, so a connector token never reaches them. Tool arguments never select an account. An `Origin` header that is not in `authorizedParties` gets 403, as before.

The SDK verifies JWT access tokens offline with `jwtKey`. It does not check `iss` on OAuth tokens, so `verifyConnector` checks it. Clerk's Backend API verifies opaque tokens with the secret key on every request, which binds them to this instance and lets a revoked token stop working at once, but adds a network call per MCP request.

## Editing blocks

`edit_blocks` is the preferred way to change blocks that already exist. It sends only what changed, so an agent can't drop a block or a lock by leaving it out.

```json
{
  "date": "2026-12-01",
  "revision": 3,
  "edits": [
    { "id": "lunch", "end": 765 },
    { "id": "walk", "start": 765, "end": 795 }
  ]
}
```

- Each edit names one block ID from `get_day` and at least one of `title`, `icon`, `start`, `end` or `done`. Use each ID once.
- `end` stays put when only `start` changes, so send both to move a block without changing its length.
- The edits save together or not at all, and only the final schedule has to be valid. Making lunch longer and moving the walk after it works in one call, where two calls would overlap.
- Locks hold. A `fixed` block keeps its start. A `clear` block keeps both times unless it has `unlocked: true`. Clear time can never be completed. The tool rejects both `timing` and `unlocked`.
- An ID that isn't on that day returns `unknown_block`, and a stale revision returns `revision_conflict`. Neither saves anything.

To add, remove or unlock blocks, use `set_day` or `update_day`. To change wake or bed, use `update_day`. Only unlock on request. Use `timing: "flexible"` for a fixed task and `timing: "clear"` with `unlocked: true` to move clear time without converting it to a task. Retained IDs keep their protection when timing is omitted. An unlocked clear interval stays unlocked if a replacement repeats `clear` without the flag.

## Configuration

`plannerApi(sql, config)` takes the same Clerk fields as before plus `publicUrl`, the API's public origin (`PUBLIC_URL`). It must be a bare `https://` origin. Plain `http` is allowed only on loopback, for tests and the local server. Anything else throws when the API is built. Without `publicUrl`, /mcp and the metadata are off and fall through to REST auth.

No new secrets. The existing `secretKey`, `publishableKey`, `jwtKey`, `issuer` and `authorizedParties` cover both token kinds.

## Clerk setup

Use the same Clerk instance as the mobile app, so connector sign-in yields the same user IDs.

- Agents → MCP servers: register exactly `<PUBLIC_URL>/mcp`, or run `clerk agents mcp configure <PUBLIC_URL>/mcp`.
- OAuth applications → Settings: Include Audience on (`aud_claim_enabled`). Without it tokens carry no `aud` and the API refuses them.
- Allow public clients to connect, which publishes client ID metadata document support, so claude.ai can use its published client identity. DCR is optional.
- Require PKCE on.
- Access token format can stay opaque. JWT access tokens also work and avoid the per-request Backend API call, at the cost of revocation lagging until the token expires.
- Default scopes for dynamic clients should include `profile` for clients that ignore the challenge's `scope`.
- Sign-in methods should match the app, so people pick the same login.

Check it with `clerk agents mcp check <PUBLIC_URL>/mcp`, and `curl <issuer>/.well-known/oauth-authorization-server`, which should list `S256` in `code_challenge_methods_supported` and `client_id_metadata_document_supported: true`.

## Connecting claude.ai

Customize → Connectors → Add custom connector, with URL `<PUBLIC_URL>/mcp`. Leave the OAuth client ID empty to use Claude's published identity. Sign in with the same login as the app. The web, desktop and phone apps share the connector.

Smoke checks before adding it:

```sh
curl -i -X POST "$PUBLIC_URL/mcp"                                  # 401 and the challenge above
curl "$PUBLIC_URL/.well-known/oauth-protected-resource/mcp"         # resource is $PUBLIC_URL/mcp
```

## Locally

`npm run api:local` serves with `publicUrl` `http://127.0.0.1:8787` and prints an MCP token per fixture user. It is a JWT access token signed with the run's disposable key for `http://127.0.0.1:8787/mcp`, so no Clerk account is needed.
