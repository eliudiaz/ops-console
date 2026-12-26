import { NextResponse } from "next/server";
import { z } from "zod";
import { approveRun, RunEngineError } from "@/server/engine";

export const dynamic = "force-dynamic";

const bodySchema = z.object({
  comment: z.string().max(500).optional(),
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
    const run = await approveRun(id, body.actor?.trim() || "ops-console", body.comment);
    return NextResponse.json({ run });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: "Invalid approval payload" }, { status: 400 });
    }
    if (error instanceof RunEngineError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    throw error;
  }
}
