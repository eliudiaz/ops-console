import type { IacRun, McpTool, RunListItem } from "@/server/types";

async function parse<T>(response: Response): Promise<T> {
  const payload = (await response.json()) as T & { error?: string };
  if (!response.ok) {
    throw new Error(payload.error ?? `Request failed (${response.status})`);
  }
  return payload;
}

export async function fetchRuns(params: { status?: string; cloud?: string; q?: string }) {
  const search = new URLSearchParams();
  if (params.status) search.set("status", params.status);
  if (params.cloud) search.set("cloud", params.cloud);
  if (params.q) search.set("q", params.q);
  const response = await fetch(`/api/runs?${search.toString()}`);
  return parse<{
    runs: RunListItem[];
    counts: { total: number; awaitingApproval: number; active: number; failed: number };
  }>(response);
}

export async function fetchRun(id: string) {
  const response = await fetch(`/api/runs/${id}`);
  return parse<{ run: IacRun }>(response);
}

export async function approveRun(id: string, comment?: string) {
  const response = await fetch(`/api/runs/${id}/approve`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ comment }),
  });
  return parse<{ run: IacRun }>(response);
}

export async function rejectRun(id: string, reason: string) {
  const response = await fetch(`/api/runs/${id}/reject`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ reason }),
  });
  return parse<{ run: IacRun }>(response);
}

export async function fetchMcpTools() {
  const response = await fetch("/api/mcp/tools");
  return parse<{ provider: string; tools: McpTool[] }>(response);
}

export async function resetDemo() {
  const response = await fetch("/api/demo/reset", { method: "POST" });
  return parse<{ ok: boolean }>(response);
}
