import { NextResponse } from "next/server";
import pkg from "../../../../package.json" with { type: "json" };
import { getActiveStreamCount } from "@/lib/activeStreams";

export const dynamic = "force-dynamic";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "*",
};

export async function GET() {
  return NextResponse.json(
    {
      ok: true,
      version: pkg.version,
      pid: process.pid,
      activeStreams: getActiveStreamCount(),
    },
    { headers: CORS_HEADERS }
  );
}

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS_HEADERS });
}
