import { NextRequest, NextResponse } from "next/server";
import type {
  ActiveSceneState,
  AIProvider,
  AutonomousCharacterState,
  MemoryConsolidationPatch,
  RelationshipMemoryRecord,
  StoryMemoryEvent,
  WorldMemoryEntity,
} from "@/types";
import {
  AI_HEADER_KEY,
  AI_HEADER_PROVIDER,
  getGroqMinimalReasoningEffort,
} from "@/lib/aiHeaders";
import { getPrimaryCharacterName } from "@/lib/promptBuilder";
import { stripThinkTags } from "@/lib/thinkFilter";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface ConsolidateBody {
  characterName: string;
  userName?: string;
  messages: Array<{ role: "user" | "assistant"; content: string }>;
  existingStory?: StoryMemoryEvent[];
  existingWorld?: WorldMemoryEntity[];
  existingRelationship?: RelationshipMemoryRecord;
  existingScene?: ActiveSceneState;
  existingAutonomy?: AutonomousCharacterState;
  pinnedMemory?: string;
}

const FAST_GROQ_MODEL = "openai/gpt-oss-20b";
const FAST_OPENROUTER_MODEL = "mistralai/mistral-small-3.1-24b-instruct:free";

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
    const body = (await req.json()) as ConsolidateBody;
    const rawMsgs = Array.isArray(body?.messages) ? body.messages : [];
    const charName = getPrimaryCharacterName(body?.characterName || "Character");
    const userName = body?.userName?.trim() || "User";

    const transcript = rawMsgs
      .filter(
        (m) =>
          m &&
          (m.role === "user" || m.role === "assistant") &&
          typeof m.content === "string" &&
          m.content.trim()
      )
      .slice(-20)
      .map(
        (m) =>
          `${m.role === "user" ? userName : charName}: ${m.content.trim().slice(0, 320)}`
      );

    if (transcript.length === 0) {
      return NextResponse.json({ ok: false, skipped: true, reason: "empty" });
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
      model = FAST_GROQ_MODEL;
      url = "https://api.groq.com/openai/v1/chat/completions";
    } else if (requestedProvider === "groq" && byokKey) {
      provider = "groq";
      apiKey = byokKey;
      model = FAST_GROQ_MODEL;
      url = "https://api.groq.com/openai/v1/chat/completions";
    } else if (requestedProvider === "openrouter" && byokKey) {
      provider = "openrouter";
      apiKey = byokKey;
      model = FAST_OPENROUTER_MODEL;
      url = "https://openrouter.ai/api/v1/chat/completions";
    } else if (serverOpenRouter) {
      provider = "openrouter";
      apiKey = serverOpenRouter;
      model = FAST_OPENROUTER_MODEL;
      url = "https://openrouter.ai/api/v1/chat/completions";
    }

    if (!provider || !apiKey) {
      return NextResponse.json({ ok: false, skipped: true, reason: "no-key" });
    }

    const existingContext = [
      body.pinnedMemory?.trim() ? `PINNED USER FACTS: ${body.pinnedMemory.trim().slice(0, 400)}` : "",
      body.existingRelationship
        ? `EXISTING RELATIONSHIP: label="${body.existingRelationship.label}", trust=${body.existingRelationship.trust}, affection=${body.existingRelationship.affection}, tension=${body.existingRelationship.tension}, notes=${JSON.stringify(
            (body.existingRelationship.notes ?? []).slice(0, 8).map((n) => ({ id: n.id, category: n.category, text: n.text, status: n.status }))
          )}`
        : "",
      Array.isArray(body.existingStory) && body.existingStory.length > 0
        ? `EXISTING STORY EVENTS: ${JSON.stringify(
            body.existingStory.slice(0, 12).map((e) => ({ id: e.id, summary: e.summary, status: e.status }))
          )}`
        : "",
      Array.isArray(body.existingWorld) && body.existingWorld.length > 0
        ? `EXISTING WORLD ENTITIES: ${JSON.stringify(
            body.existingWorld.slice(0, 12).map((w) => ({ id: w.id, category: w.category, name: w.name, details: w.details }))
          )}`
        : "",
      body.existingScene
        ? `EXISTING SCENE: ${JSON.stringify({
            location: body.existingScene.location,
            timeOfDay: body.existingScene.timeOfDay,
            currentSituation: body.existingScene.currentSituation,
            unresolvedThreads: body.existingScene.unresolvedThreads,
            doesNotKnow: body.existingScene.knowledgeBoundaries.charDoesNotKnow,
          })}`
        : "",
      body.existingAutonomy
        ? `EXISTING AUTONOMY: ${JSON.stringify({
            mood: body.existingAutonomy.currentMood,
            activity: body.existingAutonomy.currentActivity,
            openPromises: body.existingAutonomy.pendingPromises.filter((p) => p.status === "open"),
          })}`
        : "",
    ]
      .filter(Boolean)
      .join("\n");

    const systemPrompt = `You consolidate 5 structured memory layers + active scene + character live state for an AI roleplay between ${charName} and ${userName}.
Return ONLY compact valid JSON with upserts/updates/resolutions (DO NOT duplicate existing entries — reuse "id" to update or resolve). Omit unchanged keys:
{
  "userFactsUpsert": ["short persistent user fact"],
  "characterLearnedNotesUpsert": ["short evolving note about ${charName}"],
  "characterMoodBaseline": "optional 1-2 word mood",
  "relationshipPatch": {
    "label": "short label if changed",
    "trustDelta": 0,
    "affectionDelta": 0,
    "tensionDelta": 0,
    "noteUpserts": [{ "id": "optional", "category": "joke|nickname|milestone|conflict|promise|other", "text": "short note", "importance": 1-5, "status": "active|resolved" }]
  },
  "storyUpserts": [{ "id": "optional", "summary": "concise event", "keywords": ["word"], "importance": 1-5, "status": "active|resolved" }],
  "storyResolutions": ["existing event id to mark resolved"],
  "worldUpserts": [{ "id": "optional", "category": "place|job_school|family|npc|rule", "name": "short name", "details": "concise detail", "keywords": ["word"] }],
  "scenePatch": {
    "activeSpeakers": ["names"],
    "location": "short place",
    "timeOfDay": "short time/vibe",
    "currentSituation": "1-line situation",
    "lastCharacterAction": "last concrete action",
    "charKnowsAdd": ["fact ${charName} explicitly learned"],
    "charDoesNotKnowAdd": ["secret ${charName} must NOT know yet"],
    "charDoesNotKnowRemove": ["secret now revealed"],
    "unresolvedThreads": ["open thread"]
  },
  "autonomyPatch": {
    "currentMood": "1-2 word mood",
    "moodReason": "brief reason",
    "energy": 0-100,
    "currentActivity": "what ${charName} is doing right now",
    "promiseUpserts": [{ "id": "optional", "text": "short promise", "dueHint": "optional", "status": "open|kept|broken" }]
  }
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
          content: `${existingContext}\n\nRECENT TRANSCRIPT:\n${transcript.join("\n")}\n\nReturn compact JSON patch now:`,
        },
      ],
      temperature: 0.15,
      max_tokens: 720,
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
      return NextResponse.json({
        ok: false,
        skipped: true,
        status: upstream.status,
      });
    }

    const data = await upstream.json();
    const rawContent = String(data?.choices?.[0]?.message?.content ?? "");
    const parsed = extractJsonObject(rawContent);
    if (!parsed) {
      return NextResponse.json({ ok: false, skipped: true, reason: "parse" });
    }

    const patch: MemoryConsolidationPatch = parsed as MemoryConsolidationPatch;
    return NextResponse.json({ ok: true, patch, provider, model });
  } catch {
    return NextResponse.json({ ok: false, skipped: true });
  }
}
