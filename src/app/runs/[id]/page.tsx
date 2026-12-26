"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useMemo, useState } from "react";
import { StatusPill, StepPill } from "@/components/status-pill";
import { approveRun, fetchRun, rejectRun } from "@/lib/api";
import { cloudLabel, formatDuration, formatRelative } from "@/lib/format";
import type { StepId } from "@/server/types";

export default function RunDetailPage() {
  const params = useParams<{ id: string }>();
  const id = params.id;
  const queryClient = useQueryClient();
  const [reason, setReason] = useState("");
  const [comment, setComment] = useState("");
  const [logStep, setLogStep] = useState<StepId | "all">("all");

  const runQuery = useQuery({
    queryKey: ["run", id],
    queryFn: () => fetchRun(id),
    refetchInterval: 1_000,
  });

  const approve = useMutation({
    mutationFn: () => approveRun(id, comment),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["run", id] });
      await queryClient.invalidateQueries({ queryKey: ["runs"] });
    },
  });

  const reject = useMutation({
    mutationFn: () => rejectRun(id, reason),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["run", id] });
      await queryClient.invalidateQueries({ queryKey: ["runs"] });
    },
  });

  const run = runQuery.data?.run;
  const logs = useMemo(() => {
    if (!run) return [];
    return logStep === "all" ? run.logs : run.logs.filter((line) => line.step === logStep);
  }, [logStep, run]);

  if (runQuery.isLoading) {
    return <p className="text-sm text-[var(--muted)]">Loading run…</p>;
  }
  if (runQuery.isError || !run) {
    return (
      <div className="space-y-3">
        <p className="text-sm text-[var(--danger)]">{runQuery.error?.message ?? "Run not found"}</p>
        <Link href="/" className="text-sm text-[var(--accent)]">
          Back to runs
        </Link>
      </div>
    );
  }

  const waiting = run.status === "awaiting_approval";

  return (
    <div className="space-y-6">
      <div>
        <Link href="/" className="text-xs text-[var(--muted)] hover:text-[var(--text)]">
          ← Runs
        </Link>
        <div className="mt-2 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">{run.title}</h1>
            <p className="mt-1 font-mono text-xs text-[var(--muted)]">
              {run.id} · {run.changeTicket} · {cloudLabel(run.cloud)} · {run.environment}
            </p>
          </div>
          <StatusPill status={run.status} />
        </div>
        <p className="mt-3 max-w-3xl text-sm text-[var(--muted)]">{run.summary}</p>
      </div>

      <div className="grid gap-3 sm:grid-cols-4">
        <Info label="Duration" value={formatDuration(run.durationMs)} />
        <Info label="Started" value={formatRelative(run.startedAt)} />
        <Info label="Requested by" value={run.requestedBy} />
        <Info
          label="Policy"
          value={`${run.policy.passed} pass / ${run.policy.failed} fail / ${run.policy.blockers} blockers`}
        />
      </div>

      <section className="rounded-xl border border-[var(--line)] bg-[var(--panel)] p-4" data-testid="timeline">
        <h2 className="text-sm font-medium">Execution timeline</h2>
        <ol className="mt-4 grid gap-3 md:grid-cols-5">
          {run.steps.map((step, index) => (
            <li
              key={step.id}
              className="rounded-lg border border-[var(--line)] bg-[var(--panel-2)] p-3"
              data-testid={`step-${step.id}`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs text-[var(--muted)]">0{index + 1}</span>
                <StepPill status={step.status} />
              </div>
              <div className="mt-2 text-sm font-medium">{step.label}</div>
              <p className="mt-1 text-xs text-[var(--muted)]">{step.summary}</p>
            </li>
          ))}
        </ol>
      </section>

      <section className="grid gap-4 lg:grid-cols-[1.2fr_0.8fr]">
        <div className="rounded-xl border border-[var(--line)] bg-[var(--panel)] p-4">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-sm font-medium">Logs</h2>
            <select
              value={logStep}
              onChange={(event) => setLogStep(event.target.value as StepId | "all")}
              className="rounded-md border border-[var(--line)] bg-[var(--panel-2)] px-2 py-1 text-xs"
            >
              <option value="all">All steps</option>
              {run.steps.map((step) => (
                <option key={step.id} value={step.id}>
                  {step.label}
                </option>
              ))}
            </select>
          </div>
          <pre
            className="mt-3 max-h-80 overflow-auto rounded-lg bg-[var(--panel-2)] p-3 font-mono text-xs leading-5"
            data-testid="logs-viewer"
          >
            {logs.map((line) => (
              <div key={`${line.ts}-${line.message}`}>
                <span className="text-[var(--muted)]">{new Date(line.ts).toLocaleTimeString()} </span>
                <span className="uppercase text-[var(--accent)]">{line.level} </span>
                {line.message}
              </div>
            ))}
          </pre>
        </div>

        <div className="space-y-4">
          <div className="rounded-xl border border-[var(--line)] bg-[var(--panel)] p-4">
            <h2 className="text-sm font-medium">Human approval</h2>
            {run.approval ? (
              <p className="mt-2 text-sm text-[var(--muted)]">
                {run.approval.decision} by {run.approval.actor}
                {run.approval.reason ? ` — ${run.approval.reason}` : ""}
              </p>
            ) : (
              <p className="mt-2 text-sm text-[var(--muted)]">
                {waiting
                  ? "This run is paused at the approval gate."
                  : "No approval decision is required in the current state."}
              </p>
            )}
            {waiting ? (
              <div className="mt-4 space-y-3">
                <textarea
                  value={comment}
                  onChange={(event) => setComment(event.target.value)}
                  placeholder="Optional approval comment"
                  className="h-16 w-full rounded-md border border-[var(--line)] bg-[var(--panel-2)] px-3 py-2 text-sm"
                />
                <textarea
                  value={reason}
                  onChange={(event) => setReason(event.target.value)}
                  placeholder="Rejection reason"
                  className="h-16 w-full rounded-md border border-[var(--line)] bg-[var(--panel-2)] px-3 py-2 text-sm"
                  data-testid="reject-reason"
                />
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => approve.mutate()}
                    disabled={approve.isPending}
                    className="rounded-md bg-[var(--accent)] px-3 py-1.5 text-sm font-medium text-[#06201d] disabled:opacity-60"
                    data-testid="approve-button"
                  >
                    Approve
                  </button>
                  <button
                    type="button"
                    onClick={() => reject.mutate()}
                    disabled={reject.isPending}
                    className="rounded-md border border-[var(--danger)] px-3 py-1.5 text-sm text-[var(--danger)] disabled:opacity-60"
                    data-testid="reject-button"
                  >
                    Reject
                  </button>
                </div>
                {approve.error || reject.error ? (
                  <p className="text-xs text-[var(--danger)]">
                    {(approve.error ?? reject.error)?.message}
                  </p>
                ) : null}
              </div>
            ) : null}
          </div>

          <div className="rounded-xl border border-[var(--line)] bg-[var(--panel)] p-4">
            <h2 className="text-sm font-medium">Policy findings</h2>
            <ul className="mt-3 space-y-2">
              {run.findings.length === 0 ? (
                <li className="text-sm text-[var(--muted)]">No findings recorded yet.</li>
              ) : (
                run.findings.map((finding) => (
                  <li key={finding.id} className="rounded-md border border-[var(--line)] p-2 text-xs">
                    <div className="flex justify-between gap-2">
                      <span className="font-mono">{finding.id}</span>
                      <span className="capitalize text-[var(--muted)]">{finding.status}</span>
                    </div>
                    <div className="mt-1 text-[var(--muted)]">{finding.title}</div>
                  </li>
                ))
              )}
            </ul>
          </div>
        </div>
      </section>
    </div>
  );
}

function Info({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-[var(--line)] bg-[var(--panel)] px-4 py-3">
      <div className="text-xs uppercase tracking-wide text-[var(--muted)]">{label}</div>
      <div className="mt-1 text-sm">{value}</div>
    </div>
  );
}
