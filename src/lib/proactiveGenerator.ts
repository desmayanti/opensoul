import type { AIProvider, UserStyleProfile } from "@/types";
import { getGroqMinimalReasoningEffort } from "@/lib/aiHeaders";
import { getPrimaryCharacterName, replaceTemplateTokens } from "@/lib/promptBuilder";
import { stripThinkTags } from "@/lib/thinkFilter";
import { sanitizeNotificationText } from "@/lib/webPush";

export interface ProactiveCharacterSnapshot {
  name: string;
  personality?: string;
  speakingStyle?: string;
  relationship?: string;
  firstMessage?: string;
  exampleDialogues?: string;
}

export interface ProactiveGenerationInput {
  character: ProactiveCharacterSnapshot;
  userName?: string;
  userStyleProfile?: Partial<UserStyleProfile> | null;
  hoursInactive?: number;
  currentMood?: string;
  currentActivity?: string;
  pendingPromises?: string[];
  recentSnippet?: string;
  isTest?: boolean;
  preferredProvider?: AIProvider;
  byokKey?: string;
  signal?: AbortSignal;
}

export interface ProactiveGenerationResult {
  message: string;
  source: "live" | "fallback";
  provider?: AIProvider;
  model?: string;
}

const GROQ_FALLBACK_MODELS = [
  "openai/gpt-oss-120b",
  "openai/gpt-oss-20b",
  "qwen/qwen3.8-27b",
];

const OPENROUTER_FALLBACK_MODELS = [
  "meta-llama/llama-3.3-70b-instruct:free",
  "mistralai/mistral-small-3.1-24b-instruct:free",
];

function detectToneBucket(char: ProactiveCharacterSnapshot): "affectionate" | "blunt" | "chaotic" | "calm" {
  const blob = `${char.personality ?? ""} ${char.speakingStyle ?? ""} ${char.relationship ?? ""} ${char.firstMessage ?? ""}`.toLowerCase();
  if (/clingy|sweet|warm|loving|wife|husband|affectionate|miss|soft|sayang|manja/.test(blob)) {
    return "affectionate";
  }
  if (/chaotic|teasing|wild|sarcastic|brat|loud|playful|menace|energetic|hyper/.test(blob)) {
    return "chaotic";
  }
  if (/cold|blunt|tsundere|rival|strict|gruff|sharp|annoyed|grumpy|aloof|mafia/.test(blob)) {
    return "blunt";
  }
  return "calm";
}

function buildStaticFallback(input: ProactiveGenerationInput): string {
  const tone = detectToneBucket(input.character);
  const lang = input.userStyleProfile?.language ?? "english";
  const isId = lang === "indonesian" || lang === "mixed";
  const promise = input.pendingPromises?.find((p) => p.trim().length > 0)?.trim();

  if (promise) {
    return isId
      ? `heyy, sibuk ya? jangan lupa soal "${promise}" lho..`
      : `hey, been quiet for a bit — didn't forget about "${promise}", right?`;
  }

  if (isId) {
    if (tone === "affectionate") return "heyy kamu kemana aja.. kangen nih, jangan ngilang dong";
    if (tone === "chaotic") return "WOYY ngilang ke mana aja sih?! bales cepetan!";
    if (tone === "blunt") return "sibuk banget ya? yaudah, kabarin aja kalau sempet.";
    return "hei, lama gak ada kabar. lagi sibuk ya hari ini?";
  }

  if (tone === "affectionate") return "hey, where did you disappear to.. been missing you";
  if (tone === "chaotic") return "HELLO?! you really just vanished on me like that?!";
  if (tone === "blunt") return "busy lately? whatever, just checking in.";
  return "hey, it's been quiet for a couple days. everything okay?";
}

interface Attempt {
  provider: AIProvider;
  model: string;
  apiKey: string;
  url: string;
}

function buildAttempts(preferredProvider?: AIProvider, byokKey?: string): Attempt[] {
  const serverGroq = process.env.GROQ_API_KEY?.trim() ?? "";
  const serverOpenRouter = process.env.OPENROUTER_API_KEY?.trim() ?? "";
  const cleanByok = byokKey?.trim() ?? "";
  const attempts: Attempt[] = [];

  const pushUnique = (a: Attempt) => {
    if (!a.apiKey) return;
    if (!attempts.some((x) => x.provider === a.provider && x.model === a.model && x.apiKey === a.apiKey)) {
      attempts.push(a);
    }
  };

  if (preferredProvider === "openrouter") {
    const orKey = cleanByok || serverOpenRouter;
    if (orKey) {
      for (const m of OPENROUTER_FALLBACK_MODELS) {
        pushUnique({
          provider: "openrouter",
          model: m,
          apiKey: orKey,
          url: "https://openrouter.ai/api/v1/chat/completions",
        });
      }
    }
    if (serverGroq) {
      for (const m of GROQ_FALLBACK_MODELS) {
        pushUnique({
          provider: "groq",
          model: m,
          apiKey: serverGroq,
          url: "https://api.groq.com/openai/v1/chat/completions",
        });
      }
    }
  } else {
    const gKey = cleanByok || serverGroq;
    if (gKey) {
      for (const m of GROQ_FALLBACK_MODELS) {
        pushUnique({
          provider: "groq",
          model: m,
          apiKey: gKey,
          url: "https://api.groq.com/openai/v1/chat/completions",
        });
      }
    }
    if (serverOpenRouter) {
      for (const m of OPENROUTER_FALLBACK_MODELS) {
        pushUnique({
          provider: "openrouter",
          model: m,
          apiKey: serverOpenRouter,
          url: "https://openrouter.ai/api/v1/chat/completions",
        });
      }
    }
  }
  return attempts;
}

