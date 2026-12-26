# Ops Console

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Next.js](https://img.shields.io/badge/Next.js-16-black.svg)](https://nextjs.org/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.9-3178C6.svg)](https://www.typescriptlang.org/)
[![Node](https://img.shields.io/badge/Node-%3E%3D20-339933.svg)](https://nodejs.org/)

Operations console for reviewing AI-driven Infrastructure-as-Code runs modeled on `iac-deepagent`, recording human-in-the-loop Approve / Reject decisions, and querying ops context through a pluggable MCP client aimed at `mcp-enterprise-gateway`.

**Live demo:** [https://ops-console-b493.apps.grok.bot](https://ops-console-b493.apps.grok.bot)  
The demo runs on synthetic sample data until `MCP_GATEWAY_URL` and `MCP_GATEWAY_TOKEN` are configured. A live gateway is optional; the local mock provider is the default.

![Ops Console reference architecture](docs/diagrams/architecture.svg)

## Executive summary

Ops Console is a Next.js App Router application. The browser talks only to same-origin route handlers. Those handlers hydrate seeded run documents, enforce approval-state transitions, persist JSONB records, and stream Ops Chat events. MCP credentials stay on the server.

This MVP models `iac-deepagent` with seeded run documents. There is no live agent RPC. Each run follows `plan → policy_review → human_approval → apply → verify`. Chat uses `mockMcpClient` unless `MCP_GATEWAY_URL` is set and `tools/list` succeeds.

## Problem statement

Long IaC agent runs need an operator surface that is:

- **Inspectable.** Status, stacks, policy findings, and logs are visible without opening a cloud console.
- **Gated.** Apply starts only after a human approves a run in `awaiting_approval`.
- **Explainable.** Chat answers show which MCP tools ran and the structured results.
- **Safe to demo.** The console works with zero cloud credentials.

## UX and safety principles

1. The shell labels the dataset `Sample data`. Run list, run detail, health, and reset payloads include `sampleData: true`.
2. Approve and Reject render only while `status === "awaiting_approval"`.
3. Reject requires a reason of 4–500 characters.
4. The browser never receives `MCP_GATEWAY_TOKEN` or `DATABASE_URL`.
5. If the configured MCP gateway cannot list tools, chat and the tool catalog fall back to the mock provider.
6. Theme preference is local (`ops-console-theme`). It is a display setting, separate from authorization.

## Architecture and numbered flows

The hero diagram uses eight callouts. Each maps to implemented code.

| # | Flow | Implementation |
| --- | --- | --- |
| 1 | Runs Overview loads and polls the run list | `src/app/page.tsx` → `GET /api/runs` every 2s (`src/app/api/runs/route.ts`) |
| 2 | Run Detail polls one run and submits HITL decisions | `src/app/runs/[id]/page.tsx` → `GET /api/runs/[id]`, `POST /api/runs/[id]/approve`, `POST /api/runs/[id]/reject` |
| 3 | Ops Chat loads the tool catalog and streams an answer | `src/app/chat/page.tsx` → `GET /api/mcp/tools`, `POST /api/chat` |
| 4 | Route handlers call domain services | `src/server/engine.ts`, `src/server/chat.ts`, `src/server/store.ts` |
| 5 | Chat uses the sample MCP provider by default | `mockMcpClient` in `src/server/mcp.ts` |
| 6 | Chat can use the live gateway provider | `createHttpMcpClient()` when `MCP_GATEWAY_URL` is set |
| 7 | Run documents persist | `src/lib/db.ts`: Postgres if `DATABASE_URL` is set, otherwise PGlite |
| 8 | Live gateway calls stay server-side | JSON-RPC `tools/list` and `tools/call`; Bearer `MCP_GATEWAY_TOKEN` when the token is set |

### Screens

| Route | File | Behavior |
| --- | --- | --- |
| `/` | `src/app/page.tsx` | Metrics, search, status/cloud filters, run table, **Reset sample data** |
| `/runs/[id]` | `src/app/runs/[id]/page.tsx` | Five-step timeline, logs viewer, policy findings, Approve / Reject |
| `/chat` | `src/app/chat/page.tsx` | Tool catalog, suggested questions, SSE transcript with expandable tool JSON |

Shared UI: `src/app/layout.tsx`, `src/components/app-shell.tsx`, `src/components/providers.tsx`, `src/components/theme-toggle.tsx`, `src/components/status-pill.tsx`. Browser helpers live in `src/lib/api.ts`.

### API handlers

| Method | Path | File | Notes |
| --- | --- | --- | --- |
| `GET` | `/api/health` | `src/app/api/health/route.ts` | `{ ok, service, mcpProvider, sampleData: true }`. `mcpProvider` comes from `getMcpClient()` and does not probe the gateway |
| `GET` | `/api/runs` | `src/app/api/runs/route.ts` | Query `status`, `cloud`, `q`. Unknown filters return 400. Payload includes `sampleData: true` |
| `GET` | `/api/runs/[id]` | `src/app/api/runs/[id]/route.ts` | 404 if the run is missing. Payload includes `sampleData: true` |
| `POST` | `/api/runs/[id]/approve` | `src/app/api/runs/[id]/approve/route.ts` | Optional `comment` ≤ 500; optional `actor` ≤ 80; default actor `ops-console` |
| `POST` | `/api/runs/[id]/reject` | `src/app/api/runs/[id]/reject/route.ts` | Required `reason` 4–500; 400 if invalid; 409 if not waiting |
| `POST` | `/api/chat` | `src/app/api/chat/route.ts` | Zod: 1–40 messages, each `content` ≤ 4000. Response is `text/event-stream` |
| `GET` | `/api/mcp/tools` | `src/app/api/mcp/tools/route.ts` | Uses `getMcpClientWithFallback()`. `sampleData` is true only for the mock provider |
| `POST` | `/api/demo/reset` | `src/app/api/demo/reset/route.ts` | Deletes and reseeds the eight sample runs |

All handlers set `dynamic = "force-dynamic"`.

### Run state machine

Statuses in `src/server/types.ts`: `queued`, `running`, `awaiting_approval`, `applying`, `verifying`, `succeeded`, `failed`, `rejected`.

Steps: `plan`, `policy_review`, `human_approval`, `apply`, `verify`.

`approveRun()` accepts only `awaiting_approval`. It marks `human_approval` succeeded, sets `apply` running, and stores `approvedAt`. Later reads call `hydrateRun()`: after 2.5s the run becomes `verifying`; after 5.0s it becomes `succeeded`. `rejectRun()` marks `human_approval` failed and skips `apply` and `verify`.

Seeded run ids (`src/server/seed.ts`):

- `run-aks-checkout-prod`, `run-gke-payments-prod` — `awaiting_approval`
- `run-eks-observability` — `running` at the `plan` step
- `run-azure-network-hub` — `failed` at `policy_review`
- `run-gcp-iam-bindings` — `rejected`
- `run-aws-rds-replica` — `succeeded`
- `run-aks-staging-hotfix` — `verifying`
- `run-gke-ml-batch` — `queued`

### MCP tools and streaming

Mock tools: `search_iac_runs`, `get_run_status`, `list_policy_findings`, `get_stack_inventory`, `search_ops_docs`, `get_slo_burn`, `list_open_incidents`, `query_change_calendar`.

`streamOpsChat()` emits `status`, `tool_start`, `tool_result`, `token`, `done`, and `error`. The chat planner is keyword-based. `CHAT_STREAM_DELAY_MS` defaults to `18` and is set to `0` in unit tests. The streamed summary currently ends with `This answer used the local MCP provider with synthetic demo data.` even when a gateway client is selected.

Gateway calls POST JSON-RPC 2.0 to `MCP_GATEWAY_URL` with an 8 second timeout. `getMcpClient()` returns the mock client when the URL is empty. `getMcpClientWithFallback()` probes `tools/list` and falls back to mock on failure. The Bearer header is added only when `MCP_GATEWAY_TOKEN` is non-empty.

## HITL and chat lifecycle

![HITL approval and streaming MCP chat lifecycle](docs/diagrams/hitl-approval-flow.svg)

Approve and Reject are alternative operator actions. Both require `awaiting_approval`. After approval, later GETs hydrate `applying → verifying → succeeded` from `approvedAt`.

```mermaid
sequenceDiagram
  actor Operator
  participant UI as React UI
  participant BFF as Next.js BFF
  participant Engine as Run engine
  participant Store as Postgres or PGlite
  participant Chat as Chat orchestrator
  participant MCP as MCP client

  Operator->>UI: Open /runs/:id
  UI->>BFF: GET /api/runs/:id
  BFF->>Engine: getHydratedRun()
  Engine->>Store: read JSONB document
  Engine-->>UI: hydrated run

  Operator->>UI: Approve or Reject
  UI->>BFF: POST /api/runs/:id/approve or /reject
  BFF->>Engine: approveRun() or rejectRun()
  Engine->>Store: persist new status
  UI->>BFF: poll GET /api/runs/:id
  Engine->>Store: hydrate applying to verifying to succeeded

  Operator->>UI: Ask Ops Chat
  UI->>BFF: POST /api/chat
  BFF->>Chat: streamOpsChat()
  Chat->>MCP: getMcpClientWithFallback()
  MCP-->>Chat: tool results
  BFF-->>UI: SSE status, tool_result, token, done
```

## AWS Well-Architected Framework alignment

This is a reference mapping from the implemented MVP to the six pillars. It is a design reading of this repository, scoped to the console itself.

| Pillar | How the console applies it |
| --- | --- |
| Operational Excellence | Seeded runbooks, change tickets, policy summaries, CI (`lint`, `typecheck`, unit tests, build, Playwright), and a resettable demo dataset |
| Security | Server-only secrets, Zod request validation, parameterized SQL, same-origin BFF, HITL gate before simulated apply |
| Reliability | Gateway timeout and mock fallback, approval conflict checks (409), hydration that can resume apply/verify from `approvedAt` |
| Performance Efficiency | TanStack Query polling (2s list, 1s detail), compact list payloads, SSE for chat |
| Cost Optimization | Demo works without cloud credentials; PGlite locally; optional gateway only when configured |
| Sustainability | Single Node process, small Postgres or PGlite footprint, simulated apply/verify with no always-on agent workers in this repo |

**Operational Excellence.** `.github/workflows/ci.yml` and `origin.ci.ts` run the same verification commands used locally. Sample incidents, SLOs, and freeze windows give operators a complete review narrative.

**Security.** `src/lib/db.ts` binds query parameters. Approve/Reject bodies are parsed with Zod. The gateway URL comes from environment configuration.

**Reliability.** `POST /api/demo/reset` restores a known seed. Invalid approval transitions fail closed with 409. Chat stream errors are emitted as SSE `error` events.

**Performance Efficiency.** List endpoints omit logs and findings (`toListItem()`). Detail polling is limited to the open run page.

**Cost Optimization.** The published demo uses sample data. Postgres is used when the host provides `DATABASE_URL`.

**Sustainability.** Apply and verify are time-based hydrations of stored documents, so a portfolio demo holds no cloud capacity.

## Security boundaries, degradation, and failure modes

| Boundary | What crosses it | What stays inside |
| --- | --- | --- |
| Browser → BFF | Same-origin `/api/*` JSON and SSE | `MCP_GATEWAY_TOKEN`, `DATABASE_URL` |
| BFF → MCP gateway | JSON-RPC with optional Bearer token | Browser session, UI state |
| BFF → database | Parameterized SQL | Connection string |
| Operator → run state | Approve comment or reject reason | Apply while the run is outside `awaiting_approval` |

| Failure | Behavior |
| --- | --- |
| `MCP_GATEWAY_URL` unset | Mock provider; health reports `mcpProvider: "mock"` |
| Gateway URL set | Health reports `mcpProvider: "gateway"` from `getMcpClient()` without probing |
| Gateway `tools/list` fails | `getMcpClientWithFallback()` returns the mock client for chat and `/api/mcp/tools` |
| Gateway `tools/call` fails | Tool result `ok: false`; chat continues with the error payload |
| Approve/Reject on a non-waiting run | HTTP 409 |
| Reject reason shorter than 4 characters | HTTP 400 |
| Unknown run id | HTTP 404 |
| Invalid chat payload | HTTP 400 |
| `CURSOR_APP_ID` set and `DATABASE_URL` missing | `src/lib/db.ts` throws outside `next build` |
| Local `DATABASE_URL` unset | PGlite; `.pglite/` in development, in-memory when `NODE_ENV=production` or `PGLITE_MEMORY=1` |

Access control for the live demo is provided by the hosting platform. This repository has no login form.

## Quickstart, environment variables, and verification

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

Verified commands:

```bash
npm run lint
npm run typecheck
npm test
npm run build
npx playwright install --with-deps chromium
npm run test:e2e
```

`npm test` runs Vitest files in `tests/engine.test.ts` and `tests/mcp-chat.test.ts` (8 tests). `npm run test:e2e` runs `e2e/console.spec.ts` (3 Playwright smoke tests): cloud filter on Runs Overview, Approve on `run-aks-checkout-prod` through `succeeded`, and Ops Chat tool results.

| Variable | Required | Purpose |
| --- | --- | --- |
| `DATABASE_URL` | Published Postgres hosts | Postgres connection string. Unset locally uses PGlite |
| `DATABASE_URL_UNPOOLED` | No | Direct URL for `scripts/migrate.mjs` advisory lock |
| `MCP_GATEWAY_URL` | No | JSON-RPC MCP gateway. Unset selects the mock provider |
| `MCP_GATEWAY_TOKEN` | No | Optional Bearer token for the gateway. Server-only |
| `CHAT_STREAM_DELAY_MS` | No | Token/tool delay. Default `18`; tests use `0` |
| `PGLITE_MEMORY` | No | Force in-memory PGlite. Set to `1` by Vitest |
| `CURSOR_APP_ID` | Set by the published host | When present, missing `DATABASE_URL` is a hard error outside build |
| `PORT` | No | Playwright base URL port. Default `3000` |
| `NODE_ENV` | No | Production local fallback uses in-memory PGlite |
| `CI` | No | Playwright retries, GitHub reporter, and no server reuse |

`cursor-app.json` declares `"database": "postgres"`. `npm run build` runs `next build` and then `scripts/migrate.mjs`, which no-ops when `DATABASE_URL` is unset.

## Repository layout

```text
.
├── docs/diagrams/           # architecture.svg, hitl-approval-flow.svg
├── e2e/console.spec.ts      # Playwright smoke tests
├── migrations/001_init.sql  # runs + app_meta
├── public/                  # favicon.svg, og.jpg
├── scripts/migrate.mjs
├── src/app/                 # pages and route handlers
├── src/components/          # shell, theme, status pills, query provider
├── src/lib/                 # db, fetch helpers, formatters
├── src/server/              # engine, seed, store, MCP, chat
├── tests/                   # Vitest domain tests
├── .github/workflows/ci.yml
├── origin.ci.ts
├── cursor-app.json
└── README.md
```

## Author and maintainer

Created and maintained by [Eliú Díaz](https://github.com/eliudiaz) (`@eliudiaz`), Founder & CTO of [D&DD Tech](https://www.dyddtech.com).

<sub>Autor y mantenedor: [Eliú Díaz](https://github.com/eliudiaz), fundador y CTO de D&DD Tech.</sub>

## License

MIT. See [LICENSE](LICENSE).
