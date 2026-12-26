import { NextResponse } from "next/server";
import { getHydratedRun, RunEngineError } from "@/server/engine";

export const dynamic = "force-dynamic";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    const run = await getHydratedRun(id);
    return NextResponse.json({ sampleData: true, run });
  } catch (error) {
    if (error instanceof RunEngineError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    throw error;
  }
}
