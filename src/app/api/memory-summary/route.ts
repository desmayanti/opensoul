import { NextRequest, NextResponse } from "next/server";
import type { AIProvider } from "@/types";
import {
  AI_HEADER_KEY,
  AI_HEADER_PROVIDER,
  getGroqMinimalReasoningEffort,
} from "@/lib/aiHeaders";
import { getPrimaryCharacterName } from "@/lib/promptBuilder";
import { stripThinkTags } from "@/lib/thinkFilter";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface SummaryMessage {
  role: "user" | "assistant";
  content: string;
}

interface SummaryBody {
  characterName: string;
  userName?: string;
  pinnedMemory?: string;
  previousSummary?: string;
  messages: SummaryMessage[];
}

const FAST_GROQ_SUMMARY_MODEL = "openai/gpt-oss-20b";
const FAST_OPENROUTER_SUMMARY_MODEL = "mistralai/mistral-small-3.1-24b-instruct:free";

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as SummaryBody;
    const rawMessages = Array.isArray(body?.messages) ? body.messages : [];
    const cleanMessages = rawMessages
      .filter(
        (m) =>
          m &&
          (m.role === "user" || m.role === "assistant") &&
          typeof m.content === "string" &&
          m.content.trim()
      )
      .slice(-24)
      .map((m) => `${m.role === "user" ? body.userName?.trim() || "User" : getPrimaryCharacterName(body.characterName || "Character")}: ${m.content.trim().slice(0, 400)}`);

    if (cleanMessages.length === 0) {
      return NextResponse.json({ ok: false, skipped: true, reason: "empty" });
    }

    const requestedProviderRaw = req.headers.get(AI_HEADER_PROVIDER)?.toLowerCase();
    const requestedProvider: AIProvider =
      requestedProviderRaw === "openrouter" ? "openrouter" : "groq";
    const byokKey = req.headers.get(AI_HEADER_KEY)?.trim() ?? "";

    const serverGroq = process.env.GROQ_API_KEY?.trim() ?? "";
    const serverOpenRouter = process.env.OPENROUTER_API_KEY?.trim() ?? "";

    // Prefer fastest available Groq model (openai/gpt-oss-20b) when a Groq key is available
    let provider: AIProvider | null = null;
    let apiKey = "";
    let model = "";
    let url = "";

    if (serverGroq) {
      provider = "groq";
      apiKey = requestedProvider === "groq" && byokKey ? byokKey : serverGroq;
      model = FAST_GROQ_SUMMARY_MODEL;
      url = "https://api.groq.com/openai/v1/chat/completions";
    } else if (requestedProvider === "groq" && byokKey) {
      provider = "groq";
      apiKey = byokKey;
      model = FAST_GROQ_SUMMARY_MODEL;
      url = "https://api.groq.com/openai/v1/chat/completions";
    } else if (requestedProvider === "openrouter" && byokKey) {
      provider = "openrouter";
      apiKey = byokKey;
      model = FAST_OPENROUTER_SUMMARY_MODEL;
      url = "https://openrouter.ai/api/v1/chat/completions";
    } else if (serverOpenRouter) {
      provider = "openrouter";
      apiKey = serverOpenRouter;
      model = FAST_OPENROUTER_SUMMARY_MODEL;
      url = "https://openrouter.ai/api/v1/chat/completions";
    }

    if (!provider || !apiKey) {
      return NextResponse.json({ ok: false, skipped: true, reason: "no-key" });
    }

    const charName = getPrimaryCharacterName(body.characterName || "Character");
    const userName = body.userName?.trim() || "User";

    const systemPrompt = `You maintain a compact Sticky Story Memory bullet list for an AI roleplay between ${charName} and ${userName}.
Output ONLY concise bullet points (120–180 words max, no preamble, no commentary) capturing:
- Key plot events & WHO did WHAT
- Every named side-character (exes, kids, rivals, friends) and who they are
- Accusations, fights, slaps, promises, secrets, injuries, or threats
- Current location and emotional/relationship tension

Merge cleanly with any previous summary without losing important facts, and NEVER contradict the Pinned Facts.`;

    const userPrompt = [
      body.pinnedMemory?.trim() ? `PINNED FACTS:\n${body.pinnedMemory.trim().slice(0, 600)}` : "",
      body.previousSummary?.trim()
        ? `PREVIOUS SUMMARY:\n${body.previousSummary.trim().slice(0, 800)}`
        : "",
      `RECENT TRANSCRIPT:\n${cleanMessages.join("\n")}`,
      "\nWrite the updated compact bullet-point story memory now:",
    ]
      .filter(Boolean)
      .join("\n\n");

    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    };
    if (provider === "openrouter") {
      headers["HTTP-Referer"] =
        process.env.NEXT_PUBLIC_SITE_URL?.trim() || "http://localhost:3000";
      headers["X-Title"] = "OpenSoul";
    }

    const reasoningEffort = getGroqMinimalReasoningEffort(provider, model);
    const makePayload = (effort: "none" | "low" | null) => ({
      model,
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: userPrompt },
      ],
      temperature: 0.2,
      max_tokens: 220,
      ...(effort ? { reasoning_effort: effort } : {}),
    });

    let upstream = await fetch(url, {
      method: "POST",
      headers,
      body: JSON.stringify(makePayload(reasoningEffort)),
      signal: req.signal,
    });

    if (!upstream.ok && reasoningEffort && upstream.status === 400) {
      const probe = await upstream.text().catch(() => "");
      if (/reasoning_effort/i.test(probe)) {
        upstream = await fetch(url, {
          method: "POST",
          headers,
          body: JSON.stringify(makePayload(null)),
          signal: req.signal,
        });
      }
    }

    if (!upstream.ok) {
      // Fail silently on rate limits or transient errors so live chat never breaks
      return NextResponse.json({
        ok: false,
        skipped: true,
        status: upstream.status,
      });
    }

    const json = await upstream.json();
    const rawContent = String(json?.choices?.[0]?.message?.content ?? "");
    const summary = stripThinkTags(rawContent).trim().slice(0, 1200);

    if (!summary) {
      return NextResponse.json({ ok: false, skipped: true, reason: "empty-output" });
    }

    return NextResponse.json({ ok: true, summary, provider, model });
  } catch {
    return NextResponse.json({ ok: false, skipped: true });
  }
}
