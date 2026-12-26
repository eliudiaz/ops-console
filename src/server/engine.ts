import { ensureSeeded, getRun, listRuns, saveRun, toListItem } from "./store";
import type { IacRun, LogLine, RunListItem, RunStatus, StepId } from "./types";

const APPLY_MS = 2_500;
const VERIFY_MS = 2_500;

export class RunEngineError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

function nowIso(now: number): string {
  return new Date(now).toISOString();
}

function appendLog(run: IacRun, step: StepId, level: LogLine["level"], message: string, now: number) {
  run.logs = [
    ...run.logs,
    { ts: nowIso(now), step, level, message },
  ];
}

function setStep(
  run: IacRun,
  id: StepId,
  status: IacRun["steps"][number]["status"],
  summary: string,
  now: number,
  finished: boolean,
) {
  run.steps = run.steps.map((step) => {
    if (step.id !== id) return step;
    return {
      ...step,
      status,
      summary,
      startedAt: step.startedAt ?? nowIso(now),
      finishedAt: finished ? nowIso(now) : step.finishedAt,
    };
  });
}

function refreshDuration(run: IacRun, now: number) {
  const end = run.finishedAt ? new Date(run.finishedAt).getTime() : now;
  run.durationMs = Math.max(0, end - new Date(run.startedAt).getTime());
}

export function hydrateRun(run: IacRun, now = Date.now()): { run: IacRun; changed: boolean } {
  if (run.status !== "applying" && run.status !== "verifying") {
    refreshDuration(run, now);
    return { run, changed: false };
  }
  if (!run.approvedAt) {
    refreshDuration(run, now);
    return { run, changed: false };
  }

  const elapsed = now - new Date(run.approvedAt).getTime();
  let changed = false;

  if (elapsed >= APPLY_MS && run.status === "applying") {
    setStep(run, "apply", "succeeded", "Apply completed across target stacks.", now, true);
    setStep(run, "verify", "running", "Checking health probes, error rate, and policy drift.", now, false);
    run.status = "verifying";
    run.currentStep = "verify";
    appendLog(run, "apply", "info", "Apply finished. Handing off to verification.", now);
    appendLog(run, "verify", "info", "Starting post-apply verification.", now);
    changed = true;
  }

  if (elapsed >= APPLY_MS + VERIFY_MS && (run.status === "verifying" || changed)) {
    setStep(run, "verify", "succeeded", "Health checks passed. No unexpected drift.", now, true);
    run.status = "succeeded";
    run.currentStep = "verify";
    run.finishedAt = nowIso(now);
    appendLog(run, "verify", "info", "Verification succeeded. Run marked complete.", now);
    changed = true;
  }

  refreshDuration(run, now);
  return { run, changed };
}

async function loadHydrated(id: string): Promise<IacRun> {
  await ensureSeeded();
  const stored = await getRun(id);
  if (!stored) throw new RunEngineError(`Run ${id} was not found`, 404);
  const { run, changed } = hydrateRun(stored);
  if (changed) await saveRun(run);
  return run;
}

export async function listHydratedRuns(): Promise<RunListItem[]> {
  await ensureSeeded();
  const runs = await listRuns();
  const hydrated: IacRun[] = [];
  for (const stored of runs) {
    const { run, changed } = hydrateRun(stored);
    if (changed) await saveRun(run);
    hydrated.push(run);
  }
  return hydrated
    .sort((a, b) => new Date(b.startedAt).getTime() - new Date(a.startedAt).getTime())
    .map(toListItem);
}

export async function getHydratedRun(id: string): Promise<IacRun> {
  return loadHydrated(id);
}

export async function approveRun(
  id: string,
  actor = "ops-console",
  comment?: string,
): Promise<IacRun> {
  const run = await loadHydrated(id);
  if (run.status !== "awaiting_approval") {
    throw new RunEngineError("Only runs waiting for approval can be approved", 409);
  }
  const now = Date.now();
  setStep(run, "human_approval", "succeeded", comment?.trim() || "Approved for apply.", now, true);
  setStep(run, "apply", "running", "Applying planned changes to target stacks.", now, false);
  run.status = "applying";
  run.currentStep = "apply";
  run.approvedAt = nowIso(now);
  run.approval = {
    decision: "approved",
    actor,
    reason: comment?.trim() || null,
    at: nowIso(now),
  };
  appendLog(run, "human_approval", "info", `Approved by ${actor}.`, now);
  appendLog(run, "apply", "info", "Apply started after human approval.", now);
  refreshDuration(run, now);
  await saveRun(run);
  return run;
}

export async function rejectRun(id: string, reason: string, actor = "ops-console"): Promise<IacRun> {
  const trimmed = reason.trim();
  if (trimmed.length < 4) {
    throw new RunEngineError("A rejection reason of at least 4 characters is required", 400);
  }
  const run = await loadHydrated(id);
  if (run.status !== "awaiting_approval") {
    throw new RunEngineError("Only runs waiting for approval can be rejected", 409);
  }
  const now = Date.now();
  setStep(run, "human_approval", "failed", trimmed, now, true);
  setStep(run, "apply", "skipped", "Skipped after rejection.", now, true);
  setStep(run, "verify", "skipped", "Skipped after rejection.", now, true);
  run.status = "rejected";
  run.currentStep = "human_approval";
  run.finishedAt = nowIso(now);
  run.approval = {
    decision: "rejected",
    actor,
    reason: trimmed,
    at: nowIso(now),
  };
  appendLog(run, "human_approval", "warn", `Rejected by ${actor}: ${trimmed}`, now);
  refreshDuration(run, now);
  await saveRun(run);
  return run;
}

export function isActiveStatus(status: RunStatus): boolean {
  return status === "running" || status === "applying" || status === "verifying" || status === "queued";
}
