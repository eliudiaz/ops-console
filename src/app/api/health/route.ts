import { NextResponse } from "next/server";
import { getMcpClient } from "@/server/mcp";

export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json({
    ok: true,
    service: "ops-console",
    mcpProvider: getMcpClient().provider,
    sampleData: true,
  });
}
