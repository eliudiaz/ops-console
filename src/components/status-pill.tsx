import { statusLabel } from "@/lib/format";
import type { RunStatus, StepStatus } from "@/server/types";

const RUN_TONES: Record<RunStatus, string> = {
  queued: "text-[var(--muted)]",
  running: "text-[var(--info)]",
  awaiting_approval: "text-[var(--warn)]",
  applying: "text-[var(--info)]",
  verifying: "text-[var(--info)]",
  succeeded: "text-[var(--ok)]",
  failed: "text-[var(--danger)]",
  rejected: "text-[var(--danger)]",
};

const STEP_TONES: Record<StepStatus, string> = {
  pending: "text-[var(--muted)]",
  running: "text-[var(--info)]",
  waiting: "text-[var(--warn)]",
  succeeded: "text-[var(--ok)]",
  failed: "text-[var(--danger)]",
  skipped: "text-[var(--muted)]",
};

export function StatusPill({ status }: { status: RunStatus }) {
  return (
    <span
      className={`inline-flex items-center whitespace-nowrap rounded-full border border-[var(--line)] px-2 py-0.5 text-xs capitalize ${RUN_TONES[status]}`}
      data-testid="run-status"
    >
      {statusLabel(status)}
    </span>
  );
}

export function StepPill({ status }: { status: StepStatus }) {
  return (
    <span className={`text-xs capitalize ${STEP_TONES[status]}`}>{status.replaceAll("_", " ")}</span>
  );
}
