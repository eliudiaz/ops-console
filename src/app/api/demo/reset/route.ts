import { NextResponse } from "next/server";
import { reseed } from "@/server/store";

export const dynamic = "force-dynamic";

export async function POST() {
  await reseed();
  return NextResponse.json({ ok: true, sampleData: true });
}
