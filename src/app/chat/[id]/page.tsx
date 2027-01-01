"use client";

import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import {
  ArrowLeft,
  Check,
  ChevronLeft,
  ChevronRight,
  FastForward,
  Pencil,
  RefreshCw,
  Send,
  SlidersHorizontal,
  Sparkles,
  Square,
  Trash2,
  X,
} from "lucide-react";
import type { Character, ChatMessage, ConversationSession } from "@/types";
import { useApp } from "@/context/AppContext";
import { useToast } from "@/context/ToastContext";
import { Avatar } from "@/components/Avatar";
import { AuthGate, AuthSplashScreen } from "@/components/AuthGate";
import { RpMessageText } from "@/components/RpMessageText";
import { QuickSettingsDrawer } from "@/components/QuickSettingsDrawer";
import { buildAIHeaders } from "@/lib/aiHeaders";
import { VIBE_CONFIGS, replaceTemplateTokens } from "@/lib/promptBuilder";
import { stripThinkTags } from "@/lib/thinkFilter";
import { cn, getActiveMessageText, uid } from "@/lib/utils";

function ChatRoomInner() {
  const params = useParams<{ id: string }>();
  const searchParams = useSearchParams();
  const router = useRouter();
  const rawId = params?.id ?? "";
  const isNewRoute = rawId === "new";
  const characterIdParam = searchParams.get("characterId") ?? "";

  const {
    isHydrated,
    personas,
    settings,
    profile,
    getChatById,
    getCharacterById,
    createDraftSession,
    commitSession,
    updateChatSettings,
    setChatMessages,
    resetChat,
  } = useApp();
  const { showToast } = useToast();

  const [draftSession, setDraftSession] = useState<ConversationSession | null>(null);
  const [promotedSessionId, setPromotedSessionId] = useState<string | null>(null);
  const activeSessionIdRef = useRef<string | null>(null);
  const draftInitForCharRef = useRef<string | null>(null);

  const [input, setInput] = useState("");
  const [isStreaming, setIsStreaming] = useState(false);
  const [streamingMsgId, setStreamingMsgId] = useState<string | null>(null);
  const [editingMsgId, setEditingMsgId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState("");
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [lastModeLabel, setLastModeLabel] = useState<"live" | "demo" | null>(null);
  const [activeModelLabel, setActiveModelLabel] = useState("");

  const abortRef = useRef<AbortController | null>(null);
  const scrollEndRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  // Initialize an unpersisted fresh draft session when entering /chat/new?characterId=<id>
  useEffect(() => {
    if (!isHydrated || !isNewRoute || !characterIdParam) return;
    if (promotedSessionId) return;
    if (draftInitForCharRef.current === characterIdParam && draftSession) return;
    const fresh = createDraftSession(characterIdParam);
    if (fresh) {
      draftInitForCharRef.current = characterIdParam;
      setDraftSession(fresh);
      activeSessionIdRef.current = null;
    }
  }, [isHydrated, isNewRoute, characterIdParam, promotedSessionId, draftSession, createDraftSession]);

  // Legacy redirect: if a URL points directly to a characterId (not a sessionId), launch a fresh draft
  useEffect(() => {
    if (!isHydrated || isNewRoute || promotedSessionId) return;
    const directSession = getChatById(rawId);
    if (directSession) {
      activeSessionIdRef.current = directSession.id;
      return;
    }
    const maybeCharacter = getCharacterById(rawId);
    if (maybeCharacter) {
      router.replace(`/chat/new?characterId=${encodeURIComponent(maybeCharacter.id)}`);
    }
  }, [isHydrated, isNewRoute, rawId, promotedSessionId, getChatById, getCharacterById, router]);

  // Active persisted session (either opened by /chat/[sessionId] or newly promoted from /chat/new)
  const persistedChat = useMemo(() => {
    if (promotedSessionId) return getChatById(promotedSessionId);
    if (isNewRoute) return undefined;
    return getChatById(rawId);
  }, [isNewRoute, promotedSessionId, rawId, getChatById]);

  const isDraft = Boolean(!persistedChat && isNewRoute && draftSession);
  const chat = persistedChat ?? draftSession ?? undefined;

  const character = chat ? getCharacterById(chat.characterId) : undefined;
  const joinedCharacters = useMemo(() => {
    if (!character) return [];
    return character.joinedCharacterIds
      .map((id) => getCharacterById(id))
      .filter((c): c is Character => Boolean(c));
  }, [character, getCharacterById]);

  const activePersona = useMemo(() => {
    if (!chat) return personas[0] ?? null;
    return personas.find((p) => p.id === chat.personaId) ?? personas[0] ?? null;
  }, [chat, personas]);

  // Auto-scroll when messages arrive
  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: isStreaming ? "auto" : "smooth" });
  }, [chat?.messages.length, isStreaming]);

  // Clean up active stream on unmount
  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  if (!isHydrated) {
    return <AuthSplashScreen label="Opening scene..." />;
  }

  // Prevent flashing "Storyline not found" during draft initialization or legacy characterId redirect
  if (
    !chat &&
    ((isNewRoute && characterIdParam && !promotedSessionId && Boolean(getCharacterById(characterIdParam))) ||
      (!isNewRoute && Boolean(getCharacterById(rawId))))
  ) {
    return <AuthSplashScreen label="Opening scene..." />;
  }

  if (!chat || !character) {
    return (
      <div className="flex h-dvh flex-col items-center justify-center gap-4 bg-background px-6 text-center">
        <p className="font-display text-xl font-bold text-slate-50">
          Storyline not found
        </p>
        <p className="text-sm text-zinc-400">
          This session may have been deleted or the character link is invalid.
        </p>
        <Link
          href="/"
          className="rounded-full bg-accent-primary px-5 py-2.5 text-sm font-semibold text-slate-50 hover:bg-accent-hover"
        >
          Back to Explore
        </Link>
      </div>
    );
  }

  /**
   * Promotes an unpersisted draft session into IndexedDB/localStorage right before
   * the user's first message or Continue action, replacing the URL seamlessly to
   * `/chat/[sessionId]` without aborting the live SSE stream.
   */
  const ensureSessionCommitted = (extraMessages?: ChatMessage[]): string => {
    const existingId = activeSessionIdRef.current ?? persistedChat?.id;
    if (existingId && !isDraft) {
      if (extraMessages && extraMessages.length > 0) {
        setChatMessages(existingId, (prev) => [...prev, ...extraMessages]);
      }
      return existingId;
    }

    const now = new Date().toISOString();
    const committed: ConversationSession = {
      ...chat,
      messages: [...chat.messages, ...(extraMessages ?? [])],
      updatedAt: now,
    };
    activeSessionIdRef.current = committed.id;
    setPromotedSessionId(committed.id);
    setDraftSession(committed);
    commitSession(committed);

    if (typeof window !== "undefined") {
      window.history.replaceState(null, "", `/chat/${committed.id}`);
    }
    return committed.id;
  };

  const applyDrawerSettings = (
    patch: Partial<
      Pick<
        ConversationSession,
        "title" | "personaId" | "vibeMode" | "temperature" | "modelOverride" | "providerOverride"
      >
    >
  ) => {
    if (isDraft) {
      setDraftSession((prev) =>
        prev ? { ...prev, ...patch, updatedAt: new Date().toISOString() } : prev
      );
      return;
    }
    updateChatSettings(chat.id, patch);
  };

  const handleStartNewStoryline = () => {
    abortRef.current?.abort();
    setIsStreaming(false);
    setStreamingMsgId(null);
    setEditingMsgId(null);
    setInput("");
    setLastModeLabel(null);
    setActiveModelLabel("");

    // If currently inside a persisted /chat/[sessionId] route, navigate cleanly
    // to /chat/new?characterId=... so Next.js route params reset properly.
    if (!isNewRoute) {
      draftInitForCharRef.current = null;
      activeSessionIdRef.current = null;
      setPromotedSessionId(null);
      setDraftSession(null);
      router.push(`/chat/new?characterId=${encodeURIComponent(character.id)}`);
      showToast(`Started a new storyline with ${character.name}`, "success");
      return;
    }

    const fresh = createDraftSession(character.id);
    if (!fresh) return;
    draftInitForCharRef.current = character.id;
    activeSessionIdRef.current = null;
    setPromotedSessionId(null);
    setDraftSession(fresh);
    if (typeof window !== "undefined") {
      window.history.replaceState(
        null,
        "",
        `/chat/new?characterId=${encodeURIComponent(character.id)}`
      );
    }
    showToast(`Started a new storyline with ${character.name}`, "success");
  };

  const runCompletion = async (opts: {
    sessionId: string;
    historyMessages: Array<{ role: "user" | "assistant"; content: string }>;
    targetAssistantMsgId?: string;
    appendVariant?: boolean;
    continueMode?: boolean;
  }) => {
    if (isStreaming) return;

    const controller = new AbortController();
    abortRef.current = controller;
    setIsStreaming(true);

    const msgId = opts.targetAssistantMsgId ?? uid("msg");
    setStreamingMsgId(msgId);

    const now = new Date().toISOString();

    if (opts.appendVariant && opts.targetAssistantMsgId) {
      setChatMessages(opts.sessionId, (prev) =>
        prev.map((m) =>
          m.id === opts.targetAssistantMsgId
            ? {
                ...m,
                variants: [...m.variants, ""],
                activeVariantIndex: m.variants.length,
                updatedAt: now,
              }
            : m
        )
      );
    } else {
      const placeholder: ChatMessage = {
        id: msgId,
        role: "assistant",
        variants: [""],
        activeVariantIndex: 0,
        createdAt: now,
        updatedAt: now,
      };
      setChatMessages(opts.sessionId, (prev) => [...prev, placeholder]);
    }

    let accumulated = "";
    let isDemoResponse = false;

    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: buildAIHeaders(settings, {
          provider: chat.providerOverride,
          model: chat.modelOverride,
        }),
        body: JSON.stringify({
          character,
          joinedCharacters,
          persona: activePersona,
          messages: opts.historyMessages,
          vibeMode: chat.vibeMode,
          temperature: chat.temperature,
          continueMode: Boolean(opts.continueMode),
        }),
        signal: controller.signal,
      });

      if (!res.ok || !res.body) {
        let errorMsg = `Request failed (${res.status})`;
        try {
          const errJson = await res.json();
          errorMsg = errJson?.error || errorMsg;
        } catch {
          // ignore
        }
        throw new Error(errorMsg);
      }

      const modeHeader = res.headers.get("X-OpenSoul-Mode");
      const modelHeader = res.headers.get("X-OpenSoul-Model") || "";
      const providerHeader = res.headers.get("X-OpenSoul-Provider") || "";
      isDemoResponse = modeHeader === "demo";
      setLastModeLabel(isDemoResponse ? "demo" : "live");
      setActiveModelLabel(
        isDemoResponse
          ? "Offline Demo Mode (add free API key in Settings for live AI)"
          : `${providerHeader} · ${modelHeader}`
      );

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      const applyText = (text: string, markDemo?: boolean) => {
        if (controller.signal.aborted) return;
        setChatMessages(opts.sessionId, (prev) =>
          prev.map((m) => {
            if (m.id !== msgId) return m;
            const nextVariants = [...m.variants];
            nextVariants[m.activeVariantIndex] = text;
            return {
              ...m,
              variants: nextVariants,
              isDemo: markDemo ?? m.isDemo,
              updatedAt: new Date().toISOString(),
            };
          })
        );
      };

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";

        for (const rawLine of lines) {
          const line = rawLine.trim();
          if (!line.startsWith("data:")) continue;
          const payload = line.slice(5).trim();
          if (!payload || payload === "[DONE]") continue;
          let evt: { delta?: unknown; error?: unknown } | null = null;
          try {
            evt = JSON.parse(payload) as { delta?: unknown; error?: unknown };
          } catch {
            // Ignore partial/malformed SSE JSON frame
            continue;
          }
          if (typeof evt?.delta === "string") {
            accumulated += evt.delta;
            applyText(stripThinkTags(accumulated), isDemoResponse);
          } else if (evt?.error) {
            throw new Error(String(evt.error));
          }
        }
      }

      if (!controller.signal.aborted && !stripThinkTags(accumulated).trim()) {
        applyText("*Silence lingers for a heartbeat — try regenerating this reply.*", isDemoResponse);
      }
    } catch (err) {
      const cleanupEmptyPlaceholder = () => {
        if (accumulated.trim()) return;
        setChatMessages(opts.sessionId, (prev) => {
          return prev
            .map((m) => {
              if (m.id !== msgId) return m;
              if (opts.appendVariant && m.variants.length > 1) {
                const nextVariants = m.variants.slice(0, -1);
                return {
                  ...m,
                  variants: nextVariants,
                  activeVariantIndex: Math.max(0, nextVariants.length - 1),
                };
              }
              return m;
            })
            .filter((m) => {
              if (m.id === msgId && !opts.appendVariant) {
                return false;
              }
              return true;
            });
        });
      };

      if ((err as { name?: string })?.name === "AbortError") {
        cleanupEmptyPlaceholder();
        showToast("Generation stopped", "info");
      } else {
        const message = err instanceof Error ? err.message : "Could not generate response";
        showToast(message, "error");
        cleanupEmptyPlaceholder();
      }
    } finally {
      setIsStreaming(false);
      setStreamingMsgId(null);
      abortRef.current = null;
    }
  };

  const handleSend = async () => {
    const trimmed = input.trim();
    if (!trimmed || isStreaming) return;

    const now = new Date().toISOString();
    const userMsg: ChatMessage = {
      id: uid("msg"),
      role: "user",
      variants: [trimmed],
      activeVariantIndex: 0,
      createdAt: now,
      updatedAt: now,
    };

    const nextHistory = [
      ...chat.messages.map((m) => ({
        role: m.role,
        content: getActiveMessageText(m),
      })),
      { role: "user" as const, content: trimmed },
    ];

    setInput("");
    if (textareaRef.current) {
      textareaRef.current.style.height = "auto";
    }

    const sessionId = ensureSessionCommitted([userMsg]);
    await runCompletion({ sessionId, historyMessages: nextHistory });
  };

  const handleContinue = async () => {
    if (isStreaming) return;
    const history = chat.messages.map((m) => ({
      role: m.role,
      content: getActiveMessageText(m),
    }));
    const sessionId = ensureSessionCommitted();
    await runCompletion({ sessionId, historyMessages: history, continueMode: true });
  };

  const handleRegenerate = async (messageIndex: number) => {
    if (isStreaming) return;
    const target = chat.messages[messageIndex];
    if (!target || target.role !== "assistant") return;

    const historyBefore = chat.messages.slice(0, messageIndex).map((m) => ({
      role: m.role,
      content: getActiveMessageText(m),
    }));

    const sessionId = ensureSessionCommitted();
    await runCompletion({
      sessionId,
      historyMessages: historyBefore,
      targetAssistantMsgId: target.id,
      appendVariant: true,
    });
  };

  const handleSwipeVariant = (msgId: string, direction: -1 | 1) => {
    if (isDraft) {
      setDraftSession((prev) =>
        prev
          ? {
              ...prev,
              messages: prev.messages.map((m) => {
                if (m.id !== msgId) return m;
                const nextIdx = m.activeVariantIndex + direction;
                if (nextIdx < 0 || nextIdx >= m.variants.length) return m;
                return { ...m, activeVariantIndex: nextIdx };
              }),
            }
          : prev
      );
      return;
    }
    setChatMessages(chat.id, (prev) =>
      prev.map((m) => {
        if (m.id !== msgId) return m;
        const nextIdx = m.activeVariantIndex + direction;
        if (nextIdx < 0 || nextIdx >= m.variants.length) return m;
        return { ...m, activeVariantIndex: nextIdx };
      })
    );
  };

  const handleStartEdit = (msg: ChatMessage) => {
    setEditingMsgId(msg.id);
    setEditDraft(getActiveMessageText(msg));
  };

  const handleSaveEdit = (msgId: string) => {
    const clean = editDraft.trim();
    if (!clean) {
      showToast("Message cannot be empty", "error");
      return;
    }
    const updater = (prev: ChatMessage[]) =>
      prev.map((m) => {
        if (m.id !== msgId) return m;
        const nextVariants = [...m.variants];
        nextVariants[m.activeVariantIndex] = clean;
        return {
          ...m,
          variants: nextVariants,
          updatedAt: new Date().toISOString(),
        };
      });

    if (isDraft) {
      setDraftSession((prev) =>
        prev ? { ...prev, messages: updater(prev.messages) } : prev
      );
    } else {
      setChatMessages(chat.id, updater);
    }
    setEditingMsgId(null);
    setEditDraft("");
    showToast("Message updated", "success");
  };

  const handleDeleteMessage = (msgId: string) => {
    if (isStreaming && streamingMsgId === msgId) {
      abortRef.current?.abort();
    }
    if (isDraft) {
      setDraftSession((prev) =>
        prev ? { ...prev, messages: prev.messages.filter((m) => m.id !== msgId) } : prev
      );
    } else {
      setChatMessages(chat.id, (prev) => prev.filter((m) => m.id !== msgId));
    }
    showToast("Message deleted", "info");
  };

  const handleReset = () => {
    abortRef.current?.abort();
    if (isDraft) {
      const userName =
        activePersona?.name?.trim() || profile.displayName?.trim() || "you";
      const openingText = replaceTemplateTokens(
        character.firstMessage,
        character.name,
        userName
      );
      const now = new Date().toISOString();
      setDraftSession((prev) =>
        prev
          ? {
              ...prev,
              messages: [
                {
                  id: uid("msg"),
                  role: "assistant",
                  variants: [openingText],
                  activeVariantIndex: 0,
                  createdAt: now,
                  updatedAt: now,
                },
              ],
              updatedAt: now,
            }
          : prev
      );
    } else {
      resetChat(chat.id);
    }
    showToast("Scene reset to opening message", "info");
  };

  const handleStopStream = () => {
    abortRef.current?.abort();
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      void handleSend();
    }
  };

  const vibeMeta = VIBE_CONFIGS[chat.vibeMode] ?? VIBE_CONFIGS.immersive;

  return (
    <div className="relative flex h-dvh w-full flex-col overflow-hidden bg-background">
      {/* Full-Screen Immersive Character Portrait Backdrop */}
      <div className="pointer-events-none fixed inset-0 z-0 overflow-hidden">
        <Avatar
          src={character.avatarUrl}
          alt={character.name}
          className="h-full w-full"
          imgClassName="scale-105 object-cover object-top opacity-45 blur-xs sm:opacity-38 sm:blur-[6px]"
        />
        <div
          className="absolute inset-0"
          style={{
            background:
              "radial-gradient(circle at 50% 18%, rgba(7,7,9,0.22) 0%, rgba(7,7,9,0.78) 62%, #070709 100%)",
          }}
        />
        <div className="absolute inset-0 bg-linear-to-b from-background/70 via-background/35 to-background/95" />
      </div>

      {/* Top Glass Header */}
      <header className="relative z-20 flex shrink-0 items-center justify-between gap-3 border-b border-white/8 bg-surface/65 px-3 py-2.5 backdrop-blur-xl sm:px-5">
        <div className="flex min-w-0 items-center gap-2.5">
          <Link
            href="/chats"
            aria-label="Back to chats"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-white/10 bg-black/35 text-zinc-100 transition hover:bg-white/15"
          >
            <ArrowLeft className="h-4.5 w-4.5" />
          </Link>

          <div className="flex shrink-0 -space-x-2.5">
            <Avatar
              src={character.avatarUrl}
              alt={character.name}
              className="h-10 w-10 rounded-full border-2 border-accent-border/70 shadow-md"
              fallbackClassName="text-xs"
            />
            {joinedCharacters.map((jc) => (
              <Avatar
                key={jc.id}
                src={jc.avatarUrl}
                alt={jc.name}
                className="h-10 w-10 rounded-full border-2 border-surface shadow-md"
                fallbackClassName="text-xs"
              />
            ))}
          </div>

          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <h1 className="truncate font-display text-[15px] font-bold text-slate-50 sm:text-base">
                {character.name}
                {joinedCharacters.length > 0 && (
                  <span className="ml-1 font-sans text-xs font-normal text-[#E2B8B8]">
                    +{joinedCharacters.map((j) => j.name.split(" ")[0]).join(", ")}
                  </span>
                )}
              </h1>
              {chat.title?.trim() && (
                <span className="hidden shrink-0 rounded-full border border-accent-border/55 bg-accent-burgundy/55 px-2 py-0.5 text-[10px] font-medium text-[#EFE0E0] sm:inline">
                  {chat.title}
                </span>
              )}
            </div>
            <div className="flex items-center gap-2 text-[11px] text-zinc-300/85">
              <span className="truncate">
                {vibeMeta.shortLabel}
                {activePersona ? ` · as ${activePersona.name}` : ""}
              </span>
              {isDraft && (
                <span className="shrink-0 rounded-full border border-white/10 bg-white/6 px-1.5 py-px text-[9.5px] font-semibold uppercase tracking-wide text-zinc-300">
                  New
                </span>
              )}
              {lastModeLabel && (
                <span
                  className={cn(
                    "shrink-0 rounded-full px-1.5 py-px text-[9.5px] font-semibold uppercase tracking-wide",
                    lastModeLabel === "live"
                      ? "bg-emerald-500/20 text-emerald-300"
                      : "bg-accent-burgundy/80 text-[#EFE0E0]"
                  )}
                >
                  {lastModeLabel}
                </span>
              )}
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setDrawerOpen(true)}
          aria-label="Scene quick settings"
          className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full border border-white/12 bg-black/40 px-3 text-xs font-medium text-zinc-100 backdrop-blur-md transition hover:border-accent-border/70 hover:bg-white/10"
        >
          <SlidersHorizontal className="h-3.5 w-3.5 text-accent-hover" />
          <span className="hidden sm:inline">Scene</span>
        </button>
      </header>

      {/* Non-intrusive Demo Notice when no API key responded live */}
      {lastModeLabel === "demo" && (
        <div className="relative z-20 mx-auto mt-2 flex w-[calc(100%-1.5rem)] max-w-3xl items-center justify-between gap-2 rounded-2xl border border-accent-border/45 bg-[#180A0B]/88 px-3.5 py-2 text-[11.5px] text-zinc-200 backdrop-blur-xl">
          <span className="flex items-center gap-1.5 truncate">
            <Sparkles className="h-3.5 w-3.5 shrink-0 text-accent-hover" />
            <span className="truncate">
              Offline Demo replies active — add a free OpenRouter/Groq key for real AI!
            </span>
          </span>
          <Link
            href="/settings"
            className="shrink-0 font-semibold text-[#E2B8B8] hover:text-slate-50"
          >
            Add Key →
          </Link>
        </div>
      )}

      {/* Scrollable Message Thread */}
      <div className="relative z-10 flex-1 overflow-y-auto px-3 pb-4 pt-4 sm:px-6">
        <div className="mx-auto flex max-w-3xl flex-col gap-4">
          {chat.messages.map((msg, idx) => {
            const isUser = msg.role === "user";
            const rawText = getActiveMessageText(msg);
            const activeUserName =
              activePersona?.name?.trim() || profile.displayName?.trim() || "you";
            const text = replaceTemplateTokens(rawText, character.name, activeUserName);
            const isThisStreaming = isStreaming && streamingMsgId === msg.id;
            const isEditing = editingMsgId === msg.id;
            const hasMultipleVariants = msg.variants.length > 1;
            const isLastAssistant =
              !isUser && idx === chat.messages.length - 1;

            return (
              <div
                key={msg.id}
                className={cn(
                  "group flex gap-2.5 animate-[fadeSlideUp_0.22s_ease-out]",
                  isUser ? "justify-end" : "justify-start"
                )}
              >
                {!isUser && (
                  <Avatar
                    src={character.avatarUrl}
                    alt={character.name}
                    className="mt-1 h-8 w-8 shrink-0 rounded-full border border-white/15 shadow-md sm:h-9 sm:w-9"
                    fallbackClassName="text-[11px]"
                  />
                )}

                <div
                  className={cn(
                    "flex max-w-[88%] flex-col sm:max-w-[80%]",
                    isUser ? "items-end" : "items-start"
                  )}
                >
                  <span className="mb-1 px-1 text-[11px] font-semibold tracking-wide text-zinc-300/80">
                    {isUser ? activePersona?.name || "You" : character.name}
                  </span>

                  <div
                    className={cn(
                      "w-full rounded-2xl px-4 py-3 shadow-xl",
                      isUser
                        ? "glass-bubble-user rounded-tr-sm text-slate-50"
                        : "glass-bubble-ai rounded-tl-sm text-zinc-100"
                    )}
                  >
                    {isEditing ? (
                      <div className="space-y-2.5">
                        <textarea
                          rows={Math.max(3, Math.min(10, Math.ceil(editDraft.length / 60)))}
                          value={editDraft}
                          onChange={(e) => setEditDraft(e.target.value)}
                          autoFocus
                          className="w-full resize-y rounded-xl border border-white/20 bg-black/45 p-2.5 text-sm leading-relaxed text-slate-50 outline-none focus:border-accent"
                        />
                        <div className="flex justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setEditingMsgId(null)}
                            className="inline-flex items-center gap-1 rounded-lg bg-white/10 px-2.5 py-1 text-xs font-medium text-zinc-200 hover:bg-white/20"
                          >
                            <X className="h-3 w-3" />
                            Cancel
                          </button>
                          <button
                            type="button"
                            onClick={() => handleSaveEdit(msg.id)}
                            className="inline-flex items-center gap-1 rounded-lg bg-accent-primary px-3 py-1 text-xs font-semibold text-slate-50 hover:bg-accent-hover"
                          >
                            <Check className="h-3 w-3" />
                            Save
                          </button>
                        </div>
                      </div>
                    ) : isThisStreaming && !text ? (
                      <div className="flex items-center gap-1.5 py-1.5">
                        <span className="typing-dot h-2 w-2 rounded-full bg-accent-hover" />
                        <span className="typing-dot h-2 w-2 rounded-full bg-accent-hover" />
                        <span className="typing-dot h-2 w-2 rounded-full bg-accent-hover" />
                      </div>
                    ) : (
                      <RpMessageText
                        text={text}
                        isUser={isUser}
                        isStreaming={isThisStreaming}
                      />
                    )}
                  </div>

                  {!isEditing && !isThisStreaming && (
                    <div
                      className={cn(
                        "mt-1.5 flex flex-wrap items-center gap-1 px-1 transition-opacity",
                        isLastAssistant || hasMultipleVariants
                          ? "opacity-100"
                          : "opacity-70 group-hover:opacity-100"
                      )}
                    >
                      {!isUser && hasMultipleVariants && (
                        <div className="mr-1 inline-flex items-center gap-0.5 rounded-full border border-white/10 bg-black/50 px-1 py-0.5 text-[11px] font-medium text-zinc-200 backdrop-blur-md">
                          <button
                            type="button"
                            onClick={() => handleSwipeVariant(msg.id, -1)}
                            disabled={msg.activeVariantIndex === 0}
                            aria-label="Previous reply"
                            className="rounded-full p-0.5 hover:bg-white/15 disabled:opacity-30"
                          >
                            <ChevronLeft className="h-3 w-3" />
                          </button>
                          <span className="min-w-[2.1rem] text-center tabular-nums">
                            {msg.activeVariantIndex + 1} / {msg.variants.length}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleSwipeVariant(msg.id, 1)}
                            disabled={msg.activeVariantIndex === msg.variants.length - 1}
                            aria-label="Next reply"
                            className="rounded-full p-0.5 hover:bg-white/15 disabled:opacity-30"
                          >
                            <ChevronRight className="h-3 w-3" />
                          </button>
                        </div>
                      )}

                      {!isUser && (
                        <button
                          type="button"
                          onClick={() => handleRegenerate(idx)}
                          disabled={isStreaming}
                          title="Reroll / Regenerate reply"
                          className="inline-flex items-center gap-1 rounded-full border border-white/10 bg-black/45 px-2.5 py-1 text-[11px] font-medium text-zinc-300 backdrop-blur-md transition hover:border-accent-border/70 hover:text-[#EFE0E0] disabled:opacity-40"
                        >
                          <RefreshCw className="h-3 w-3" />
                          <span>Reroll</span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => handleStartEdit(msg)}
                        title="Edit message"
                        className="inline-flex items-center gap-1 rounded-full border border-white/10 bg-black/45 px-2 py-1 text-[11px] font-medium text-zinc-300 backdrop-blur-md transition hover:border-white/25 hover:text-white"
                      >
                        <Pencil className="h-3 w-3" />
                        <span className="hidden sm:inline">Edit</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleDeleteMessage(msg.id)}
                        title="Delete message"
                        className="inline-flex items-center gap-1 rounded-full border border-white/10 bg-black/45 px-2 py-1 text-[11px] font-medium text-zinc-400 backdrop-blur-md transition hover:border-accent-border/60 hover:text-[#E2B8B8]"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
          <div ref={scrollEndRef} />
        </div>
      </div>

      {/* Bottom Floating Composer */}
      <footer className="pb-safe relative z-20 shrink-0 border-t border-white/8 bg-surface/78 px-3 pb-3 pt-2.5 backdrop-blur-xl sm:px-5">
        <div className="mx-auto max-w-3xl">
          <div className="flex items-end gap-2">
            <button
              type="button"
              onClick={handleContinue}
              disabled={isStreaming}
              title="Let AI continue the scene"
              className="flex h-11 shrink-0 items-center justify-center gap-1 rounded-2xl border border-white/12 bg-white/5 px-3 text-xs font-semibold text-zinc-200 transition hover:border-accent-border/65 hover:bg-accent-burgundy/45 hover:text-[#EFE0E0] disabled:opacity-40"
            >
              <FastForward className="h-4 w-4 text-accent-hover" />
              <span className="hidden sm:inline">Continue</span>
            </button>

            <div className="flex flex-1 items-end rounded-2xl border border-white/12 bg-surface-elevated/90 px-3.5 py-2 transition focus-within:border-accent/70 focus-within:ring-2 focus-within:ring-accent-primary/20">
              <textarea
                ref={textareaRef}
                rows={1}
                value={input}
                onChange={(e) => {
                  setInput(e.target.value);
                  e.target.style.height = "auto";
                  e.target.style.height = `${Math.min(e.target.scrollHeight, 132)}px`;
                }}
                onKeyDown={handleKeyDown}
                placeholder={`Reply to ${character.name}... (*actions* in italics)`}
                className="max-h-32 w-full resize-none bg-transparent text-sm leading-relaxed text-slate-50 placeholder-zinc-500 outline-none"
              />
            </div>

            {isStreaming ? (
              <button
                type="button"
                onClick={handleStopStream}
                aria-label="Stop generating"
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-accent-border/70 bg-accent-burgundy/70 text-[#EFE0E0] transition hover:bg-accent-primary"
              >
                <Square className="h-4 w-4 fill-current" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void handleSend()}
                disabled={!input.trim()}
                aria-label="Send message"
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-linear-to-tr from-accent-primary to-accent text-slate-50 shadow-lg shadow-accent-burgundy/55 transition hover:from-accent hover:to-accent-hover active:scale-95 disabled:opacity-40"
              >
                <Send className="h-4.5 w-4.5" />
              </button>
            )}
          </div>
          <p className="mt-1.5 hidden text-center text-[10.5px] text-zinc-500 sm:block">
            <kbd className="rounded bg-white/10 px-1 py-px text-zinc-300">Enter</kbd> to send ·{" "}
            <kbd className="rounded bg-white/10 px-1 py-px text-zinc-300">Shift + Enter</kbd> new line ·{" "}
            <span className="italic">*actions*</span> render muted · &quot;dialogue&quot; pops bright white
          </p>
        </div>
      </footer>

      <QuickSettingsDrawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        chat={chat}
        isDraft={isDraft}
        lastModeLabel={lastModeLabel}
        activeModelLabel={activeModelLabel}
        onUpdateSettings={applyDrawerSettings}
        onStartNewStoryline={handleStartNewStoryline}
        onResetChat={handleReset}
      />
    </div>
  );
}

export default function ChatRoomPage() {
  return (
    <AuthGate>
      <Suspense fallback={<AuthSplashScreen label="Opening scene..." />}>
        <ChatRoomInner />
      </Suspense>
    </AuthGate>
  );
}
