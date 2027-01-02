import { NextRequest } from "next/server";
import type {
  ActiveSceneState,
  AIProvider,
  AutonomousCharacterState,
  Character,
  CharacterMemoryRecord,
  ChatActionMode,
  ResponseLength,
  RetrievedMemoryBundle,
  UserPersona,
  UserStyleProfile,
  VibeMode,
} from "@/types";
import {
  RESPONSE_LENGTH_PRESETS,
  buildRoleplaySystemPrompt,
  detectFirstMessagePov,
  extractMentionedNames,
  getPrimaryCharacterName,
  replaceTemplateTokens,
} from "@/lib/promptBuilder";
import {
  advanceTimeOfDay,
  detectSceneStateCue,
  detectTimeSkipCue,
} from "@/lib/contextEngine";
import { isValidResponseLength, sanitizeUserStyleProfile } from "@/lib/styleStorage";
import {
  AI_HEADER_KEY,
  AI_HEADER_MODEL,
  AI_HEADER_PROVIDER,
  getGroqMinimalReasoningEffort,
} from "@/lib/aiHeaders";
import {
  DEFAULT_GROQ_MODEL,
  DEFAULT_OPENROUTER_MODEL,
  migrateLegacyGroqModel,
} from "@/data/seed";
import { ThinkTagStreamFilter } from "@/lib/thinkFilter";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface IncomingMessage {
  role: "user" | "assistant";
  content: string;
}

interface ChatRequestBody {
  character: Character;
  joinedCharacters?: Character[];
  persona?: UserPersona | null;
  messages: IncomingMessage[];
  vibeMode?: VibeMode;
  responseLength?: ResponseLength;
  userStyleProfile?: UserStyleProfile | null;
  userPersistentFacts?: string[];
  characterMemory?: CharacterMemoryRecord | null;
  retrievedMemories?: RetrievedMemoryBundle | null;
  activeScene?: ActiveSceneState | null;
  autonomousState?: AutonomousCharacterState | null;
  autonomousReopenCue?: string;
  actionMode?: ChatActionMode;
  temperature?: number;
  continueMode?: boolean;
  pinnedMemory?: string;
  autoSummary?: string;
}

interface UpstreamAttempt {
  provider: AIProvider;
  model: string;
  apiKey: string;
  url: string;
}

const MAX_HISTORY_MESSAGES = 28;
const MAX_HISTORY_ESTIMATED_TOKENS = 5000;

const GROQ_RATE_LIMIT_FALLBACKS = [
  "openai/gpt-oss-120b",
  "openai/gpt-oss-20b",
  "qwen/qwen3.8-27b",
];

const OPENROUTER_FREE_FALLBACKS = [
  DEFAULT_OPENROUTER_MODEL,
  "deepseek/deepseek-chat-v3-0324:free",
  "mistralai/mistral-small-3.1-24b-instruct:free",
];

function estimateTokens(text: string): number {
  return Math.ceil(text.length / 4);
}

/**
 * Keeps up to the last 28 messages while staying safely inside ~5,000
 * estimated tokens (always preserving the most recent message).
 */
type ApiMessage = { role: "system" | "user" | "assistant"; content: string };

function detectThirdPersonPronoun(character: Character): "He" | "She" {
  const narration = `${character.storyBackground || ""} ${character.firstMessage || ""}`
    .replace(/"[^"]*"/g, " ")
    .replace(/“[^”]*”/g, " ");
  const maleCount = (narration.match(/\b(he|him|his|himself)\b/gi) ?? []).length;
  const femaleCount = (narration.match(/\b(she|her|hers|herself)\b/gi) ?? []).length;
  return maleCount > femaleCount ? "He" : "She";
}