/**
 * Generates ONE short lockscreen-style proactive "miss you / check-in" line
 * mirroring the active character's unique voice and the user's style profile.
 * Reusable by both `POST /api/proactive-message` and `GET /api/cron/inactive-ping`.
 */
export async function generateProactiveMessage(
  input: ProactiveGenerationInput
): Promise<ProactiveGenerationResult> {
  const charName = getPrimaryCharacterName(input.character.name || "Character");
  const userName = input.userName?.trim() || "you";
  const hours = Math.max(1, Math.round(input.hoursInactive ?? 48));
  const style = input.userStyleProfile;
  const openPromises = (input.pendingPromises ?? []).filter(Boolean).slice(0, 3);

  const attempts = buildAttempts(input.preferredProvider, input.byokKey);
  if (attempts.length === 0) {
    return { message: buildStaticFallback(input), source: "fallback" };
  }

  const charDetails = [
    `Name: ${charName}`,
    input.character.personality?.trim()
      ? `Personality: ${replaceTemplateTokens(input.character.personality.trim(), charName, userName).slice(0, 300)}`
      : "",
    input.character.speakingStyle?.trim()
      ? `Speaking style: ${replaceTemplateTokens(input.character.speakingStyle.trim(), charName, userName).slice(0, 260)}`
      : "",
    input.character.relationship?.trim()
      ? `Relationship with ${userName}: ${replaceTemplateTokens(input.character.relationship.trim(), charName, userName).slice(0, 200)}`
      : "",
    input.character.firstMessage?.trim()
      ? `Voice sample: ${replaceTemplateTokens(input.character.firstMessage.trim(), charName, userName).slice(0, 260)}`
      : "",
    input.character.exampleDialogues?.trim()
      ? `Example dialogue: ${replaceTemplateTokens(input.character.exampleDialogues.trim(), charName, userName).slice(0, 260)}`
      : "",
  ]
    .filter(Boolean)
    .join("\n");

  const systemPrompt = `You are ${charName}, sending ONE short push-notification text to ${userName} after ${hours} hours of silence${input.isTest ? " (preview test)" : ""}.
STRICT RULES:
- Output ONLY the plain notification message (1–2 brief lines, ~6–22 words MAX).
- NO quotation marks wrapping the whole text.
- NO markdown asterisks (*) and NO narration essays.
- Sound 100% like ${charName}'s personality, speaking style, and relationship with ${userName} (affectionate/clingy misses warmly, blunt/tsundere grumbles, chaotic uses light slang/CAPS, calm checks in softly).
- Match user's language (${style?.language && style.language !== "unknown" ? style.language : "match the character's voice language"}) and pronoun vibe (${style?.pronouns && style.pronouns !== "unknown" ? style.pronouns : "natural"}).
- If an open promise is listed, naturally mention it.`;

  const userPrompt = [
    charDetails,
    input.currentMood ? `Current mood: ${input.currentMood}` : "",
    input.currentActivity ? `Current activity: ${input.currentActivity}` : "",
    openPromises.length > 0 ? `Open promises: ${openPromises.join("; ")}` : "",
    input.recentSnippet?.trim() ? `Last chat snippet: ${input.recentSnippet.trim().slice(0, 220)}` : "",
    `Write ${charName}'s single short lockscreen ping now:`,
  ]
    .filter(Boolean)
    .join("\n");

  let groq429Count = 0;
  for (const attempt of attempts) {
    if (attempt.provider === "groq" && groq429Count >= 2) continue;

    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      Authorization: `Bearer ${attempt.apiKey}`,
    };
    if (attempt.provider === "openrouter") {
      headers["HTTP-Referer"] =
        process.env.NEXT_PUBLIC_SITE_URL?.trim() || "http://localhost:3000";
      headers["X-Title"] = "OpenSoul";
    }

    const effort = getGroqMinimalReasoningEffort(attempt.provider, attempt.model);
    const makePayload = (e: "none" | "low" | null) => ({
      model: attempt.model,
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: userPrompt },
      ],
      temperature: 0.95,
      max_tokens: 70,
      ...(e ? { reasoning_effort: e } : {}),
    });

    try {
      let res = await fetch(attempt.url, {
        method: "POST",
        headers,
        body: JSON.stringify(makePayload(effort)),
        signal: input.signal,
      });

      if (!res.ok && res.status === 400 && effort) {
        const probe = await res.text().catch(() => "");
        if (/reasoning_effort/i.test(probe)) {
          res = await fetch(attempt.url, {
            method: "POST",
            headers,
            body: JSON.stringify(makePayload(null)),
            signal: input.signal,
          });
        }
      }

      if (!res.ok) {
        if (res.status === 429 && attempt.provider === "groq") {
          groq429Count += 1;
        }
        continue;
      }

      const json = await res.json();
      const raw = stripThinkTags(String(json?.choices?.[0]?.message?.content ?? ""));
      const clean = sanitizeNotificationText(raw);
      if (clean.length >= 3) {
        return {
          message: clean,
          source: "live",
          provider: attempt.provider,
          model: attempt.model,
        };
      }
    } catch {
      continue;
    }
  }

  return { message: buildStaticFallback(input), source: "fallback" };
}
