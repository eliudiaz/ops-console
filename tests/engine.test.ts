import { beforeEach, describe, expect, it } from "vitest";
import {
  approveRun,
  getHydratedRun,
  hydrateRun,
  listHydratedRuns,
  rejectRun,
  RunEngineError,
} from "@/server/engine";
import { reseed } from "@/server/store";

describe("run engine", () => {
  beforeEach(async () => {
    await reseed();
  });

  it("lists seeded runs across clouds", async () => {
    const runs = await listHydratedRuns();
    expect(runs.length).toBeGreaterThanOrEqual(8);
    expect(new Set(runs.map((run) => run.cloud))).toEqual(new Set(["azure", "gcp", "aws"]));
    expect(runs.some((run) => run.status === "awaiting_approval")).toBe(true);
  });

  it("approves a waiting run and advances apply then verify", async () => {
    const approved = await approveRun("run-aks-checkout-prod", "tester", "Ship it");
    expect(approved.status).toBe("applying");
    expect(approved.approval?.decision).toBe("approved");

    const afterApply = hydrateRun(
      { ...approved, approvedAt: new Date(Date.now() - 3_000).toISOString() },
      Date.now(),
    );
    expect(afterApply.run.status).toBe("verifying");

    const afterVerify = hydrateRun(
      { ...approved, approvedAt: new Date(Date.now() - 6_000).toISOString() },
      Date.now(),
    );
    expect(afterVerify.run.status).toBe("succeeded");
    expect(afterVerify.run.steps.find((step) => step.id === "verify")?.status).toBe("succeeded");
  });

  it("rejects a waiting run with a reason", async () => {
    const rejected = await rejectRun(
      "run-gke-payments-prod",
      "Freeze window starts too soon",
      "tester",
    );
    expect(rejected.status).toBe("rejected");
    expect(rejected.approval?.reason).toMatch(/Freeze window/);
    expect(rejected.steps.find((step) => step.id === "apply")?.status).toBe("skipped");
  });

  it("refuses approval when the run is not waiting", async () => {
    await expect(approveRun("run-aws-rds-replica")).rejects.toBeInstanceOf(RunEngineError);
  });

  it("returns a detailed run with the five-step graph", async () => {
    const run = await getHydratedRun("run-aks-checkout-prod");
    expect(run.steps.map((step) => step.id)).toEqual([
      "plan",
      "policy_review",
      "human_approval",
      "apply",
      "verify",
    ]);
    expect(run.logs.length).toBeGreaterThan(0);
  });
});