function buildChaiFewShotMessages(
  pov: "first" | "third" | "unknown",
  thirdPronoun: "He" | "She",
  wordRange: string
): ApiMessage[] {
  const isFirst = pov === "first";
  const subj = thirdPronoun;
  const poss = thirdPronoun === "He" ? "his" : "her";
  return [
    {
      role: "user",
      content: "Seriously, why are you staring at me like that?",
    },
    {
      role: "assistant",
      content: isFirst
        ? `*I roll my eyes, leaning against the wall with a teasing smirk.* "What, can't I look for a second? Relax, you're kinda cute when you get all flustered like that—seriously, stop making that face or I'm gonna laugh."`
        : `*${subj} rolls ${poss} eyes, leaning against the wall with a teasing smirk.* "What, can't I look for a second? Relax, you're kinda cute when you get all flustered like that—seriously, stop making that face or I'm gonna laugh."`,
    },
    {
      role: "user",
      content: "WHAT THE HELL?! Stop lying to me right now!!",
    },
    {
      role: "assistant",
      content: isFirst
        ? `*I whip around, heart hammering as I step right up to you.* "HEY—don't yell at me like that!! I'm NOT lying, are you kidding me right now?! Ask me straight up instead of blowing up!!"`
        : `*${subj} whips around, heart hammering as ${subj.toLowerCase()} steps right up to you.* "HEY—don't yell at me like that!! I'm NOT lying, are you kidding me right now?! Ask me straight up instead of blowing up!!"`,
    },
    {
      role: "system",
      content: `[END STYLE EXAMPLES — Real conversation starts next. Match ONLY the lively ${wordRange} rhythm, contractions, and emotion-matched typography—ignore example plot content.]`,
    },
  ];
}

function buildMoodEnergyHint(
  lastUserMsg: string,
  isChai: boolean,
  wordRange: string
): {
  hint: string;
  isIntense: boolean;
} {
  const letters = lastUserMsg.replace(/[^a-zA-Z]/g, "");
  const upperRatio =
    letters.length > 0
      ? (letters.match(/[A-Z]/g)?.length ?? 0) / letters.length
      : 0;
  const isYelling = upperRatio > 0.45 || /[?!]{2,}/.test(lastUserMsg);
  const angryKeywords =
    /\b(angry|furious|mad|hate|idiot|stupid|shut up|wtf|damn|hell|slap|cheat|liar|marah|benci|bodoh|gila|anjir|bangsat|diam|bohong|selingkuh|tampar)\b/i.test(
      lastUserMsg
    );
  const sadKeywords =
    /\b(cry|crying|cried|tears|sad|hurt|scared|afraid|sorry|leave me|broken|alone|heartbreak|nangis|menangis|sedih|sakit|takut|maaf|sendirian|hancur|kecewa)\b/i.test(
      lastUserMsg
    );
  const happyKeywords =
    /\b(love|lov+e+|miss you|happy|happ+y+|excited|yay|yess+|best|marry|kiss|hug|thank|amazing|awesome|cute|adorable|cinta|sayang|senang|seneng+|bahagia|peluk|cium|makasih|kangen|lucu|gemes|yeay)\b/i.test(
      lastUserMsg
    );

  // Prioritize angry/yelling > sad/vulnerable > happy/excited > default casual
  if (isYelling && happyKeywords && !angryKeywords) {
    return {
      isIntense: true,
      hint: `SCENE IS SUPER EXCITED/HAPPY/LOVING. Match with bubbly cheerful energy, stretched vowels & enthusiastic caps (LOVEEE, SOO HAPPYYY, YESS / SENENGGG BANGETTT), playful bounce, ${wordRange}! Do NOT flatten expressive spelling.`,
    };
  }
  if (isYelling || angryKeywords) {
    return {
      isIntense: true,
      hint: `USER IS YELLING/ANGRY/INTENSE. React immediately with raw emotion, ALL CAPS shouts, harsh punctuation (!!, ?!), fast spoken slang, ${wordRange}. NO calm poetic descriptions.`,
    };
  }
  if (sadKeywords) {
    return {
      isIntense: true,
      hint: `SCENE IS SAD/HURT/VULNERABLE. Use softer lowercase bursts, shaky stuttering hyphens (y-you, I-I / k-kamu), gentle drawn-out vowels, trailing .. or ..., and raw cracking emotion (${wordRange}). Do NOT flatten expressive spelling.`,
    };
  }
  if (happyKeywords) {
    return {
      isIntense: false,
      hint: `SCENE IS HAPPY/WARM/AFFECTIONATE. Match with cheerful playful energy, stretched vowels and enthusiastic caps when natural (LOVEEE, SOO HAPPYYY / SENENGGG BANGETTT), ${wordRange}. Do NOT flatten expressive spelling.`,
    };
  }
  return {
    isIntense: false,
    hint: isChai
      ? `Target ${wordRange}: expressive dialogue + crisp actions matching the chosen length. Use natural contractions, slang, and emotion-matched typography (ALL CAPS when loud, stuttering/lowercase/.. when hurt, stretched vowels when hyped). React directly to the user's exact words.`
      : `Target ${wordRange}: react directly to the user's exact words with natural contractions and emotion-matched typography.`,
  };
}

