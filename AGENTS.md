# AGENTS.md

Conventions for anyone, human or coding agent, changing this repository. `README.md` explains what the project does; this file explains how to change it without breaking its guarantees.

## What this is

An httpbin-style HTTP testing service on Cloudflare Workers. A TypeScript Worker (`src/`) answers the API; a static web UI (`public/`) is served by Workers Static Assets without invoking the Worker. There is no build step for the UI and no runtime dependency. The project is developed and deployed with the [Cloudflare CLI](https://developers.cloudflare.com/cf/) (`cf`), which builds the Worker with Wrangler's bundler.

## Commands

| Command              | Use it                                                                                  |
| -------------------- | --------------------------------------------------------------------------------------- |
| `npm run dev`        | `cf dev`: local server on <http://localhost:8787>                                       |
| `npm run check`      | Before every commit: generated types, type-check, lint, formatting, tests               |
| `npm test`           | Tests only (Vitest inside the Workers runtime)                                          |
| `npm run lint`       | oxlint, type-aware. Fails on warnings. Needs the generated types (`npm run cf-typegen`) |
| `npm run format`     | Prettier. `format:check` reports without writing                                        |
| `npm run smoke`      | Every endpoint example against a running server; `HTTPBIN` picks it                     |
| `npm run typecheck`  | Generate the types, then type-check `src/`, `test/` and the config files                |
| `npm run cf-typegen` | `cf workers types`: writes `.cloudflare/types/index.d.ts` from `cloudflare.config.ts`   |
| `npm run deploy`     | `cf deploy`. Only when asked to deploy                                                  |

Requires Node.js 22.23, 24.22 or 26.12, or a later release of the same line: the versions `cf` supports.

## Configuration and the cf CLI

- **`cloudflare.config.ts` configures the Worker:** name, entrypoint, compatibility date and flags, bindings, observability, `workersDev` and `previewUrls`. See <https://developers.cloudflare.com/cf/projects/cloudflare-config/>. Binding types are inferred from it, and importing the entrypoint with `with { type: 'cf-worker' }` types the Worker's exports too.
- **`wrangler.config.ts` holds the build settings** of Wrangler's bundler: `assetsDirectory` and `uploadSourceMaps`. Its format is experimental. The Vitest plugin reads only `cloudflare.config.ts`, so `vitest.config.ts` passes `assetsDirectory` on itself.
- **There is no Wrangler configuration file.** Do not add `wrangler.jsonc`, `wrangler.json` or `wrangler.toml`: `cf` ignores them, and Wrangler commands that need one have a `cf` equivalent (see <https://developers.cloudflare.com/cf/wrangler/reference/>).
- **Use `cf` for Cloudflare tasks**, through `npx cf` so the project's pinned version runs. To find a command, describe the task with `cf cli search "<task>"`, inspect the match with `cf schema <command>` or `--help`, and preview changes with `--dry-run`. `cf docs search "<question>"` searches the documentation. Keep searches generic: no account IDs, domains, email addresses or tokens. See <https://developers.cloudflare.com/cf/agents/>.
- **`.cloudflare/` is generated and git-ignored:** types, Build Output (`.cloudflare/output/v1/`) and local state.

## Rules that keep the project coherent

1. **The route table is the single source of truth.** An endpoint is one entry in a `RouteGroup` under `src/routes/`. That entry feeds the router, `GET /endpoints`, the 404 help and the web UI. Never list endpoints by hand in the UI or the Worker.
2. **Keep `README.md` current in the same change.** Update the endpoint table, usage examples, limits and behaviour notes whenever they change. `test/docs.test.ts` fails when the endpoint table or the quoted limits drift from the code. Usage examples must be runnable as written: run them against `npm run dev` before committing.
3. **Limits live in `src/lib/limits.ts`.** The Worker, `GET /endpoints`, the web page and the README all quote them, and tests compare all four. Change the number there, then update the README text and the defaults in `public/index.html`.
4. **Errors are thrown, not built.** Throw `HttpError(status, message, headers?, details?)` from a handler. `src/index.ts` turns it into JSON and logs anything unexpected. Never return a stack trace or internal message to the client.
5. **No endpoint without a test.** Cover the happy path and the failure the endpoint exists to demonstrate.

## Workers best practices

Follow <https://developers.cloudflare.com/workers/best-practices/workers-best-practices/>. The points that matter most here:

- **No request state at module scope.** Isolates are reused across requests. Module scope holds only immutable data (the compiled router, constants). Pass everything else through `RouteContext`.
- **No floating promises.** `await` it, `return` it, or pass it to `ctx.waitUntil()`. Streaming responses use the pull-based `timedStream` helper instead of a detached writer loop. `npm run lint` fails on a floating or misused promise.
- **Do not buffer what you can stream, and bound what you must buffer.** Request bodies are read through `readBody()`, which enforces `LIMITS.bodyBytes`.
- **Bindings, not REST calls.** Assets are read through `env.ASSETS`.
- **`Env` is generated.** Never hand-write it. `npm run cf-typegen` (`cf workers types`) writes it, with the Workers runtime types, to `.cloudflare/types/index.d.ts`; `npm run typecheck`, `cf dev` and `cf build` regenerate it. The file is not committed, so a dependency update never leaves it stale.
- **Web Crypto for anything secret-like.** Compare credentials with `safeEqual()` (`crypto.subtle.timingSafeEqual` over hashes), never `===`.
- **Digest auth keeps MD5.** RFC 7616 specifies it, and clients under test expect it. CodeQL reports it as `js/insufficient-password-hash`: dismiss such an alert as "won't fix" (or "used in tests") with that reason. Do not swap the algorithm to quiet the scanner, since any fast hash of a password-named value is flagged and the endpoint would stop interoperating.
- **Structured logs.** `console.error(JSON.stringify({ message, ... }))`, so entries are searchable in Workers Logs.
- **Configuration.** Keep `compatibilityDate` recent, keep `nodejs_compat`, `uploadSourceMaps` and `observability` on, and keep secrets out of `cloudflare.config.ts` and the repository. Declare a secret the Worker reads as `bindings.secret()`, and upload its value with `cf deploy --secrets-file <path>` or `cf workers secrets update`.
- **Pre-compressed bodies** need `encodeBody: 'manual'`. Do not re-wrap such a Response (`new Response(body, response)` drops the option); mutate its headers instead, as `applyCommonHeaders` does.

Cloudflare's products change quickly. Check the current documentation before relying on memory: any docs page is available as Markdown by appending `index.md` to its URL, and <https://developers.cloudflare.com/workers/llms.txt> indexes them.

## Running behind Cloudflare

- **`/cdn-cgi/` belongs to Cloudflare.** On a deployed Worker, Cloudflare answers every `/cdn-cgi/*` request itself, so `src/routes/cloudflare.ts` only runs locally and in tests. Do not build features that depend on the Worker seeing those paths.
- **Cloudflare adds request headers and cookies.** `src/lib/cloudflare.ts` defines which ones. They are echoed by default and removed when the client passes `?show_env=0`. Bot Management signals (`cf-bot-score` and the others in `NEVER_ECHOED`) are never echoed. Route every echo of request headers through `requestHeaders()` so the switch works everywhere.
- **URLs arrive normalized** (repeated slashes merged, possibly more depending on zone settings). Do not write logic or tests that depend on receiving a non-normalized path.
- **The UI's Content Security Policy is strict** (`public/_headers`): same-origin scripts and styles only. No inline `<script>`, `<style>`, `style=""` or `on*=""` attributes, and no third-party assets. `test/assets.test.ts` enforces this. `_headers` applies to static assets only; Worker responses set their headers in `src/lib/cors.ts`.

References: [HTTP headers](https://developers.cloudflare.com/fundamentals/reference/http-headers/), [cookies](https://developers.cloudflare.com/fundamentals/reference/policies-compliances/cloudflare-cookies/), [CSP](https://developers.cloudflare.com/fundamentals/reference/policies-compliances/content-security-policies/), [connection limits](https://developers.cloudflare.com/fundamentals/reference/connection-limits/), [error responses](https://developers.cloudflare.com/fundamentals/reference/error-responses/), [URL normalization](https://developers.cloudflare.com/rules/normalization/), [`/cdn-cgi/`](https://developers.cloudflare.com/fundamentals/reference/cdn-cgi-endpoint/).

## Local development and debugging

- **Local Explorer** is built into the dev server (`npm run dev`) at <http://localhost:8787/cdn-cgi/local/explorer>. It shows the logs and traces of every local request, which is the fastest way to see why one failed. Its API, described by an OpenAPI document at `/cdn-cgi/local/explorer/api`, exposes the same data to scripts and agents; for example `POST /cdn-cgi/local/explorer/api/local/observability/query` runs read-only SQL over captured traces and logs. See <https://developers.cloudflare.com/workers/local-development/local-explorer/>.
- **Breakpoints:** `.vscode/launch.json` has launch and attach configurations for `cf dev`, which runs `wrangler dev` with its inspector on port 9229.
- **Arguments for the dev server** go after `--`, for example `npx cf dev -- --port 8788`. `cf dev` passes them to `wrangler dev`.
- **Local differences:** there is no Cloudflare edge in front of `cf dev`, so Cloudflare-added headers are mostly absent, `CF-Connecting-IP` may be missing (`origin` falls back to `unknown`), and `/cdn-cgi/trace` comes from the Worker fallback.

## Testing

Tests run in `workerd` through `@cloudflare/vitest-plugin`, with the real `cloudflare.config.ts` (`config: true`) and the assets directory from `wrangler.config.ts`. See <https://developers.cloudflare.com/workers/testing/vitest-integration/>.

- Use `call()` from `test/helpers.ts` by default. It goes through `exports.default.fetch`, the entry point Cloudflare invokes, and does not follow redirects.
- Use `direct()` only when the fetch path would hide what you are testing. It returns the Response exactly as the handler built it, which is how the compression tests prove the bytes are really encoded.
- Storage is isolated per test file and files run concurrently. This Worker is stateless, so tests need no setup or ordering; keep it that way.
- The plugin injects `nodejs_compat` whether or not the config has it, so no test notices the flag going missing. `node:buffer`, `node:crypto` and `node:zlib` are used at runtime. With a `compatibility_date` of 2026-08-04 or later, as here, Workers turn Node.js compatibility on by default and the flag is redundant. The config keeps it anyway, as Cloudflare's best practices recommend.
- Assert on behaviour a client can observe (status, headers, body), with realistic inputs: malformed headers, oversized bodies, repeated keys, percent-encoding.
- `npm run smoke` (`scripts/smoke.mjs`) is not part of the suite. It sends every endpoint's catalogue example to a running server over HTTP. It reads the route table from `GET /endpoints`, so never list endpoints in it.

## Web UI

- Plain HTML, CSS and native ES modules. No framework, bundler or CDN.
- Colours are declared once in `public/css/theme.css` as `light-dark(<light>, <dark>)`. Add or change tokens there; do not hard-code colours in `app.css`. Check both themes.
- All sizes are in `rem`. The root size steps up on very wide screens, so the layout scales to 4K. Verify changes at phone (375px), tablet (768px), desktop (1440px) and 4K (3840px) widths, with no horizontal scrolling.
- Text from the network is inserted with `textContent` through `el()` in `public/js/dom.js`. Never use `innerHTML` with response data.
- The request builder only talks to its own origin, and a shared link (`/#GET:/path`) only fills in the form. Keep both properties: nothing may be sent just because a page was opened.
- External links open in a new tab with `rel="noopener noreferrer"`.

## Continuous integration

Workflows live in `.github/workflows/`. `README.md` describes what each one checks.

- **`npm run check` and CI run the same checks.** Add a check to both or to neither. CI adds only what needs a runner: the Node.js version matrix, the build, dry-run deploy and startup profile, the smoke test against `cf dev`, and the security scans.
- **CI needs no secrets and no Cloudflare account.** Use commands that work without credentials, such as `cf build`, `cf deploy --prebuilt --dry-run` and `cf workers check`, so pull requests from forks are checked in full. Only the security audit uses secrets, and it reads them from the `security-audit` environment.
- **Pin every action to a full commit SHA**, with its version in a comment: `uses: owner/action@<sha> # v1.2.3`. Dependabot updates both.
- **Branches are short-lived.** GitHub deletes a pull request's branch when it merges. Delete a local branch after its pull request merges too: squash merges leave its commits off `main`, so `git branch -d` refuses, and `-D` is safe once the branch tip equals the merged pull request's head.
- **Least privilege.** Workflows default to `contents: read`, and a job asks for more only for what it does, such as `security-events: write` to upload results. Check out with `persist-credentials: false`, and install with `npm ci --ignore-scripts`.
- **No new tools without need.** Use what the runner image already provides (OpenSSL, tar, curl, jq) or what `npm ci` installs. Every added tool is another supply-chain dependency. When a job needs one, take it from the runner's Ubuntu archive (as the audit does with ripgrep) or pin it by checksum and verify before use (as the audit does with OpenCode). Never install with lifecycle scripts enabled.
- **Outsiders cannot start workflows.** Only people with write access can start or re-run one, and runs from outside contributors' pull requests wait for a maintainer's approval. Keep it that way: never add `pull_request_target`, `issue_comment`, `repository_dispatch` or `workflow_run` triggers.
- **Never put untrusted input in a `run:` script** (pull request titles, branch names, comment bodies). Pass it through `env:` instead. zizmor flags it.
- **Models go through Cloudflare AI Gateway only.** No provider API key is stored in GitHub: the audit holds a Cloudflare API token, and third-party models are paid with Unified Billing. The audit calls the AI Gateway REST API through OpenCode's bundled OpenAI-compatible SDK, so OpenCode installs nothing at runtime; keep it on a bundled SDK and npm offline. Name models as the REST API does (`@cf/...`, `anthropic/...`, `openai/...`), and declare each one in `opencode.json`.
- **The security audit runs only on trusted code.** Never trigger it, or any job that gives an agent a token, on `pull_request`: code in a pull request from a fork could instruct the agent. Keep it manual or scheduled, on `main`. Its permissions live in `.github/security-audit/opencode.json`, deny by default: widen them only for something the skill cannot work without. Keep its limits: the gateway's spend limit, the agent `steps`, and the timeouts. Keep its requests tagged `app: security-audit` (spend limits filter on it) and out of the gateway's logs (`collectLog: false`). Start it with `gh workflow run security-audit.yml --ref main`. `README.md` lists its inputs and schedule. A run that ends without `.security-audit/REPORT.md` must fail: a green run with no report audited nothing. Choose its default model for agentic tool use, not price: gpt-oss-120b treated the skill as a script to run and wrote nothing.
- **Audit findings stay private.** Never post them to issues, pull request comments or logs, and keep the agent's output and event log out of the workflow log. The only exception is OpenCode's error when it stops before running any tool, so before it has read the repository. They leave the run only as the short-lived `security-audit` artifact, encrypted with OpenSSL CMS to `SECURITY_AUDIT_RECIPIENT_CERT`. Never upload the plain report. Confirmed findings become draft private security advisories.
- **GitHub Actions never deploy.** A deployment connected to Workers Builds, as the Deploy button sets up, deploys every push to `main`, so merging a pull request is the deploy: merge only when its checks pass. Its deploy command must be `npx cf deploy`. Otherwise deploy with `npm run deploy` after `npx cf auth login`, and only when asked.

## Commits, pull requests and privacy

- Write plain, descriptive commit messages and pull request descriptions about the change itself. Do not add tool, assistant or co-author attribution lines.
- This repository is public. Never commit account IDs, zone IDs, API tokens, email addresses, real client IP addresses, or the hostnames of private deployments. Use `example.com` and the documentation ranges (`203.0.113.0/24`, `2001:db8::/32`) in examples and tests.
- `cloudflare.config.ts` carries no account-specific domains, routes or IDs, and no `accountId`: custom domains are attached in the dashboard, and `cf deploy` leaves them alone while the file lists no `domains`. It keeps `workersDev` and `previewUrls` set to `false` on purpose, so the Worker is reachable only through custom domains.
- Keep the disclaimer in `README.md` and the short version in the page footer intact.
