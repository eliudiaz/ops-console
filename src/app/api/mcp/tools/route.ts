import { NextResponse } from "next/server";
import { getMcpClientWithFallback } from "@/server/mcp";

export const dynamic = "force-dynamic";

export async function GET() {
  const client = await getMcpClientWithFallback();
  const tools = await client.listTools();
  return NextResponse.json({ provider: client.provider, tools, sampleData: client.provider === "mock" });
}