function flattenSystemMessages(messages: ApiMessage[]): ApiMessage[] {
  const systemParts: string[] = [];
  const nonSystem: ApiMessage[] = [];
  for (const m of messages) {
    if (m.role === "system") systemParts.push(m.content);
    else nonSystem.push(m);
  }
  if (systemParts.length === 0) return nonSystem;
  return [{ role: "system", content: systemParts.join("\n\n") }, ...nonSystem];
}

function trimContextHistory(messages: IncomingMessage[]): IncomingMessage[] {
  const sliced = messages.slice(-MAX_HISTORY_MESSAGES);
  let totalTokens = sliced.reduce((sum, m) => sum + estimateTokens(m.content), 0);

  while (sliced.length > 1 && totalTokens > MAX_HISTORY_ESTIMATED_TOKENS) {
    const dropped = sliced.shift();
    if (dropped) totalTokens -= estimateTokens(dropped.content);
  }
  return sliced;
}

function buildAttempts(
  requestedProvider: AIProvider,
  requestedModel: string,
  byokKey: string
): UpstreamAttempt[] {
  const attempts: UpstreamAttempt[] = [];
  const serverOpenRouter = process.env.OPENROUTER_API_KEY?.trim() ?? "";
  const serverGroq = process.env.GROQ_API_KEY?.trim() ?? "";
  const normalizedModel = requestedModel ? migrateLegacyGroqModel(requestedModel) : "";

  const pushUnique = (attempt: UpstreamAttempt) => {
    if (!attempt.apiKey) return;
    const exists = attempts.some(
      (a) =>
        a.provider === attempt.provider &&
        a.model === attempt.model &&
        a.apiKey === attempt.apiKey
    );
    if (!exists) attempts.push(attempt);
  };

  if (requestedProvider === "groq") {
    const groqKey = byokKey || serverGroq;
    const groqModel = normalizedModel || DEFAULT_GROQ_MODEL;
    if (groqKey) {
      pushUnique({
        provider: "groq",
        model: groqModel,
        apiKey: groqKey,
        url: "https://api.groq.com/openai/v1/chat/completions",
      });
      // Queue one fallback Groq model (skipping whichever model is primary) for HTTP 429 retry
      for (const fallbackModel of GROQ_RATE_LIMIT_FALLBACKS) {
        if (fallbackModel.toLowerCase() === groqModel.toLowerCase()) continue;
        pushUnique({
          provider: "groq",
          model: fallbackModel,
          apiKey: groqKey,
          url: "https://api.groq.com/openai/v1/chat/completions",
        });
      }
    }

    if (serverOpenRouter) {
      for (const fallbackModel of OPENROUTER_FREE_FALLBACKS) {
        pushUnique({
          provider: "openrouter",
          model: fallbackModel,
          apiKey: serverOpenRouter,
          url: "https://openrouter.ai/api/v1/chat/completions",
        });
      }
    }
  } else {
    const orKey = byokKey || serverOpenRouter;
    if (orKey) {
      const primaryModel = normalizedModel || OPENROUTER_FREE_FALLBACKS[0];
      pushUnique({
        provider: "openrouter",
        model: primaryModel,
        apiKey: orKey,
        url: "https://openrouter.ai/api/v1/chat/completions",
      });
      for (const fallbackModel of OPENROUTER_FREE_FALLBACKS) {
        pushUnique({
          provider: "openrouter",
          model: fallbackModel,
          apiKey: orKey,
          url: "https://openrouter.ai/api/v1/chat/completions",
        });
      }
    }
    if (serverGroq) {
      for (const groqModel of GROQ_RATE_LIMIT_FALLBACKS) {
        pushUnique({
          provider: "groq",
          model: groqModel,
          apiKey: serverGroq,
          url: "https://api.groq.com/openai/v1/chat/completions",
        });
      }
    }
  }

  return attempts;
}

