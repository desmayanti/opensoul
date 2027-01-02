import { NextRequest, NextResponse } from "next/server";
import type { AIProvider } from "@/types";
import { generateDemoCharacterDraft } from "@/lib/demoEngine";
import {
  AI_HEADER_KEY,
  AI_HEADER_MODEL,
  AI_HEADER_PROVIDER,
  isGroqReasoningModel,
} from "@/lib/aiHeaders";
import {
  DEFAULT_GROQ_MODEL,
  DEFAULT_OPENROUTER_MODEL,
  migrateLegacyGroqModel,
} from "@/data/seed";
import { stripThinkTags } from "@/lib/thinkFilter";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface GenerateBody {
  idea: string;
  tags?: string[];
}

function extractJsonObject(raw: string): Record<string, unknown> | null {
  const cleaned = raw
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
    const body = (await req.json()) as GenerateBody;
    const idea = body?.idea?.trim() ?? "";
    const tags = Array.isArray(body?.tags) ? body.tags.map(String).filter(Boolean) : [];

    if (!idea) {
      return NextResponse.json(
        { error: "Please enter a 1-sentence story idea first." },
        { status: 400 }
      );
    }

    const requestedProviderRaw = req.headers.get(AI_HEADER_PROVIDER)?.toLowerCase();
    const provider: AIProvider = requestedProviderRaw === "groq" ? "groq" : "openrouter";
    const requestedModel = req.headers.get(AI_HEADER_MODEL)?.trim() ?? "";
    const byokKey = req.headers.get(AI_HEADER_KEY)?.trim() ?? "";

    const serverOpenRouter = process.env.OPENROUTER_API_KEY?.trim() ?? "";
    const serverGroq = process.env.GROQ_API_KEY?.trim() ?? "";

    const resolvedProvider: AIProvider =
      provider === "groq"
        ? byokKey || serverGroq
          ? "groq"
          : "openrouter"
        : byokKey || serverOpenRouter
          ? "openrouter"
          : serverGroq
            ? "groq"
            : "openrouter";

    const apiKey =
      resolvedProvider === "groq"
        ? (provider === "groq" ? byokKey : "") || serverGroq
        : (provider === "openrouter" ? byokKey : "") || serverOpenRouter;

    if (!apiKey) {
      const draft = generateDemoCharacterDraft({ idea, tags });
      return NextResponse.json({
        ...draft,
        mode: "demo",
      });
    }

    const normalizedModel = requestedModel ? migrateLegacyGroqModel(requestedModel) : "";
    // Only carry the requested model slug across when the provider matches;
    // otherwise fall back to the default model for resolvedProvider.
    const model =
      resolvedProvider === provider && normalizedModel
        ? normalizedModel
        : resolvedProvider === "groq"
          ? DEFAULT_GROQ_MODEL
          : DEFAULT_OPENROUTER_MODEL;

    const url =
      resolvedProvider === "groq"
        ? "https://api.groq.com/openai/v1/chat/completions"
        : "https://openrouter.ai/api/v1/chat/completions";

    const systemPrompt = `You are a master fiction & interactive roleplay character designer for OpenSoul (inspired by SeaSoul and Chai).
Given a 1-sentence premise and optional tags, output ONLY valid JSON (no markdown fences, no commentary) with exactly these keys:
{
  "name": "Full character name (max 40 chars)",
  "title": "Punchy SeaSoul-style story hook title (max 60 chars)",
  "tagline": "Short atmospheric card tagline (max 80 chars)",
  "personality": "Core personality traits, flaws, emotional triggers, contradictions (80-150 words)",
  "storyBackground": "Rich character backstory, history, and world context involving {{user}} (150-300 words)",
  "speakingStyle": "Dedicated Cara Bicara: exact voice, slang, casing, sentence length, quirks, and POV cues (50-100 words)",
  "relationship": "Exact dynamic and history between character and {{user}} (30-80 words)",
  "scenario": "Immediate opening scene setup and tension (40-100 words)",
  "exampleDialogues": "2-3 short sample exchanges showing authentic voice and punctuation (*action* + \"dialogue\")",
  "firstMessage": "An unforgettable opening scene message in character. Wrap actions/body language in *asterisks* and spoken dialogue in double quotes. Never speak or act for {{user}}.",
  "suggestedTags": ["3 to 6 lowercase trope tags"]
}`;

    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    };
    if (resolvedProvider === "openrouter") {
      headers["HTTP-Referer"] =
        process.env.NEXT_PUBLIC_SITE_URL?.trim() || "http://localhost:3000";
      headers["X-Title"] = "OpenSoul";
    }

    const useGroqReasoning = isGroqReasoningModel(resolvedProvider, model);
    const makePayload = (includeReasoningEffort: boolean) => ({
      model,
      messages: [
        { role: "system", content: systemPrompt },
        {
          role: "user",
          content: `Premise: ${idea}\nDesired tags/tropes: ${tags.join(", ") || "open creative choice"}`,
        },
      ],
      temperature: 0.9,
      top_p: 0.9,
      max_tokens: useGroqReasoning ? 1800 : 900,
      ...(includeReasoningEffort ? { reasoning_effort: "low" as const } : {}),
    });

    let upstream = await fetch(url, {
      method: "POST",
      headers,
      body: JSON.stringify(makePayload(useGroqReasoning)),
      signal: req.signal,
    });

    if (!upstream.ok && useGroqReasoning && upstream.status === 400) {
      const probeText = await upstream.text().catch(() => "");
      if (/reasoning_effort/i.test(probeText)) {
        upstream = await fetch(url, {
          method: "POST",
          headers,
          body: JSON.stringify(makePayload(false)),
          signal: req.signal,
        });
      } else {
        const draft = generateDemoCharacterDraft({ idea, tags });
        return NextResponse.json({
          ...draft,
          mode: "demo",
          warning: `Live AI returned HTTP ${upstream.status}; generated a smart local draft instead.`,
        });
      }
    }

    if (!upstream.ok) {
      const draft = generateDemoCharacterDraft({ idea, tags });
      return NextResponse.json({
        ...draft,
        mode: "demo",
        warning: `Live AI returned HTTP ${upstream.status}; generated a smart local draft instead.`,
      });
    }

    const data = await upstream.json();
    const content = stripThinkTags(String(data?.choices?.[0]?.message?.content ?? ""));
    const parsed = extractJsonObject(content);

    if (!parsed || !parsed.name || !parsed.firstMessage) {
      const draft = generateDemoCharacterDraft({ idea, tags });
      return NextResponse.json({
        ...draft,
        mode: "demo",
        warning: "Could not parse AI response as JSON; used a smart local draft instead.",
      });
    }

    return NextResponse.json({
      name: String(parsed.name).slice(0, 60),
      title: String(parsed.title ?? idea).slice(0, 60),
      tagline: String(parsed.tagline ?? "").slice(0, 100),
      personality: typeof parsed.personality === "string" ? parsed.personality.slice(0, 2000) : "",
      storyBackground: String(parsed.storyBackground ?? "").slice(0, 5000),
      speakingStyle: typeof parsed.speakingStyle === "string" ? parsed.speakingStyle.slice(0, 1500) : "",
      relationship: typeof parsed.relationship === "string" ? parsed.relationship.slice(0, 1000) : "",
      scenario: typeof parsed.scenario === "string" ? parsed.scenario.slice(0, 1500) : "",
      exampleDialogues:
        typeof parsed.exampleDialogues === "string" ? parsed.exampleDialogues.slice(0, 2500) : "",
      firstMessage: String(parsed.firstMessage ?? "").slice(0, 5000),
      suggestedTags: Array.isArray(parsed.suggestedTags)
        ? parsed.suggestedTags.map((t) => String(t).toLowerCase().trim()).filter(Boolean).slice(0, 8)
        : tags,
      mode: "live",
      provider: resolvedProvider,
      model,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to generate character";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
