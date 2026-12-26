"use client";

import { useQuery } from "@tanstack/react-query";
import { FormEvent, useMemo, useState } from "react";
import { fetchMcpTools } from "@/lib/api";
import type { ChatStreamEvent, McpToolResult } from "@/server/types";

type ChatTurn = {
  role: "user" | "assistant";
  content: string;
  tools: McpToolResult[];
};

export default function ChatPage() {
  const toolsQuery = useQuery({ queryKey: ["mcp-tools"], queryFn: fetchMcpTools });
  const [input, setInput] = useState("");
  const [turns, setTurns] = useState<ChatTurn[]>([]);
  const [pending, setPending] = useState(false);
  const [status, setStatus] = useState<string | null>(null);

  const provider = toolsQuery.data?.provider ?? "mock";

  const suggestions = useMemo(
    () => [
      "Which runs are waiting for approval?",
      "Show policy findings for run-azure-network-hub",
      "What is the SLO burn on payments?",
      "Are we in a freeze window?",
    ],
    [],
  );

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    const question = input.trim();
    if (!question || pending) return;

    const history = [...turns, { role: "user" as const, content: question, tools: [] }];
    setTurns(history);
    setInput("");
    setPending(true);
    setStatus("Connecting to MCP…");

    const assistant: ChatTurn = { role: "assistant", content: "", tools: [] };
    setTurns([...history, assistant]);

    try {
      const response = await fetch("/api/chat", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          messages: history.map((turn) => ({ role: turn.role, content: turn.content })),
        }),
      });
      if (!response.ok || !response.body) {
        throw new Error("Chat request failed");
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const chunks = buffer.split("\n\n");
        buffer = chunks.pop() ?? "";
        for (const chunk of chunks) {
          const line = chunk.replace(/^data: /, "").trim();
          if (!line) continue;
          const event = JSON.parse(line) as ChatStreamEvent;
          if (event.type === "status") setStatus(event.message);
          if (event.type === "tool_result") assistant.tools = [...assistant.tools, event.result];
          if (event.type === "token") assistant.content += event.text;
          if (event.type === "error") assistant.content = event.message;
          setTurns([...history, { ...assistant, tools: [...assistant.tools] }]);
        }
      }
    } catch (error) {
      assistant.content = error instanceof Error ? error.message : "Chat failed";
      setTurns([...history, assistant]);
    } finally {
      setPending(false);
      setStatus(null);
    }
  }

  return (
    <div className="grid gap-4 lg:grid-cols-[0.7fr_1.3fr]">
      <aside className="rounded-xl border border-[var(--line)] bg-[var(--panel)] p-4">
        <h1 className="text-lg font-semibold">Ops Chat</h1>
        <p className="mt-1 text-sm text-[var(--muted)]">
          Ask about runs, policy, SLOs, and change windows. Answers stream from a pluggable MCP client.
        </p>
        <div className="mt-3 text-xs uppercase tracking-wide text-[var(--muted)]">
          Provider: {provider === "mock" ? "local mock" : "gateway"}
        </div>
        <ul className="mt-4 space-y-2">
          {(toolsQuery.data?.tools ?? []).map((tool) => (
            <li key={tool.name} className="rounded-md border border-[var(--line)] p-2">
              <div className="font-mono text-xs">{tool.name}</div>
              <div className="mt-1 text-xs text-[var(--muted)]">{tool.description}</div>
            </li>
          ))}
        </ul>
      </aside>

      <section className="flex min-h-[70vh] flex-col rounded-xl border border-[var(--line)] bg-[var(--panel)]">
        <div className="flex-1 space-y-4 overflow-auto p-4" data-testid="chat-messages">
          {turns.length === 0 ? (
            <div className="space-y-2">
              <p className="text-sm text-[var(--muted)]">Try a question:</p>
              {suggestions.map((suggestion) => (
                <button
                  key={suggestion}
                  type="button"
                  onClick={() => setInput(suggestion)}
                  className="block rounded-md border border-[var(--line)] px-3 py-2 text-left text-sm hover:bg-[var(--panel-2)]"
                >
                  {suggestion}
                </button>
              ))}
            </div>
          ) : (
            turns.map((turn, index) => (
              <article key={`${turn.role}-${index}`} className="space-y-2">
                <div className="text-xs uppercase tracking-wide text-[var(--muted)]">{turn.role}</div>
                {turn.tools.length > 0 ? (
                  <div className="space-y-2">
                    {turn.tools.map((tool, toolIndex) => (
                      <details
                        key={`${tool.tool}-${toolIndex}`}
                        className="rounded-md border border-[var(--line)] bg-[var(--panel-2)] p-2"
                        data-testid="tool-call"
                        open
                      >
                        <summary className="cursor-pointer font-mono text-xs">
                          {tool.tool} · {tool.ok ? "ok" : "error"}
                        </summary>
                        <pre className="mt-2 overflow-auto font-mono text-[11px] text-[var(--muted)]">
                          {JSON.stringify(tool.content, null, 2)}
                        </pre>
                      </details>
                    ))}
                  </div>
                ) : null}
                <p className="whitespace-pre-wrap text-sm leading-6">{turn.content}</p>
              </article>
            ))
          )}
          {status ? <p className="text-xs text-[var(--muted)]">{status}</p> : null}
        </div>
        <form onSubmit={onSubmit} className="border-t border-[var(--line)] p-3">
          <div className="flex gap-2">
            <input
              value={input}
              onChange={(event) => setInput(event.target.value)}
              placeholder="Ask about a run, policy finding, or SLO"
              className="flex-1 rounded-md border border-[var(--line)] bg-[var(--panel-2)] px-3 py-2 text-sm outline-none"
              data-testid="chat-input"
            />
            <button
              type="submit"
              disabled={pending}
              className="rounded-md bg-[var(--accent)] px-4 py-2 text-sm font-medium text-[#06201d] disabled:opacity-60"
              data-testid="chat-send"
            >
              Send
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