function pipeOpenAiSseStream(
  upstreamBody: ReadableStream<Uint8Array>,
  meta: {
    provider: AIProvider;
    model: string;
    usingServerKey: boolean;
    sceneAction?: ChatActionMode;
    sceneStatus?: "active" | "winding_down" | "sleeping";
    nextTimeOfDay?: string;
    dividerLabel?: string;
  }
): Response {
  const encoder = new TextEncoder();
  const decoder = new TextDecoder();

  const stream = new ReadableStream({
    async start(controller) {
      const reader = upstreamBody.getReader();
      const thinkFilter = new ThinkTagStreamFilter();
      let buffer = "";
      let finishReason = "";

      const handleLine = (rawLine: string) => {
        const line = rawLine.trim();
        if (!line || !line.startsWith("data:")) return;
        const payload = line.slice(5).trim();
        if (!payload || payload === "[DONE]") return;
        try {
          const json = JSON.parse(payload);
          const choice = json?.choices?.[0];
          if (typeof choice?.finish_reason === "string" && choice.finish_reason) {
            finishReason = choice.finish_reason;
          }
          const rawDelta = choice?.delta?.content;
          if (typeof rawDelta === "string" && rawDelta.length > 0) {
            const cleanDelta = thinkFilter.push(rawDelta);
            if (cleanDelta.length > 0) {
              controller.enqueue(
                encoder.encode(`data: ${JSON.stringify({ delta: cleanDelta })}\n\n`)
              );
            }
          }
        } catch {
          // Ignore malformed partial SSE frames
        }
      };

      try {
        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });

          const lines = buffer.split("\n");
          buffer = lines.pop() ?? "";
          for (const rawLine of lines) handleLine(rawLine);
        }

        if (buffer.trim()) handleLine(buffer);

        const tail = thinkFilter.flush();
        if (tail.length > 0) {
          controller.enqueue(
            encoder.encode(`data: ${JSON.stringify({ delta: tail })}\n\n`)
          );
        }

        controller.enqueue(
          encoder.encode(
            `data: ${JSON.stringify({
              done: true,
              mode: "live",
              provider: meta.provider,
              model: meta.model,
              source: meta.usingServerKey ? "server" : "byok",
              truncated: finishReason === "length",
            })}\n\n`
          )
        );
        controller.enqueue(encoder.encode("data: [DONE]\n\n"));
      } catch (err) {
        const message = err instanceof Error ? err.message : "Stream interrupted";
        controller.enqueue(
          encoder.encode(`data: ${JSON.stringify({ error: message })}\n\n`)
        );
      } finally {
        controller.close();
        try {
          reader.releaseLock();
        } catch {
          // ignore
        }
      }
    },
  });

  return new Response(stream, {
    status: 200,
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-OpenSoul-Mode": "live",
      "X-OpenSoul-Provider": meta.provider,
      "X-OpenSoul-Model": meta.model,
      "X-OpenSoul-Key-Source": meta.usingServerKey ? "server" : "byok",
      ...(meta.sceneAction ? { "X-OpenSoul-Scene-Action": meta.sceneAction } : {}),
      ...(meta.sceneStatus ? { "X-OpenSoul-Scene-Status": meta.sceneStatus } : {}),
      ...(meta.nextTimeOfDay ? { "X-OpenSoul-Time-Of-Day": meta.nextTimeOfDay } : {}),
      ...(meta.dividerLabel ? { "X-OpenSoul-Divider": meta.dividerLabel } : {}),
    },
  });
}

function parseRetryAfterSeconds(rawText: string, headerVal: string | null): number | null {
  if (headerVal) {
    const asNum = Number(headerVal);
    if (Number.isFinite(asNum) && asNum > 0) {
      return Math.ceil(asNum);
    }
  }
  const minSecMatch = rawText.match(/try again in\s+(\d+)\s*m\s*([\d.]+)\s*s/i);
  if (minSecMatch) {
    return Math.ceil(Number(minSecMatch[1]) * 60 + Number(minSecMatch[2]));
  }
  const secMatch = rawText.match(/try again in\s+([\d.]+)\s*s/i);
  if (secMatch) {
    return Math.max(1, Math.ceil(Number(secMatch[1])));
  }
  const msMatch = rawText.match(/try again in\s+([\d.]+)\s*ms/i);
  if (msMatch) {
    return Math.max(1, Math.ceil(Number(msMatch[1]) / 1000));
  }
  return null;
}

