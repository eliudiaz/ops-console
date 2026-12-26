# Ops Console

Operations console for monitoring and approving AI-driven Infrastructure-as-Code runs from [`iac-deepagent`](https://github.com/eliudiaz) and querying enterprise ops context through a pluggable MCP client aimed at [`mcp-enterprise-gateway`](https://github.com/eliudiaz).

The app ships with realistic **synthetic demo data**. It runs immediately with no cloud credentials, API keys, or external MCP gateway.

## Architecture

```text
┌──────────────┐     TanStack Query / SSE      ┌─────────────────────────┐
│  React UI    │ ───────────────────────────► │  Next.js route handlers │
│  Runs        │                              │  /api/runs              │
│  Run detail  │ ◄─────────────────────────── │  /api/runs/:id/approve  │
│  Ops Chat    │                              │  /api/chat (stream)     │
└──────────────┘                              └────────────┬────────────┘
                                                           │
                                              ┌────────────▼────────────┐
                                              │  Run engine + Postgres  │
                                              │  plan → policy_review → │
                                              │  human_approval → apply │
                                              │  → verify               │
                                              └────────────┬────────────┘
                                                           │
                                              ┌────────────▼────────────┐
                                              │  MCP client interface   │
                                              │  mock  |  gateway URL   │
                                              └─────────────────────────┘
```

- **Frontend:** Next.js App Router, React, TypeScript, TanStack Query, Tailwind CSS. Dark/light ops theme.
- **Backend:** Node route handlers for seeded runs, live step hydration, Approve/Reject mutations, and a streaming chat endpoint.
- **State:** Postgres when `DATABASE_URL` is set; otherwise PGlite for local and demo use.
- **MCP:** `MCP_GATEWAY_URL` (optional) talks JSON-RPC to a gateway. If it is unset or unreachable, the rich local mock provider is used.

## Quick Start

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

```bash
npm test          # unit / API-domain tests
npm run build
npm run test:e2e  # Playwright smoke tests
```

Optional environment variables:

| Variable | Purpose |
| --- | --- |
| `DATABASE_URL` | Postgres connection string. Unset uses local PGlite. |
| `MCP_GATEWAY_URL` | Streamable HTTP / JSON-RPC MCP gateway. Unset uses the mock provider. |
| `MCP_GATEWAY_TOKEN` | Optional bearer token for the gateway. |

## Screens

1. **Runs Overview** — filter by status, cloud, and text. Shows stacks, duration, and policy summary.
2. **Run Detail & Approvals** — `plan → policy_review → human_approval → apply → verify` timeline, logs, findings, and working Approve / Reject actions.
3. **Ops Chat** — streaming assistant that shows which MCP tools ran and their structured results.

## Sample data

All runs, policy findings, SLOs, incidents, and runbooks are fictional. Use **Reset sample data** on the Runs screen to restore the seed set.

## Author & Maintainer

Created and maintained by [Eliú Díaz](https://github.com/eliudiaz), Founder & CTO of [D&DD Tech](https://www.dyddtech.com).

<sub>Autor y mantenedor: [Eliú Díaz](https://github.com/eliudiaz), fundador y CTO de D&DD Tech.</sub>

## License

MIT. See [LICENSE](LICENSE).
