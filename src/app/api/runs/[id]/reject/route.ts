import { NextResponse } from "next/server";
import { z } from "zod";
import { rejectRun, RunEngineError } from "@/server/engine";

export const dynamic = "force-dynamic";

const bodySchema = z.object({
  reason: z.string().min(4).max(500),
  actor: z.string().max(80).optional(),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    const json = await request.json().catch(() => ({}));
    const body = bodySchema.parse(json);
    const run = await rejectRun(id, body.reason, body.actor?.trim() || "ops-console");
    return NextResponse.json({ run });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: "A rejection reason is required" }, { status: 400 });
    }
    if (error instanceof RunEngineError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    throw error;
  }
}
