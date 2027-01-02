import { NextRequest, NextResponse } from "next/server";
import type { AIProvider } from "@/types";
import type {
  StyleConversationStyle,
  StyleLanguage,
  StyleRoleplayStyle,
  StyleVocabulary,
} from "@/types/memory";
import {
  AI_HEADER_KEY,
  AI_HEADER_PROVIDER,
  getGroqMinimalReasoningEffort,
} from "@/lib/aiHeaders";
import { stripThinkTags } from "@/lib/thinkFilter";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface StyleRefineBody {
  samples?: string[];
}

const FAST_GROQ_STYLE_MODEL = "openai/gpt-oss-20b";
const FAST_OPENROUTER_STYLE_MODEL = "mistralai/mistral-small-3.1-24b-instruct:free";

const LANGUAGES = new Set<StyleLanguage>(["indonesian", "english", "mixed", "unknown"]);
const VOCABS = new Set<StyleVocabulary>(["slang", "casual", "formal"]);
const CONV_STYLES = new Set<StyleConversationStyle>(["expressive", "calm", "direct"]);
const RP_STYLES = new Set<StyleRoleplayStyle>([
  "dialogue_only",
  "narration_heavy",
  "mixed",
]);

function extractJsonObject(raw: string): Record<string, unknown> | null {
  const cleaned = stripThinkTags(raw)
    .replace(/^```(?:json)?/im, "")
    .replace(/```$/im, "")
    .trim();
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start === -1 || end === -1 || end <= start) return null;
  try {
    return JSON.parse(cleaned.slice(start, end + 1)) as Record<string, unknown>;
  } catch {
    return null;
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as StyleRefineBody;
    const samples = Array.isArray(body?.samples)
      ? body.samples
          .filter((s): s is string => typeof s === "string" && s.trim().length > 0)
          .slice(-8)
          .map((s) => s.trim().slice(0, 160))
      : [];

    if (samples.length < 4) {
      return NextResponse.json({ ok: false, skipped: true, reason: "insufficient" });
    }

    const requestedProviderRaw = req.headers.get(AI_HEADER_PROVIDER)?.toLowerCase();
    const requestedProvider: AIProvider =
      requestedProviderRaw === "openrouter" ? "openrouter" : "groq";
    const byokKey = req.headers.get(AI_HEADER_KEY)?.trim() ?? "";

    const serverGroq = process.env.GROQ_API_KEY?.trim() ?? "";
    const serverOpenRouter = process.env.OPENROUTER_API_KEY?.trim() ?? "";

    let provider: AIProvider | null = null;
    let apiKey = "";
    let model = "";
    let url = "";

    if (serverGroq) {
      provider = "groq";
      apiKey = requestedProvider === "groq" && byokKey ? byokKey : serverGroq;
      model = FAST_GROQ_STYLE_MODEL;
      url = "https://api.groq.com/openai/v1/chat/completions";
    } else if (requestedProvider === "groq" && byokKey) {
      provider = "groq";
      apiKey = byokKey;
      model = FAST_GROQ_STYLE_MODEL;
      url = "https://api.groq.com/openai/v1/chat/completions";
    } else if (requestedProvider === "openrouter" && byokKey) {
      provider = "openrouter";
      apiKey = byokKey;
      model = FAST_OPENROUTER_STYLE_MODEL;
      url = "https://openrouter.ai/api/v1/chat/completions";
    } else if (serverOpenRouter) {
      provider = "openrouter";
      apiKey = serverOpenRouter;
      model = FAST_OPENROUTER_STYLE_MODEL;
      url = "https://openrouter.ai/api/v1/chat/completions";
    }

    if (!provider || !apiKey) {
      return NextResponse.json({ ok: false, skipped: true, reason: "no-key" });
    }

    const systemPrompt = `Analyze ONLY the user's real communication style across these short chat samples (ignore fictional RP plot/lore).
Output ONLY valid JSON with these exact enum keys (no commentary):
{
  "language": "indonesian" | "english" | "mixed" | "unknown",
  "vocabulary": "slang" | "casual" | "formal",
  "conversationStyle": "expressive" | "calm" | "direct",
  "roleplayStyle": "dialogue_only" | "narration_heavy" | "mixed"
}`;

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
        {
          role: "user",
          content: samples.map((s, i) => `${i + 1}. ${s}`).join("\n"),
        },
      ],
      temperature: 0.1,
      max_tokens: 180,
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
      return NextResponse.json({ ok: false, skipped: true, status: upstream.status });
    }

    const json = await upstream.json();
    const rawContent = String(json?.choices?.[0]?.message?.content ?? "");
    const parsed = extractJsonObject(rawContent);
    if (!parsed) {
      return NextResponse.json({ ok: false, skipped: true, reason: "parse" });
    }

    const refinement: Record<string, string> = {};
    if (LANGUAGES.has(parsed.language as StyleLanguage)) {
      refinement.language = parsed.language as StyleLanguage;
    }
    if (VOCABS.has(parsed.vocabulary as StyleVocabulary)) {
      refinement.vocabulary = parsed.vocabulary as StyleVocabulary;
    }
    if (CONV_STYLES.has(parsed.conversationStyle as StyleConversationStyle)) {
      refinement.conversationStyle = parsed.conversationStyle as StyleConversationStyle;
    }
    if (RP_STYLES.has(parsed.roleplayStyle as StyleRoleplayStyle)) {
      refinement.roleplayStyle = parsed.roleplayStyle as StyleRoleplayStyle;
    }

    return NextResponse.json({ ok: true, refinement });
  } catch {
    return NextResponse.json({ ok: false, skipped: true });
  }
}
