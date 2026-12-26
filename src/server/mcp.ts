import { listHydratedRuns, getHydratedRun } from "./engine";
import type { McpTool, McpToolResult } from "./types";

const TOOLS: McpTool[] = [
  {
    name: "search_iac_runs",
    description: "Search IaC agent runs by status, cloud, stack, or free text.",
    inputSchema: {
      type: "object",
      properties: {
        query: { type: "string" },
        status: { type: "string" },
        cloud: { type: "string" },
      },
    },
  },
  {
    name: "get_run_status",
    description: "Get the current status, step, and approval state of one run.",
    inputSchema: {
      type: "object",
      properties: { runId: { type: "string" } },
      required: ["runId"],
    },
  },
  {
    name: "list_policy_findings",
    description: "List policy findings for a run or across recent runs.",
    inputSchema: {
      type: "object",
      properties: { runId: { type: "string" } },
    },
  },
  {
    name: "get_stack_inventory",
    description: "List demo stacks and the clouds they target.",
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "search_ops_docs",
    description: "Search synthetic runbooks and platform docs.",
    inputSchema: {
      type: "object",
      properties: { query: { type: "string" } },
      required: ["query"],
    },
  },
  {
    name: "get_slo_burn",
    description: "Return demo SLO burn for checkout, payments, and ingress.",
    inputSchema: {
      type: "object",
      properties: { service: { type: "string" } },
    },
  },
  {
    name: "list_open_incidents",
    description: "List open synthetic incidents.",
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "query_change_calendar",
    description: "Show upcoming change windows and freeze periods.",
    inputSchema: { type: "object", properties: {} },
  },
];

const DOCS = [
  {
    id: "rb-approval-gate",
    title: "Human approval gate",
    body: "iac-deepagent pauses after policy review. Approve only when the plan, ticket, and blast radius match the change window.",
  },
  {
    id: "rb-aks-rollout",
    title: "AKS production rollout",
    body: "Apply network, then AKS, then the application stack. Verify ingress 5xx and certificate handshake before closing the ticket.",
  },
  {
    id: "rb-gke-nodepool",
    title: "GKE node pool replacement",
    body: "Canary node pools may be destroyed only with a named ticket. Watch pending pods for 10 minutes after apply.",
  },
  {
    id: "rb-freeze",
    title: "Payments freeze window",
    body: "No IAM or payments-path changes from Friday 16:00 CT through Monday 09:00 CT unless an incident commander waives the freeze.",
  },
];

const SLOS = [
  { service: "checkout-api", slo: "99.9%", burn1h: 0.4, burn6h: 0.7, status: "healthy" },
  { service: "payments-workers", slo: "99.95%", burn1h: 1.8, burn6h: 1.1, status: "watch" },
  { service: "staging-ingress", slo: "99.5%", burn1h: 3.2, burn6h: 2.4, status: "burning" },
];

const INCIDENTS = [
  {
    id: "INC-2204",
    title: "Staging ingress handshake failures",
    severity: "sev-3",
    status: "mitigating",
    service: "staging-ingress",
  },
  {
    id: "INC-2201",
    title: "Payments worker retry storm",
    severity: "sev-2",
    status: "monitoring",
    service: "payments-workers",
  },
];

export type McpClient = {
  provider: "mock" | "gateway";
  listTools(): Promise<McpTool[]>;
  callTool(name: string, args: Record<string, unknown>): Promise<McpToolResult>;
};

function asString(value: unknown): string {
  return typeof value === "string" ? value : "";
}

