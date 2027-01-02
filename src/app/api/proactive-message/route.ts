import { NextRequest, NextResponse } from "next/server";
import type { AIProvider, UserStyleProfile } from "@/types";
import { AI_HEADER_KEY, AI_HEADER_PROVIDER } from "@/lib/aiHeaders";
import {
  generateProactiveMessage,
  type ProactiveCharacterSnapshot,
} from "@/lib/proactiveGenerator";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface ProactiveRequestBody {
  character: ProactiveCharacterSnapshot;
  userName?: string;
  userStyleProfile?: Partial<UserStyleProfile> | null;
  hoursInactive?: number;
  currentMood?: string;
  currentActivity?: string;
  pendingPromises?: string[];
  recentSnippet?: string;
  isTest?: boolean;
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as ProactiveRequestBody;
    if (!body?.character?.name?.trim()) {
      return NextResponse.json(
        { ok: false, error: "Character name is required." },
        { status: 400 }
      );
    }

    const rawProvider = req.headers.get(AI_HEADER_PROVIDER)?.toLowerCase();
    const preferredProvider: AIProvider =
      rawProvider === "openrouter" ? "openrouter" : "groq";
    const byokKey = req.headers.get(AI_HEADER_KEY)?.trim() ?? "";

    const result = await generateProactiveMessage({
      character: body.character,
      userName: body.userName,
      userStyleProfile: body.userStyleProfile ?? null,
      hoursInactive: body.hoursInactive,
      currentMood: body.currentMood,
      currentActivity: body.currentActivity,
      pendingPromises: Array.isArray(body.pendingPromises)
        ? body.pendingPromises.filter((p): p is string => typeof p === "string")
        : [],
      recentSnippet: body.recentSnippet,
      isTest: Boolean(body.isTest),
      preferredProvider,
      byokKey,
      signal: req.signal,
    });

    return NextResponse.json({
      ok: true,
      message: result.message,
      source: result.source,
      provider: result.provider,
      model: result.model,
      isTest: Boolean(body.isTest),
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to generate ping";
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
