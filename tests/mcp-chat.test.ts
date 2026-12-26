import { beforeEach, describe, expect, it } from "vitest";
import { streamOpsChat } from "@/server/chat";
import { mockMcpClient } from "@/server/mcp";
import { reseed } from "@/server/store";

describe("MCP mock provider and chat", () => {
  beforeEach(async () => {
    await reseed();
  });

  it("exposes the demo tool catalog", async () => {
    const tools = await mockMcpClient.listTools();
    expect(tools.map((tool) => tool.name)).toContain("search_iac_runs");
    expect(tools.map((tool) => tool.name)).toContain("get_slo_burn");
  });

  it("searches waiting runs", async () => {
    const result = await mockMcpClient.callTool("search_iac_runs", {
      status: "awaiting_approval",
    });
    expect(result.ok).toBe(true);
    expect(Array.isArray(result.content)).toBe(true);
    expect((result.content as unknown[]).length).toBeGreaterThanOrEqual(2);
  });

  it("streams tool calls and an answer", async () => {
    const events = [];
    for await (const event of streamOpsChat([
      { role: "user", content: "Which runs are waiting for approval?" },
    ])) {
      events.push(event);
    }
    expect(events.some((event) => event.type === "tool_start")).toBe(true);
    expect(events.some((event) => event.type === "tool_result")).toBe(true);
    const text = events
      .filter((event) => event.type === "token")
      .map((event) => (event.type === "token" ? event.text : ""))
      .join("");
    expect(text.toLowerCase()).toContain("run");
    expect(events.at(-1)?.type).toBe("done");
  });
});