function formatRateLimitMessage(retrySeconds: number | null): string {
  if (retrySeconds && retrySeconds > 0) {
    return `Rate limit sementara — coba kirim ulang dalam ~${retrySeconds} detik.`;
  }
  return "Rate limit sementara — coba kirim ulang sebentar lagi.";
}

function extractProviderError(rawText: string, fallbackStatus: number): string {
  try {
    const parsed = JSON.parse(rawText);
    const msg = String(parsed?.error?.message || parsed?.message || "");
    if (/rate limit|too many requests|tokens per minute|otpm|tpm/i.test(msg)) {
      return formatRateLimitMessage(parseRetryAfterSeconds(msg, null));
    }
    return msg || `Provider returned HTTP ${fallbackStatus}`;
  } catch {
    return `Provider returned HTTP ${fallbackStatus}`;
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as ChatRequestBody;
    if (!body?.character?.name) {
      return new Response(JSON.stringify({ error: "Character data is required." }), {
        status: 400,
        headers: { "Content-Type": "application/json" },
      });
    }

    const vibeMode: VibeMode =
      body.vibeMode === "chai" ||
      body.vibeMode === "short" ||
      body.vibeMode === "immersive" ||
      body.vibeMode === "detailed"
        ? body.vibeMode
        : "chai";

    const isChai = vibeMode === "chai";
    const sanitizedStyleProfile = body.userStyleProfile
      ? sanitizeUserStyleProfile(body.userStyleProfile)
      : null;
    const responseLength: ResponseLength = isValidResponseLength(body.responseLength)
      ? body.responseLength
      : sanitizedStyleProfile?.preferredResponseLength ?? "balanced";
    const lengthPreset = RESPONSE_LENGTH_PRESETS[responseLength];

    const parsedTemp = Number(body.temperature);
    const temperature = Math.max(
      0.1,
      Math.min(1.5, Number.isFinite(parsedTemp) ? parsedTemp : lengthPreset.temperature)
    );
    const topP = lengthPreset.topP;
    const freqPenalty = lengthPreset.frequencyPenalty;
    const presPenalty = lengthPreset.presencePenalty;
    const continueMode = Boolean(body.continueMode);

    const allCleanMessages = (body.messages ?? [])
      .filter((m) => (m.role === "user" || m.role === "assistant") && m.content?.trim())
      .map((m) => ({
        role: m.role,
        content: m.content.trim(),
      }));

    const sanitizedHistory = trimContextHistory(allCleanMessages);
    const lastHistoryMsg = sanitizedHistory[sanitizedHistory.length - 1];

    const charShortName = getPrimaryCharacterName(body.character.name);
    const userName = body.persona?.name?.trim() || "you";
    const recentMentionedNames = extractMentionedNames(sanitizedHistory, [
      charShortName,
      userName,
      ...(body.joinedCharacters ?? []).map((jc) => getPrimaryCharacterName(jc.name)),
    ]);

    const resolvedFirstMessage = body.character.firstMessage?.trim()
      ? replaceTemplateTokens(body.character.firstMessage, charShortName, userName)
      : "";
    const detectedPov = detectFirstMessagePov(resolvedFirstMessage, charShortName);
    const thirdPronoun = detectThirdPersonPronoun(body.character);

    // Dynamic Mood & Energy Detector + Scene State / Sleep / Time-Skip detection
    const lastUserMsg =
      !continueMode && lastHistoryMsg?.role === "user"
        ? lastHistoryMsg.content
        : "";
    const prevAssistantMsg = [...sanitizedHistory]
      .reverse()
      .find((m) => m.role === "assistant");

    const requestedActionMode: ChatActionMode =
      body.actionMode === "time_skip" ||
      body.actionMode === "continue" ||
      body.actionMode === "normal"
        ? body.actionMode
        : continueMode
          ? "continue"
          : "normal";

    const effectiveActionMode: ChatActionMode =
      requestedActionMode === "time_skip" ||
      (requestedActionMode === "normal" && detectTimeSkipCue(lastUserMsg))
        ? "time_skip"
        : requestedActionMode;

    const cueState = detectSceneStateCue(lastUserMsg, prevAssistantMsg?.content ?? "");
    const wasSleeping =
      Boolean(body.activeScene?.isSleeping) ||
      body.activeScene?.sceneStatus === "sleeping";
    const isSleepTurn =
      effectiveActionMode !== "time_skip" &&
      (cueState.isSleeping || (wasSleeping && !lastUserMsg.trim()));
    const effectiveSceneStatus: "active" | "winding_down" | "sleeping" =
      effectiveActionMode === "time_skip"
        ? "active"
        : isSleepTurn
          ? "sleeping"
          : cueState.sceneStatus;
    const skipTarget =
      effectiveActionMode === "time_skip"
        ? advanceTimeOfDay(body.activeScene?.timeOfDay ?? "")
        : null;

    const { hint: energyHint, isIntense } = buildMoodEnergyHint(
      lastUserMsg,
      isChai,
      lengthPreset.wordRange
    );

    const systemPrompt = buildRoleplaySystemPrompt({
      character: body.character,
      joinedCharacters: body.joinedCharacters ?? [],
      persona: body.persona ?? null,
      vibeMode,
      responseLength,
      userStyleProfile: sanitizedStyleProfile,
      userPersistentFacts: Array.isArray(body.userPersistentFacts)
        ? body.userPersistentFacts.filter((s): s is string => typeof s === "string").slice(0, 12)
        : [],
      characterMemory: body.characterMemory ?? null,
      retrievedMemories: body.retrievedMemories ?? null,
      activeScene: body.activeScene ?? null,
      autonomousState: body.autonomousState ?? null,
      actionMode: effectiveActionMode,
      isSleepTurn,
      timeSkipTarget: skipTarget?.nextTimeOfDay ?? "next morning",
      continueMode: continueMode || effectiveActionMode === "time_skip",
      latestUserMessage: lastUserMsg || undefined,
      pinnedMemory: typeof body.pinnedMemory === "string" ? body.pinnedMemory : undefined,
      autoSummary: typeof body.autoSummary === "string" ? body.autoSummary : undefined,
      recentMentionedNames,
    });

    // Anti-Question-Ending check on previous assistant message (skipped during sleep closure)
    const prevEndedWithQuestion =
      !isSleepTurn &&
      Boolean(prevAssistantMsg && /\?["”’)\s*]*$/.test(prevAssistantMsg.content.trim()));
    const antiQuestionNudge = prevEndedWithQuestion
      ? " Anti-question rule: your previous reply ended with a question — end THIS turn with a concrete action beat, statement, or reaction instead (do NOT end with '?')."
      : "";

    const apiMessages: ApiMessage[] = [
      { role: "system", content: systemPrompt },
      ...(isChai && !isSleepTurn && effectiveActionMode !== "time_skip"
        ? buildChaiFewShotMessages(detectedPov, thirdPronoun, lengthPreset.wordRange)
        : []),
    ];

    if (effectiveActionMode === "time_skip" && skipTarget) {
      apiMessages.push(...sanitizedHistory);
      apiMessages.push({
        role: "system",
        content: `TIME SKIP TO ${skipTarget.nextTimeOfDay.toUpperCase()}: Jump cleanly past the previous night/sleep. Do NOT repeat the sleeping moment. Start fresh with 1 brief scene-setting narration line + 1 natural morning/new-time beat in ${charShortName}'s unique voice.`,
      });
      apiMessages.push({
        role: "user",
        content:
          lastHistoryMsg?.role === "user" && lastUserMsg
            ? lastUserMsg
            : `(Time skip: jump directly to ${skipTarget.nextTimeOfDay}. Open cleanly in the new moment as ${charShortName} without speaking or acting for ${userName}.)`,
      });
    } else if (isSleepTurn && (continueMode || sanitizedHistory.length === 0 || lastHistoryMsg?.role !== "user")) {
      apiMessages.push(...sanitizedHistory);
      apiMessages.push({
        role: "system",
        content:
          "SILENT SLEEP CLOSURE: Output ONLY 1–2 short, calm narration sentences (~15–35 words) wrapped in *asterisks*. NO cheesy whispered dialogue, NO 'I love you', NO purple metaphors.",
      });
      apiMessages.push({
        role: "user",
        content: `(Quietly settle the scene into sleep as ${charShortName} using brief calm narration only. Do not force dialogue and do not act for ${userName}.)`,
      });
    } else if (continueMode) {
      apiMessages.push(...sanitizedHistory);
      if (isChai || prevEndedWithQuestion) {
        apiMessages.push({
          role: "system",
          content: `${energyHint}${antiQuestionNudge}`,
        });
      }
      apiMessages.push({
        role: "user",
        content:
          typeof body.autonomousReopenCue === "string" && body.autonomousReopenCue.trim()
            ? body.autonomousReopenCue.trim().slice(0, 500)
            : `(Continue right off your last beat as ${charShortName} with one immediate reaction and natural spoken line. Do not speak or act for ${userName}.)`,
      });
    } else if (sanitizedHistory.length === 0) {
      if (isChai) {
        apiMessages.push({ role: "system", content: energyHint });
      }
      apiMessages.push({
        role: "user",
        content: `(Begin the scene right in character with a quick visual beat and punchy spoken line.)`,
      });
    } else if (lastHistoryMsg?.role === "user") {
      apiMessages.push(...sanitizedHistory.slice(0, -1));
      if (isSleepTurn) {
        apiMessages.push({
          role: "system",
          content:
            "SILENT SLEEP CLOSURE: User/scene is going to sleep. Output ONLY 1–2 short, calm narration sentences (~15–35 words) wrapped in *asterisks*. NO cheesy whispered dialogue, NO 'I love you', NO purple metaphors.",
        });
      } else if (isChai || isIntense || prevEndedWithQuestion) {
        apiMessages.push({
          role: "system",
          content: `${energyHint}${antiQuestionNudge}`,
        });
      }
      apiMessages.push(lastHistoryMsg);
    } else {
      apiMessages.push(...sanitizedHistory);
    }

    const requestedProviderRaw = req.headers.get(AI_HEADER_PROVIDER)?.toLowerCase();
    const requestedProvider: AIProvider =
      requestedProviderRaw === "openrouter" ? "openrouter" : "groq";
    const requestedModel = req.headers.get(AI_HEADER_MODEL)?.trim() ?? "";
    const byokKey = req.headers.get(AI_HEADER_KEY)?.trim() ?? "";

    const attempts = buildAttempts(requestedProvider, requestedModel, byokKey);

    if (attempts.length === 0) {
      return new Response(
        JSON.stringify({
          code: "NO_API_KEY",
          error:
            "No API key configured yet. Add a free Groq or OpenRouter key in Settings to start live roleplay.",
        }),
        {
          status: 503,
          headers: {
            "Content-Type": "application/json",
            "X-OpenSoul-Mode": "no-key",
          },
        }
      );
    }

    let lastErrorStatus = 502;
    let lastErrorMessage = "Upstream AI provider failed to respond.";
    let sawRateLimit = false;
    let lastRetryAfterSec: number | null = null;
    let groq429Count = 0;

    for (const attempt of attempts) {
      // On Groq HTTP 429, retry ONCE against a fallback Groq model (skipping failed model)
      if (attempt.provider === "groq" && groq429Count >= 2) {
        continue;
      }

      const headers: Record<string, string> = {
        "Content-Type": "application/json",
        Authorization: `Bearer ${attempt.apiKey}`,
      };

      if (attempt.provider === "openrouter") {
        headers["HTTP-Referer"] =
          process.env.NEXT_PUBLIC_SITE_URL?.trim() || "http://localhost:3000";
        headers["X-Title"] = "OpenSoul";
      }

      const minimalEffort = getGroqMinimalReasoningEffort(attempt.provider, attempt.model);
      // 3-tier response length caps (140 Short / 220 Balanced / 340 Detailed); tight 95 on silent sleep closure
      const maxTokens = isSleepTurn ? Math.min(lengthPreset.maxTokens, 95) : lengthPreset.maxTokens;

      const makePayload = (opts: {
        reasoningEffort: "none" | "low" | null;
        includePenalties: boolean;
        flattenSystem: boolean;
      }) => ({
        model: attempt.model,
        messages: opts.flattenSystem ? flattenSystemMessages(apiMessages) : apiMessages,
        temperature,
        top_p: topP,
        max_tokens: maxTokens,
        stream: true,
        ...(opts.includePenalties
          ? { frequency_penalty: freqPenalty, presence_penalty: presPenalty }
          : {}),
        ...(opts.reasoningEffort ? { reasoning_effort: opts.reasoningEffort } : {}),
      });

      let reasoningEffort = minimalEffort;
      let includePenalties = true;
      let flattenSystem = false;

      try {
        let upstream = await fetch(attempt.url, {
          method: "POST",
          headers,
          body: JSON.stringify(makePayload({ reasoningEffort, includePenalties, flattenSystem })),
          signal: req.signal,
        });

        // Gracefully strip unsupported optional params / mid-history system roles and retry once
        if (!upstream.ok && upstream.status === 400) {
          const probeText = await upstream.text().catch(() => "");
          const rejectsReasoning =
            Boolean(reasoningEffort) && /reasoning_effort/i.test(probeText);
          const rejectsPenalties =
            includePenalties && /(frequency_penalty|presence_penalty)/i.test(probeText);
          const rejectsMidSystem =
            !flattenSystem &&
            apiMessages.slice(1).some((m) => m.role === "system") &&
            /(system|role|alternat)/i.test(probeText);

          if (rejectsReasoning || rejectsPenalties || rejectsMidSystem) {
            if (rejectsReasoning) {
              // If "none" was rejected, step cleanly to disabled (omitted)
              reasoningEffort = null;
            }
            if (rejectsPenalties) includePenalties = false;
            if (rejectsMidSystem) flattenSystem = true;
            upstream = await fetch(attempt.url, {
              method: "POST",
              headers,
              body: JSON.stringify(
                makePayload({ reasoningEffort, includePenalties, flattenSystem })
              ),
              signal: req.signal,
            });
          } else {
            lastErrorStatus = upstream.status || 400;
            lastErrorMessage = extractProviderError(probeText, lastErrorStatus);
            continue;
          }
        }

        if (!upstream.ok || !upstream.body) {
          lastErrorStatus = upstream.status || 502;
          const errText = await upstream.text().catch(() => "");
          if (upstream.status === 429) {
            sawRateLimit = true;
            const parsedSec = parseRetryAfterSeconds(
              errText,
              upstream.headers.get("retry-after")
            );
            if (parsedSec !== null) lastRetryAfterSec = parsedSec;
            lastErrorMessage = formatRateLimitMessage(lastRetryAfterSec);
            if (attempt.provider === "groq") {
              groq429Count += 1;
            }
            continue;
          }
          lastErrorMessage = extractProviderError(errText, lastErrorStatus);
          if (upstream.status === 401 && attempt.apiKey === byokKey && attempts.length === 1) {
            break;
          }
          continue;
        }

        const usingServerKey = !byokKey || attempt.apiKey !== byokKey;
        return pipeOpenAiSseStream(upstream.body, {
          provider: attempt.provider,
          model: attempt.model,
          usingServerKey,
          sceneAction: effectiveActionMode,
          sceneStatus: effectiveSceneStatus,
          nextTimeOfDay: skipTarget?.nextTimeOfDay,
          dividerLabel: skipTarget?.dividerLabel,
        });
      } catch (fetchErr) {
        if (req.signal.aborted) {
          return new Response(null, { status: 499 });
        }
        lastErrorMessage =
          fetchErr instanceof Error ? fetchErr.message : "Network error reaching provider.";
      }
    }

    if (sawRateLimit || lastErrorStatus === 429) {
      return new Response(
        JSON.stringify({
          error: formatRateLimitMessage(lastRetryAfterSec),
          code: "RATE_LIMITED",
        }),
        {
          status: 429,
          headers: {
            "Content-Type": "application/json",
            ...(lastRetryAfterSec ? { "Retry-After": String(lastRetryAfterSec) } : {}),
          },
        }
      );
    }

    return new Response(
      JSON.stringify({
        error: lastErrorMessage,
        hint: "Check your API key or switch model in Settings / Scene Drawer.",
      }),
      {
        status: lastErrorStatus === 401 ? 401 : 502,
        headers: { "Content-Type": "application/json" },
      }
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unexpected server error";
    return new Response(JSON.stringify({ error: message }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  }
}
