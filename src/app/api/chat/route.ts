import { NextRequest } from "next/server";
import type { AIProvider, Character, UserPersona, VibeMode } from "@/types";
import { buildRoleplaySystemPrompt, getVibeMaxTokens } from "@/lib/promptBuilder";
import { generateDemoRoleplayReply } from "@/lib/demoEngine";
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
  temperature?: number;
  continueMode?: boolean;
}

interface UpstreamAttempt {
  provider: AIProvider;
  model: string;
  apiKey: string;
  url: string;
}

const OPENROUTER_FREE_FALLBACKS = [
  DEFAULT_OPENROUTER_MODEL,
  "deepseek/deepseek-chat-v3-0324:free",
  "mistralai/mistral-small-3.1-24b-instruct:free",
];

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
      (a) => a.provider === attempt.provider && a.model === attempt.model && a.apiKey === attempt.apiKey
    );
    if (!exists) attempts.push(attempt);
  };

  if (requestedProvider === "groq") {
    const groqKey = byokKey || serverGroq;
    // Always respect the exact model selected by the user (including slugs with `/`)
    const groqModel = normalizedModel || DEFAULT_GROQ_MODEL;
    pushUnique({
      provider: "groq",
      model: groqModel,
      apiKey: groqKey,
      url: "https://api.groq.com/openai/v1/chat/completions",
    });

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
    if (serverGroq) {
      pushUnique({
        provider: "groq",
        model: DEFAULT_GROQ_MODEL,
        apiKey: serverGroq,
        url: "https://api.groq.com/openai/v1/chat/completions",
      });
    }
  }

  return attempts;
}

function createDemoStreamResponse(text: string): Response {
  const encoder = new TextEncoder();
  const chunks = text.match(/.{1,14}(\s|$)|\S+/g) ?? [text];
  let cancelled = false;

  const stream = new ReadableStream({
    async start(controller) {
      try {
        for (const chunk of chunks) {
          if (cancelled) return;
          controller.enqueue(
            encoder.encode(`data: ${JSON.stringify({ delta: chunk })}\n\n`)
          );
          await new Promise((r) => setTimeout(r, 22));
        }
        if (cancelled) return;
        controller.enqueue(
          encoder.encode(
            `data: ${JSON.stringify({
              done: true,
              mode: "demo",
              provider: "demo",
              model: "opensoul-offline-demo",
            })}\n\n`
          )
        );
        controller.enqueue(encoder.encode("data: [DONE]\n\n"));
      } catch {
        // Stream cancelled by client
      } finally {
        if (!cancelled) {
          try {
            controller.close();
          } catch {
            // ignore already closed
          }
        }
      }
    },
    cancel() {
      cancelled = true;
    },
  });

  return new Response(stream, {
    status: 200,
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-OpenSoul-Mode": "demo",
      "X-OpenSoul-Provider": "demo",
      "X-OpenSoul-Model": "opensoul-offline-demo",
    },
  });
}