async function mockCall(name: string, args: Record<string, unknown>): Promise<unknown> {
  switch (name) {
    case "search_iac_runs": {
      const query = asString(args.query).toLowerCase();
      const status = asString(args.status).toLowerCase();
      const cloud = asString(args.cloud).toLowerCase();
      const runs = await listHydratedRuns();
      return runs
        .filter((run) => {
          const haystack = `${run.id} ${run.title} ${run.stacks.join(" ")} ${run.environment}`.toLowerCase();
          if (query && !haystack.includes(query)) return false;
          if (status && run.status !== status) return false;
          if (cloud && run.cloud !== cloud) return false;
          return true;
        })
        .map((run) => ({
          id: run.id,
          title: run.title,
          status: run.status,
          cloud: run.cloud,
          environment: run.environment,
          stacks: run.stacks,
          currentStep: run.currentStep,
          changeTicket: run.changeTicket,
        }));
    }
    case "get_run_status": {
      const runId = asString(args.runId);
      if (!runId) throw new Error("runId is required");
      const run = await getHydratedRun(runId);
      return {
        id: run.id,
        title: run.title,
        status: run.status,
        currentStep: run.currentStep,
        cloud: run.cloud,
        stacks: run.stacks,
        approval: run.approval,
        policy: run.policy,
        summary: run.summary,
      };
    }
    case "list_policy_findings": {
      const runId = asString(args.runId);
      if (runId) {
        const run = await getHydratedRun(runId);
        return { runId, findings: run.findings, policy: run.policy };
      }
      const runs = await listHydratedRuns();
      const detailed = await Promise.all(runs.map((run) => getHydratedRun(run.id)));
      return detailed
        .filter((run) => run.findings.length > 0)
        .map((run) => ({ runId: run.id, findings: run.findings, policy: run.policy }));
    }
    case "get_stack_inventory": {
      const runs = await listHydratedRuns();
      const stacks = new Map<string, { stack: string; cloud: string; environments: Set<string> }>();
      for (const run of runs) {
        for (const stack of run.stacks) {
          const current = stacks.get(stack) ?? {
            stack,
            cloud: run.cloud,
            environments: new Set<string>(),
          };
          current.environments.add(run.environment);
          stacks.set(stack, current);
        }
      }
      return [...stacks.values()].map((item) => ({
        stack: item.stack,
        cloud: item.cloud,
        environments: [...item.environments],
      }));
    }
    case "search_ops_docs": {
      const query = asString(args.query).toLowerCase();
      return DOCS.filter(
        (doc) =>
          doc.title.toLowerCase().includes(query) || doc.body.toLowerCase().includes(query) || query === "",
      );
    }
    case "get_slo_burn": {
      const service = asString(args.service).toLowerCase();
      return service ? SLOS.filter((item) => item.service.includes(service)) : SLOS;
    }
    case "list_open_incidents":
      return INCIDENTS;
    case "query_change_calendar":
      return {
        timezone: "America/Guatemala",
        windows: [
          { ticket: "CHG-4418", title: "AKS checkout rollout", when: "today 15:00-17:00 CT", state: "open" },
          { ticket: "CHG-4421", title: "GKE payments promotion", when: "today 16:00-18:00 CT", state: "open" },
        ],
        freezes: [{ name: "Payments freeze", when: "Fri 16:00 CT → Mon 09:00 CT" }],
      };
    default:
      throw new Error(`Unknown tool: ${name}`);
  }
}

export const mockMcpClient: McpClient = {
  provider: "mock",
  async listTools() {
    return TOOLS;
  },
  async callTool(name, args) {
    try {
      const content = await mockCall(name, args);
      return { tool: name, arguments: args, ok: true, content, provider: "mock" };
    } catch (error) {
      return {
        tool: name,
        arguments: args,
        ok: false,
        content: { error: error instanceof Error ? error.message : "Tool failed" },
        provider: "mock",
      };
    }
  },
};

async function rpc(url: string, token: string, method: string, params?: unknown) {
  const response = await fetch(url, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      accept: "application/json",
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify({ jsonrpc: "2.0", id: crypto.randomUUID(), method, params }),
    signal: AbortSignal.timeout(8_000),
  });
  if (!response.ok) {
    throw new Error(`MCP gateway returned ${response.status}`);
  }
  const payload = (await response.json()) as { result?: unknown; error?: { message?: string } };
  if (payload.error) throw new Error(payload.error.message ?? "MCP gateway error");
  return payload.result;
}

export function createHttpMcpClient(url: string, token: string): McpClient {
  return {
    provider: "gateway",
    async listTools() {
      const result = (await rpc(url, token, "tools/list")) as { tools?: McpTool[] };
      return result.tools ?? [];
    },
    async callTool(name, args) {
      try {
        const content = await rpc(url, token, "tools/call", { name, arguments: args });
        return { tool: name, arguments: args, ok: true, content, provider: "gateway" };
      } catch (error) {
        return {
          tool: name,
          arguments: args,
          ok: false,
          content: { error: error instanceof Error ? error.message : "Gateway tool failed" },
          provider: "gateway",
        };
      }
    },
  };
}

export function getMcpClient(): McpClient {
  const url = process.env.MCP_GATEWAY_URL?.trim() ?? "";
  if (!url) return mockMcpClient;
  return createHttpMcpClient(url, process.env.MCP_GATEWAY_TOKEN?.trim() ?? "");
}

export async function getMcpClientWithFallback(): Promise<McpClient> {
  const client = getMcpClient();
  if (client.provider === "mock") return client;
  try {
    await client.listTools();
    return client;
  } catch {
    return mockMcpClient;
  }
}
