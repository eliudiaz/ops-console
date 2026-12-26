import { getMcpClientWithFallback } from "./mcp";
import type { ChatStreamEvent, McpToolResult } from "./types";

export type ChatMessage = {
  role: "user" | "assistant";
  content: string;
};

type PlannedCall = {
  tool: string;
  arguments: Record<string, unknown>;
};

function planTools(question: string): PlannedCall[] {
  const q = question.toLowerCase();
  const runMatch = question.match(/run-[a-z0-9-]+/i);
  const calls: PlannedCall[] = [];

  if (runMatch) {
    calls.push({ tool: "get_run_status", arguments: { runId: runMatch[0] } });
    calls.push({ tool: "list_policy_findings", arguments: { runId: runMatch[0] } });
  }
  if (/(approval|approve|waiting|pending)/.test(q)) {
    calls.push({ tool: "search_iac_runs", arguments: { status: "awaiting_approval" } });
  }
  if (/(fail|failed|policy|checkov|opa|finding)/.test(q)) {
    calls.push({ tool: "list_policy_findings", arguments: {} });
    calls.push({ tool: "search_iac_runs", arguments: { status: "failed" } });
  }
  if (/(slo|burn|error budget|latency)/.test(q)) {
    calls.push({ tool: "get_slo_burn", arguments: {} });
  }
  if (/(incident|outage|sev-)/.test(q)) {
    calls.push({ tool: "list_open_incidents", arguments: {} });
  }
  if (/(stack|inventory|aks|gke|eks)/.test(q)) {
    calls.push({ tool: "get_stack_inventory", arguments: {} });
  }
  if (/(freeze|calendar|window|change)/.test(q)) {
    calls.push({ tool: "query_change_calendar", arguments: {} });
  }
  if (/(runbook|docs|how do i|approval gate)/.test(q)) {
    calls.push({ tool: "search_ops_docs", arguments: { query: question } });
  }
  if (/(azure|gcp|aws)/.test(q) && !calls.some((call) => call.tool === "search_iac_runs")) {
    const cloud = q.includes("azure") ? "azure" : q.includes("gcp") ? "gcp" : "aws";
    calls.push({ tool: "search_iac_runs", arguments: { cloud } });
  }
  if (calls.length === 0) {
    calls.push({ tool: "search_iac_runs", arguments: { query: question } });
    calls.push({ tool: "search_ops_docs", arguments: { query: question } });
  }

  const seen = new Set<string>();
  return calls.filter((call) => {
    const key = `${call.tool}:${JSON.stringify(call.arguments)}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function summarize(question: string, results: McpToolResult[]): string {
  const lines: string[] = [
    `Here is what the ops context shows for “${question.trim()}”.`,
  ];

  for (const result of results) {
    if (!result.ok) {
      lines.push(`${result.tool} failed: ${JSON.stringify(result.content)}`);
      continue;
    }
    if (result.tool === "search_iac_runs" && Array.isArray(result.content)) {
      const runs = result.content as Array<{ id: string; title: string; status: string; cloud: string }>;
      if (runs.length === 0) {
        lines.push("No matching IaC runs were found.");
      } else {
        lines.push(
          `Found ${runs.length} run${runs.length === 1 ? "" : "s"}: ${runs
            .slice(0, 5)
            .map((run) => `${run.id} (${run.cloud}, ${run.status})`)
            .join("; ")}.`,
        );
      }
    } else if (result.tool === "get_run_status" && result.content && typeof result.content === "object") {
      const run = result.content as { id: string; status: string; currentStep: string; summary: string };
      lines.push(`${run.id} is ${run.status} at ${run.currentStep}. ${run.summary}`);
    } else if (result.tool === "list_policy_findings") {
      lines.push(`Policy findings: ${JSON.stringify(result.content).slice(0, 420)}`);
    } else if (result.tool === "get_slo_burn" && Array.isArray(result.content)) {
      const slos = result.content as Array<{ service: string; status: string; burn1h: number }>;
      lines.push(
        `SLO burn: ${slos.map((item) => `${item.service} ${item.status} (1h burn ${item.burn1h})`).join("; ")}.`,
      );
    } else if (result.tool === "list_open_incidents" && Array.isArray(result.content)) {
      const incidents = result.content as Array<{ id: string; title: string; severity: string }>;
      lines.push(
        `Open incidents: ${incidents.map((item) => `${item.id} ${item.severity} ${item.title}`).join("; ")}.`,
      );
    } else if (result.tool === "get_stack_inventory" && Array.isArray(result.content)) {
      const stacks = result.content as Array<{ stack: string; cloud: string }>;
      lines.push(`Stacks: ${stacks.map((item) => `${item.stack} [${item.cloud}]`).join(", ")}.`);
    } else if (result.tool === "query_change_calendar") {
      lines.push(`Change calendar: ${JSON.stringify(result.content)}`);
    } else if (result.tool === "search_ops_docs" && Array.isArray(result.content)) {
      const docs = result.content as Array<{ title: string; body: string }>;
      if (docs[0]) lines.push(`${docs[0].title}: ${docs[0].body}`);
      else lines.push("No matching runbooks were found.");
    }
  }

  lines.push("This answer used the local MCP provider with synthetic demo data.");
  return lines.join(" ");
}

async function sleep(ms: number) {
  if (ms <= 0) return;
  await new Promise((resolve) => setTimeout(resolve, ms));
}

export async function* streamOpsChat(messages: ChatMessage[]): AsyncGenerator<ChatStreamEvent> {
  const lastUser = [...messages].reverse().find((message) => message.role === "user");
  const question = lastUser?.content.trim() ?? "";
  if (!question) {
    yield { type: "error", message: "Ask a question about runs, policy, SLOs, or incidents." };
    return;
  }
  if (question.length > 2_000) {
    yield { type: "error", message: "Question is too long." };
    return;
  }

  const delay = Number(process.env.CHAT_STREAM_DELAY_MS ?? "18");
  const client = await getMcpClientWithFallback();
  yield {
    type: "status",
    message:
      client.provider === "mock"
        ? "Using the local MCP mock provider."
        : "Connected to the configured MCP gateway.",
  };

  const planned = planTools(question);
  const results: McpToolResult[] = [];
  for (const call of planned) {
    yield { type: "tool_start", tool: call.tool, arguments: call.arguments };
    await sleep(delay * 4);
    const result = await client.callTool(call.tool, call.arguments);
    results.push(result);
    yield { type: "tool_result", result };
  }

  const answer = summarize(question, results);
  const tokens = answer.split(/(\s+)/);
  for (const token of tokens) {
    yield { type: "token", text: token };
    await sleep(delay);
  }
  yield { type: "done", provider: client.provider };
}