function pipeOpenAiSseStream(
  upstreamBody: ReadableStream<Uint8Array>,
  meta: { provider: AIProvider; model: string }
): Response {
  const encoder = new TextEncoder();
  const decoder = new TextDecoder();

  const stream = new ReadableStream({
    async start(controller) {
      const reader = upstreamBody.getReader();
      const thinkFilter = new ThinkTagStreamFilter();
      let buffer = "";
      try {
        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });

          const lines = buffer.split("\n");
          buffer = lines.pop() ?? "";

          for (const rawLine of lines) {
            const line = rawLine.trim();
            if (!line || !line.startsWith("data:")) continue;
            const payload = line.slice(5).trim();
            if (payload === "[DONE]") {
              continue;
            }
            try {
              const json = JSON.parse(payload);
              const rawDelta = json?.choices?.[0]?.delta?.content;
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
          }
        }

        // Process any trailing SSE frame without a final newline
        const trailingLine = buffer.trim();
        if (trailingLine.startsWith("data:")) {
          const payload = trailingLine.slice(5).trim();
          if (payload && payload !== "[DONE]") {
            try {
              const json = JSON.parse(payload);
              const rawDelta = json?.choices?.[0]?.delta?.content;
              if (typeof rawDelta === "string" && rawDelta.length > 0) {
                const cleanDelta = thinkFilter.push(rawDelta);
                if (cleanDelta.length > 0) {
                  controller.enqueue(
                    encoder.encode(`data: ${JSON.stringify({ delta: cleanDelta })}\n\n`)
                  );
                }
              }
            } catch {
              // Ignore malformed trailing SSE frame
            }
          }
        }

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
    },
  });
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
      body.vibeMode === "short" || body.vibeMode === "detailed"
        ? body.vibeMode
        : "immersive";
    const parsedTemp = Number(body.temperature);
    const temperature = Math.max(
      0.1,
      Math.min(1.5, Number.isFinite(parsedTemp) ? parsedTemp : 0.7)
    );
    const continueMode = Boolean(body.continueMode);

    // Clean history while guaranteeing the latest user message is never dropped or buried
    const allCleanMessages = (body.messages ?? [])
      .filter((m) => (m.role === "user" || m.role === "assistant") && m.content?.trim())
      .map((m) => ({
        role: m.role,
        content: m.content.trim(),
      }));

    const MAX_HISTORY = 20;
    const sanitizedHistory = allCleanMessages.slice(-MAX_HISTORY);
    const latestUserMsgObj = [...allCleanMessages]
      .reverse()
      .find((m) => m.role === "user");
    const lastHistoryMsg = sanitizedHistory[sanitizedHistory.length - 1];
    if (
      !continueMode &&
      latestUserMsgObj &&
      lastHistoryMsg?.role !== "user" &&
      allCleanMessages[allCleanMessages.length - 1]?.role === "user"
    ) {
      sanitizedHistory.push(allCleanMessages[allCleanMessages.length - 1]);
    }

    const systemPrompt = buildRoleplaySystemPrompt({
      character: body.character,
      joinedCharacters: body.joinedCharacters ?? [],
      persona: body.persona ?? null,
      vibeMode,
      continueMode,
      latestUserMessage:
        !continueMode && lastHistoryMsg?.role === "user"
          ? lastHistoryMsg.content
          : undefined,
    });

    const userName = body.persona?.name?.trim() || "the user";
    const apiMessages: Array<{ role: "system" | "user" | "assistant"; content: string }> = [
      { role: "system", content: systemPrompt },
      ...sanitizedHistory,
    ];

    if (continueMode) {
      apiMessages.push({
        role: "user",
        content: `(Continue briefly from your last beat as ${body.character.name} with *action* + "dialogue". Do not speak or act for ${userName}. Obey the word limit.)`,
      });
    } else if (sanitizedHistory.length === 0) {
      apiMessages.push({
        role: "user",
        content: `(Begin the scene in character with crisp *action* + "dialogue".)`,
      });
    }

    const requestedProviderRaw = req.headers.get(AI_HEADER_PROVIDER)?.toLowerCase();
    const requestedProvider: AIProvider =
      requestedProviderRaw === "groq" ? "groq" : "openrouter";
    const requestedModel = req.headers.get(AI_HEADER_MODEL)?.trim() ?? "";
    const byokKey = req.headers.get(AI_HEADER_KEY)?.trim() ?? "";

    const attempts = buildAttempts(requestedProvider, requestedModel, byokKey);

    if (attempts.length === 0) {
      const lastUserMsg = latestUserMsgObj?.content ?? "";
      const demoReply = generateDemoRoleplayReply({
        characterName: body.character.name,
        characterTitle: body.character.title,
        tags: body.character.tags ?? [],
        userName: body.persona?.name?.trim() || "you",
        lastUserMessage: lastUserMsg,
        vibeMode,
        continueMode,
        joinedNames: (body.joinedCharacters ?? []).map((c) => c.name),
        turnIndex: sanitizedHistory.length,
      });
      return createDemoStreamResponse(demoReply);
    }

    let lastErrorStatus = 502;
    let lastErrorMessage = "Upstream AI provider failed to respond.";

    for (const attempt of attempts) {
      const headers: Record<string, string> = {
        "Content-Type": "application/json",
        Authorization: `Bearer ${attempt.apiKey}`,
      };

      if (attempt.provider === "openrouter") {
        headers["HTTP-Referer"] =
          process.env.NEXT_PUBLIC_SITE_URL?.trim() || "http://localhost:3000";
        headers["X-Title"] = "OpenSoul";
      }

      const useGroqReasoning = isGroqReasoningModel(attempt.provider, attempt.model);
      const maxTokens = getVibeMaxTokens(vibeMode, useGroqReasoning);

      const makePayload = (includeReasoningEffort: boolean) => ({
        model: attempt.model,
        messages: apiMessages,
        temperature,
        max_tokens: maxTokens,
        top_p: 0.9,
        frequency_penalty: 0.18,
        presence_penalty: 0.15,
        stream: true,
        ...(includeReasoningEffort ? { reasoning_effort: "low" as const } : {}),
      });

      try {
        let upstream = await fetch(attempt.url, {
          method: "POST",
          headers,
          body: JSON.stringify(makePayload(useGroqReasoning)),
          signal: req.signal,
        });

        // Graceful retry if a specific model variant rejects reasoning_effort
        if (!upstream.ok && useGroqReasoning && upstream.status === 400) {
          const probeText = await upstream.text().catch(() => "");
          if (/reasoning_effort/i.test(probeText)) {
            upstream = await fetch(attempt.url, {
              method: "POST",
              headers,
              body: JSON.stringify(makePayload(false)),
              signal: req.signal,
            });
          } else {
            lastErrorStatus = upstream.status || 400;
            try {
              const parsed = JSON.parse(probeText);
              lastErrorMessage =
                parsed?.error?.message || parsed?.message || `Provider returned HTTP ${lastErrorStatus}`;
            } catch {
              lastErrorMessage = `Provider returned HTTP ${lastErrorStatus}`;
            }
            continue;
          }
        }

        if (!upstream.ok || !upstream.body) {
          lastErrorStatus = upstream.status || 502;
          const errText = await upstream.text().catch(() => "");
          try {
            const parsed = JSON.parse(errText);
            lastErrorMessage =
              parsed?.error?.message || parsed?.message || `Provider returned HTTP ${lastErrorStatus}`;
          } catch {
            lastErrorMessage = `Provider returned HTTP ${lastErrorStatus}`;
          }
          // Stop retrying if the user provided an explicitly invalid key (401) with no fallback provider
          if (upstream.status === 401 && attempt.apiKey === byokKey && attempts.length === 1) {
            break;
          }
          continue;
        }

        return pipeOpenAiSseStream(upstream.body, {
          provider: attempt.provider,
          model: attempt.model,
        });
      } catch (fetchErr) {
        if (req.signal.aborted) {
          return new Response(null, { status: 499 });
        }
        lastErrorMessage =
          fetchErr instanceof Error ? fetchErr.message : "Network error reaching provider.";
      }
    }

    return new Response(
      JSON.stringify({
        error: lastErrorMessage,
        hint: "Check your free API key or switch model in Settings / Quick Drawer.",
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
