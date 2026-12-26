"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useMemo, useState } from "react";
import { StatusPill } from "@/components/status-pill";
import { fetchRuns, resetDemo } from "@/lib/api";
import { cloudLabel, formatDuration, formatRelative } from "@/lib/format";
import { CLOUDS, RUN_STATUSES } from "@/server/types";

export default function RunsPage() {
  const queryClient = useQueryClient();
  const [status, setStatus] = useState("");
  const [cloud, setCloud] = useState("");
  const [q, setQ] = useState("");

  const runsQuery = useQuery({
    queryKey: ["runs", status, cloud, q],
    queryFn: () => fetchRuns({ status, cloud, q }),
    refetchInterval: 2_000,
  });

  const reset = useMutation({
    mutationFn: resetDemo,
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["runs"] });
    },
  });

  const counts = runsQuery.data?.counts;
  const runs = runsQuery.data?.runs ?? [];

  const subtitle = useMemo(() => {
    if (runsQuery.isLoading) return "Loading seeded IaC runs…";
    if (runsQuery.isError) return runsQuery.error.message;
    return `${runs.length} run${runs.length === 1 ? "" : "s"} in view`;
  }, [runs.length, runsQuery.error, runsQuery.isError, runsQuery.isLoading]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">IaC agent runs</h1>
          <p className="mt-1 text-sm text-[var(--muted)]">
            Live view of iac-deepagent deployments across Azure, GCP, and AWS. {subtitle}
          </p>
        </div>
        <button
          type="button"
          onClick={() => reset.mutate()}
          className="self-start rounded-md border border-[var(--line)] px-3 py-1.5 text-sm text-[var(--muted)] hover:text-[var(--text)]"
        >
          Reset sample data
        </button>
      </div>

      <div className="grid gap-3 sm:grid-cols-4">
        <Metric label="In view" value={counts?.total ?? "—"} />
        <Metric label="Awaiting approval" value={counts?.awaitingApproval ?? "—"} />
        <Metric label="Active" value={counts?.active ?? "—"} />
        <Metric label="Failed / rejected" value={counts?.failed ?? "—"} />
      </div>

      <div className="flex flex-col gap-3 rounded-xl border border-[var(--line)] bg-[var(--panel)] p-4 sm:flex-row">
        <label className="flex-1 text-xs text-[var(--muted)]">
          Search
          <input
            value={q}
            onChange={(event) => setQ(event.target.value)}
            placeholder="Run, stack, or environment"
            className="mt-1 w-full rounded-md border border-[var(--line)] bg-[var(--panel-2)] px-3 py-2 text-sm text-[var(--text)] outline-none"
            data-testid="filter-search"
          />
        </label>
        <label className="text-xs text-[var(--muted)]">
          Status
          <select
            value={status}
            onChange={(event) => setStatus(event.target.value)}
            className="mt-1 w-full rounded-md border border-[var(--line)] bg-[var(--panel-2)] px-3 py-2 text-sm text-[var(--text)] sm:w-48"
            data-testid="filter-status"
          >
            <option value="">All statuses</option>
            {RUN_STATUSES.map((item) => (
              <option key={item} value={item}>
                {item.replaceAll("_", " ")}
              </option>
            ))}
          </select>
        </label>
        <label className="text-xs text-[var(--muted)]">
          Cloud
          <select
            value={cloud}
            onChange={(event) => setCloud(event.target.value)}
            className="mt-1 w-full rounded-md border border-[var(--line)] bg-[var(--panel-2)] px-3 py-2 text-sm text-[var(--text)] sm:w-36"
            data-testid="filter-cloud"
          >
            <option value="">All clouds</option>
            {CLOUDS.map((item) => (
              <option key={item} value={item}>
                {cloudLabel(item)}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="overflow-hidden rounded-xl border border-[var(--line)] bg-[var(--panel)]">
        <table className="w-full text-left text-sm" data-testid="runs-table">
          <thead className="border-b border-[var(--line)] text-xs uppercase tracking-wide text-[var(--muted)]">
            <tr>
              <th className="px-4 py-3 font-medium">Run</th>
              <th className="px-4 py-3 font-medium">Status</th>
              <th className="hidden px-4 py-3 font-medium md:table-cell">Cloud</th>
              <th className="hidden px-4 py-3 font-medium lg:table-cell">Stacks</th>
              <th className="hidden px-4 py-3 font-medium sm:table-cell">Duration</th>
              <th className="px-4 py-3 font-medium">Policy</th>
            </tr>
          </thead>
          <tbody>
            {runs.map((run) => (
              <tr
                key={run.id}
                className="border-b border-[var(--line)] last:border-0 hover:bg-[var(--panel-2)]"
                data-testid={`run-row-${run.id}`}
              >
                <td className="px-4 py-3">
                  <Link href={`/runs/${run.id}`} className="font-medium hover:text-[var(--accent)]">
                    {run.title}
                  </Link>
                  <div className="mt-0.5 font-mono text-xs text-[var(--muted)]">
                    {run.id} · {formatRelative(run.startedAt)}
                  </div>
                </td>
                <td className="px-4 py-3">
                  <StatusPill status={run.status} />
                </td>
                <td className="hidden px-4 py-3 md:table-cell">{cloudLabel(run.cloud)}</td>
                <td className="hidden px-4 py-3 font-mono text-xs text-[var(--muted)] lg:table-cell">
                  {run.stacks.join(" · ")}
                </td>
                <td className="hidden px-4 py-3 sm:table-cell">{formatDuration(run.durationMs)}</td>
                <td className="px-4 py-3 text-xs text-[var(--muted)]">
                  {run.policy.passed} pass · {run.policy.failed} fail · {run.policy.waived} waived
                </td>
              </tr>
            ))}
            {runs.length === 0 && !runsQuery.isLoading ? (
              <tr>
                <td colSpan={6} className="px-4 py-10 text-center text-sm text-[var(--muted)]">
                  No runs match these filters.
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function Metric({ label, value }: { label: string; value: number | string }) {
  return (
    <div className="rounded-xl border border-[var(--line)] bg-[var(--panel)] px-4 py-3">
      <div className="text-xs uppercase tracking-wide text-[var(--muted)]">{label}</div>
      <div className="mt-1 text-2xl font-semibold">{value}</div>
    </div>
  );
}
