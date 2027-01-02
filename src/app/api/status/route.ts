import { NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Read-only boolean capability check so the client knows whether a server-side
 * API key is configured without ever exposing the actual secret value.
 */
export async function GET() {
  const hasSupabaseUrl = Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL?.trim());
  const hasServiceKey = Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY?.trim());
  const hasVapidKeys = Boolean(
    process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim() &&
      process.env.VAPID_PRIVATE_KEY?.trim()
  );

  return NextResponse.json({
    hasServerGroqKey: Boolean(process.env.GROQ_API_KEY?.trim()),
    hasServerOpenRouterKey: Boolean(process.env.OPENROUTER_API_KEY?.trim()),
    hasVapidKeys,
    hasCloudPush: hasVapidKeys && hasSupabaseUrl && hasServiceKey,
  });
}
