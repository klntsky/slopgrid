# Development

This guide explains how to set up, run, test, and operate Slopgrid. Product
behavior is defined in [PRODUCT.md](PRODUCT.md), and responsibilities and trust
boundaries are described in [ARCHITECTURE.md](ARCHITECTURE.md).

## Requirements and setup

Use Node.js 22.12 or newer and pnpm 12.4.2. Install OpenSSL for temporary HTTPS
certificates and the Playwright browsers. SQLite uses `better-sqlite3`; systems
without a matching prebuilt binary also need Python and a C/C++ toolchain.

```sh
pnpm install
pnpm exec playwright install chromium firefox
```

Supply nonblank `GITHUB_CLIENT_ID` and `GITHUB_CLIENT_SECRET` through private
configuration before starting the app. Startup fails if either is missing or
blank. Visitors remain anonymous by default and can always choose GitHub
sign-in. OpenRouter connections remain independent. Load development
credentials and provider settings separately from deployed runtime configuration.

## Slopgrid agent skill

Install the browser-usage skill from the public repository:

```sh
npx skills add klntsky/slopgrid --skill slopgrid
```

The skill uses the remote MCP endpoint for grid operations and browser URL
elicitation for authorization. It covers grid creation, cases, chat templates,
judging, output inspection, billing, and publication.

The Skills CLI discovers `skills/slopgrid/SKILL.md` without additional
configuration. Before publishing skill changes, check discovery from the
candidate worktree:

```sh
npx skills add . --list
```

