import { NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Read-only boolean capability check so the client knows whether a server-side
 * API key is configured without ever exposing the actual secret value.
 */
export async function GET() {
  return NextResponse.json({
    hasServerGroqKey: Boolean(process.env.GROQ_API_KEY?.trim()),
    hasServerOpenRouterKey: Boolean(process.env.OPENROUTER_API_KEY?.trim()),
  });
}
