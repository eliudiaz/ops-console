import { NextResponse } from "next/server";
import { listHydratedRuns } from "@/server/engine";
import { CLOUDS, RUN_STATUSES } from "@/server/types";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const status = url.searchParams.get("status")?.trim() ?? "";
  const cloud = url.searchParams.get("cloud")?.trim() ?? "";
  const query = url.searchParams.get("q")?.trim().toLowerCase() ?? "";

  if (status && !RUN_STATUSES.includes(status as (typeof RUN_STATUSES)[number])) {
    return NextResponse.json({ error: "Unknown status filter" }, { status: 400 });
  }
  if (cloud && !CLOUDS.includes(cloud as (typeof CLOUDS)[number])) {
    return NextResponse.json({ error: "Unknown cloud filter" }, { status: 400 });
  }

  const runs = (await listHydratedRuns()).filter((run) => {
    if (status && run.status !== status) return false;
    if (cloud && run.cloud !== cloud) return false;
    if (!query) return true;
    const haystack = `${run.id} ${run.title} ${run.environment} ${run.stacks.join(" ")}`.toLowerCase();
    return haystack.includes(query);
  });

  return NextResponse.json({
    sampleData: true,
    runs,
    counts: {
      total: runs.length,
      awaitingApproval: runs.filter((run) => run.status === "awaiting_approval").length,
      active: runs.filter((run) =>
        ["queued", "running", "applying", "verifying"].includes(run.status),
      ).length,
      failed: runs.filter((run) => run.status === "failed" || run.status === "rejected").length,
    },
  });
}