After the skill is available on the repository's default branch, installations
through the public repository contribute to skills.sh indexing. Check search
availability with `npx skills find slopgrid`. Search indexing is external and
may not be immediate. See the [skills.sh listing FAQ](https://skills.sh/docs/faq)
for the installation telemetry requirement.

## Remote MCP access

Configure a remote HTTP MCP server in your client's normal server settings.
Use `https://slopgrid.com/mcp` for the deployed application or the isolated
runtime's origin followed by `/mcp` for local work. No separate Slopgrid CLI
is required.

Use a client supporting MCP protocol `2026-07-28` and URL elicitation.
Complete the client's browser authorization request and review its permissions.
OpenRouter setup is a separate browser interaction, initiated by
`slopgrid_connect_openrouter` or a tool requiring an inference connection.
Choose OpenRouter authorization or enter a provider API key on the setup page.
Never configure an OpenRouter key as the MCP bearer token or put it in a tool
argument.

Each authorized MCP client has its own provider connection. Existing browser
connections are not copied. Browser and MCP access share the approving identity's
grid ownership, but inference credentials remain separate. Use
`slopgrid_connection_status` to inspect the current MCP connection,
`slopgrid_disconnect_openrouter` to disconnect it, and `/mcp/connections`
to manage the browser identity's approved MCP connections.

Inspect the MCP server's tool schemas for the complete grid definition,
including cases, chat histories, reference images, and judging. Keep the
creation request ID and exact setup when retrying a submission whose response
was lost. Read the saved grid before explicitly resuming an uncertain start.
Publication requires a separate confirmation argument. MCP requests have a
30 MiB transport limit. The image-attachment tool accepts files up to 20 MiB,
including the base64 encoding within that request limit. Output reads use
bounded pages with continuation offsets.

The application serves OAuth discovery, client authorization, token exchange,
and revocation alongside the MCP endpoint. OAuth clients use their own access
tokens, not website cookies. Keep the existing application HTTPS origin,
database, and encryption secret configured through the normal runtime setup.
A local provider fixture verifies protocol and browser behavior without proving
compatibility with a live OpenRouter account.

## Explicit-only gstack skills

The `vendor/gstack` submodule pins the [GitHub fork](https://github.com/klntsky/gstack).
Initialize it and install its runtime dependencies with Bun 1.4.2 or newer:

```sh
git submodule update --init vendor/gstack
(cd vendor/gstack && bun install --frozen-lockfile && GSTACK_RENDER_HOSTS=opencode bun run build && bun x playwright install chromium)
node scripts/install-gstack.mjs
```

The installer uses upstream's portable skill renderer and adapts its output for
OMP in the ignored project-local `.omp/skills/` directory. It leaves other skills
alone and sets `disable-model-invocation: true` on every installed gstack skill.
It does not register startup hooks, auto-updates, or a global skill installation.
Restart OMP after installation. Invoke skills explicitly, for example
`/skill:gstack-review`, `/skill:gstack-office-hours`, or `/skill:gstack-qa`.
`/skill:gstack` opens the suite's router.

Update the submodule's pinned revision deliberately and rerun the build and
installer; do not use upstream's setup or auto-upgrade commands for this install.
On hosts that deny Chromium's sandbox, its browser cannot launch by default.
For a trusted isolated local fixture only, the upstream
`GSTACK_CHROMIUM_NO_SANDBOX=1` environment override permits a one-run smoke check.
It disables browser sandboxing; do not enable it globally or use it for
untrusted pages.

## Running a development worktree

```sh
pnpm dev
```

The launcher starts both web and inference processes and prints the application
origin and private engine socket. Use that origin: its worktree-specific
`dev-<path-hash>.localhost` hostname separates browser cookies, and its
OS-assigned loopback port avoids collisions. HMR shares the web listener.
Set `PORT` only when a registered OAuth callback requires a fixed origin, using
an available port for each concurrent worktree.

Keep the worktree's `.data/` database, outputs, and development encryption key
together. Only one development launcher may run in a worktree. Stopping it
stops its processes and removes temporary runtime resources; shutdown may wait
for active provider calls to settle.

Browser storage and service workers belong to an origin, so changing the port
changes that storage origin. Cookies use the hostname rather than the port.
Use separate browser contexts or profiles to compare independent sessions.

## Builds and local tests

```sh
pnpm build
E2E_PORT=0 pnpm test:built
```

`pnpm build` checks TypeScript and builds the production frontend.
`pnpm test` builds first and then runs unit, mock-browser, and real-provider
browser suites. `pnpm test:built` uses the existing build. Unit tests that start
web fixtures also need `dist/index.html`.

For focused runs, select the relevant files:

```sh
pnpm exec tsx --test tests/grid-title.test.ts
E2E_PORT=0 pnpm exec tsx tests/run-e2e.ts --suite mock --reuse-build tests/e2e/grid-slugs.spec.ts
```

The browser runner accepts `mock`, `real`, `github`, or `all` as its suite.
`all` runs mock and real-provider suites. Without `--reuse-build`, it builds
first. Set `E2E_PORT=0` to allocate a port; missing, invalid, or occupied fixed
ports fail. Fixtures own temporary data, sockets, listeners, and child processes,
and clean them up when finished. Manually configured candidate runtimes should
set `FRONTEND_PATH` to that candidate's `dist` directory.

Mock suites use a local provider fixture. Real-provider suites contact
OpenRouter and use its credits. Supply `OPENROUTER_API_KEY`, or create
`slopgrid/test.config.json` under `XDG_CONFIG_HOME` (otherwise `~/.config`)
with `keySource` pointing to an existing private environment file and optional
`keyVariable` naming its key variable. Keep credentials and browser session
files outside tracked source. GitHub credential placeholders suffice for mock
and real-provider suites, while the GitHub suite needs registered credentials.

Direct browser runs make one attempt by default. Deployment validation permits
two retries for real-provider browser tests. Unit and mock tests do not retry.
GitHub Actions is disabled; its workflow file is retained.

## GitHub integration

Copying staging credentials to a demo does not change the OAuth app's registered
callback URL. Keep staging's OAuth registration unchanged.

Register the test origin followed by `/api/auth/github/callback` with GitHub.
Use an available fixed `E2E_PORT` if the registered callback requires one.
Supply real GitHub credentials and the real-provider test key, then run
`pnpm test:e2e:github`. Set `GITHUB_INTERACTIVE=1` for visible login, or set
`GITHUB_BROWSER_STATE` to a private authenticated Playwright storage-state file.

To create that file, run the following in a private directory outside the
repository, sign in, and close the browser:

```sh
umask 077
npx playwright install chromium
npx playwright codegen https://github.com/login --save-storage=github-state.json
```

Recreate the file when the session expires, and keep it private because it
contains authentication cookies.

## Engine control and deployment

`pnpm generation status`, `pnpm generation drain`, and `pnpm generation accept`
address the configured private engine socket. For a development worktree, set
`GENERATION_SOCKET` to the socket printed by its launcher. Drain closes admission
and waits for accepted work; accept restores admission.

Use `./ops/deploy.sh validate [REV]` for committed local candidate validation.
The default revision is HEAD in the invoking application worktree. Select files
with repeated `--unit FILE` and `--browser FILE` arguments. Builds and suites run
locally with isolated data; validation does not deploy a runtime.

The ignored application-root `.env` supplies deployment settings. Staging and
production are explicit targets, and production accepts only the authoritative
remote master tip. The pipeline uploads the locally validated frontend,
rehearses production migrations remotely, and reports the final deployment
status. Use `./ops/deploy.sh demo [REV]` for a Tailscale-served candidate under
your current local account. For configuration, demo prerequisites, deployment
modes, recovery, and data administration, see
[operations development](ops/DEVELOPMENT.md).
