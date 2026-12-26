import { sql } from "@/lib/db";
import { buildSeedRuns } from "./seed";
import type { IacRun, RunListItem, StepId } from "./types";

type RunRow = {
  id: string;
  document: IacRun | string;
};

function parseDocument(document: IacRun | string): IacRun {
  return typeof document === "string" ? (JSON.parse(document) as IacRun) : document;
}

export async function ensureSeeded(): Promise<void> {
  const rows = await sql<{ count: string | number }>("select count(*)::int as count from runs");
  const count = Number(rows[0]?.count ?? 0);
  if (count > 0) return;
  await reseed();
}

export async function reseed(): Promise<void> {
  await sql("delete from runs");
  const runs = buildSeedRuns();
  for (const run of runs) {
    await insertRun(run);
  }
}

export async function insertRun(run: IacRun): Promise<void> {
  await sql(
    `insert into runs (id, status, cloud, updated_at, document)
     values ($1, $2, $3, now(), $4::jsonb)
     on conflict (id) do update
       set status = excluded.status,
           cloud = excluded.cloud,
           updated_at = now(),
           document = excluded.document`,
    [run.id, run.status, run.cloud, JSON.stringify(run)],
  );
}

export async function saveRun(run: IacRun): Promise<void> {
  await insertRun(run);
}

export async function getRun(id: string): Promise<IacRun | null> {
  const rows = await sql<RunRow>("select id, document from runs where id = $1", [id]);
  const row = rows[0];
  return row ? parseDocument(row.document) : null;
}

export async function listRuns(): Promise<IacRun[]> {
  const rows = await sql<RunRow>("select id, document from runs order by updated_at desc");
  return rows.map((row) => parseDocument(row.document));
}

export function toListItem(run: IacRun): RunListItem {
  const stepStatuses = Object.fromEntries(
    run.steps.map((step) => [step.id, step.status]),
  ) as Record<StepId, RunListItem["stepStatuses"][StepId]>;
  return {
    id: run.id,
    title: run.title,
    agent: run.agent,
    cloud: run.cloud,
    environment: run.environment,
    stacks: run.stacks,
    status: run.status,
    trigger: run.trigger,
    requestedBy: run.requestedBy,
    startedAt: run.startedAt,
    finishedAt: run.finishedAt,
    durationMs: run.durationMs,
    currentStep: run.currentStep,
    policy: run.policy,
    approval: run.approval,
    approvedAt: run.approvedAt,
    changeTicket: run.changeTicket,
    summary: run.summary,
    stepStatuses,
  };
}
