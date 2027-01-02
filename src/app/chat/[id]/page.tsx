"use client";

import dynamic from "next/dynamic";
import { Fragment, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import {
  ArrowLeft,
  FastForward,
  KeyRound,
  Send,
  SlidersHorizontal,
  Square,
} from "lucide-react";
import type {
  ActiveSceneState,
  AutonomousCharacterState,
  Character,
  ChatActionMode,
  ChatMessage,
  ConversationSession,
  MemoryConsolidationPatch,
  RelationshipMemoryRecord,
  ResponseLength,
  StoryMemoryEvent,
  UserStyleProfile,
  WorldMemoryEntity,
} from "@/types";
import { useApp } from "@/context/AppContext";
import { useToast } from "@/context/ToastContext";
import { Avatar } from "@/components/Avatar";
import { AuthGate, AuthSplashScreen } from "@/components/AuthGate";
import { ChatMessageBubble } from "@/components/ChatMessageBubble";
import { buildAIHeaders, hasLocalApiKey } from "@/lib/aiHeaders";
import { copyToClipboard } from "@/lib/copyText";
import {
  RESPONSE_LENGTH_PRESETS,
  VIBE_CONFIGS,
  getPrimaryCharacterName,
  polishAiReply,
  replaceTemplateTokens,
} from "@/lib/promptBuilder";
import {
  createDefaultUserStyleProfile,
  loadUserStyleProfile,
} from "@/lib/styleStorage";
import {
  analyzeAndUpdateUserStyle,
  applyUserStyleOverrides,
  refineUserStyleWithAI,
} from "@/lib/styleAnalyzer";
import {
  applyMemoryConsolidationPatch,
  loadRelationshipMemory,
  loadStoryMemory,
  loadUserMemory,
  loadWorldMemory,
  retrieveRelevantMemories,
  saveRelationshipMemory,
  saveStoryMemory,
  saveWorldMemory,
  seedCharacterMemoryFromCard,
} from "@/lib/memoryEngine";
import {
  advanceTimeOfDay,
  createDefaultActiveScene,
  detectSceneStateCue,
  extractLastActionBeat,
  loadActiveScene,
  mergeScenePatch,
  saveActiveScene,
} from "@/lib/contextEngine";
import {
  REOPEN_GAP_MINUTES,
  applyAutonomyPatch,
  buildAutonomousReopenCue,
  createDefaultAutonomousState,
  formatElapsedGap,
  getElapsedMinutes,
  inferQuickAutonomyUpdate,
  loadAutonomousState,
  saveAutonomousState,
} from "@/lib/autonomyEngine";
import { stripThinkTags } from "@/lib/thinkFilter";
import { getActiveMessageText, uid } from "@/lib/utils";

const MESSAGE_PAGE_SIZE = 30;

const MessageActionMenu = dynamic(
  () => import("@/components/MessageActionMenu").then((m) => m.MessageActionMenu),
  { ssr: false }
);
const SelectTextModal = dynamic(
  () => import("@/components/MessageActionMenu").then((m) => m.SelectTextModal),
  { ssr: false }
);
const QuickSettingsDrawer = dynamic(
  () => import("@/components/QuickSettingsDrawer").then((m) => m.QuickSettingsDrawer),
  { ssr: false }
);

function ChatRoomInner() {
  const params = useParams<{ id: string }>();
  const searchParams = useSearchParams();
  const router = useRouter();
  const rawId = params?.id ?? "";
  const isNewRoute = rawId === "new";
  const characterIdParam = searchParams.get("characterId") ?? "";

  const {
    isHydrated,
    authUser,
    serverStatus,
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

  const styleAccountKey = authUser?.id || authUser?.email || "guest";
  const [styleProfile, setStyleProfile] = useState<UserStyleProfile>(() =>
    createDefaultUserStyleProfile()
  );
  const styleProfileRef = useRef(styleProfile);
  styleProfileRef.current = styleProfile;

  useEffect(() => {
    setStyleProfile(loadUserStyleProfile(styleAccountKey));
  }, [styleAccountKey]);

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
  const [continueMenuOpen, setContinueMenuOpen] = useState(false);
  const [missingKeyNotice, setMissingKeyNotice] = useState(false);
  const [failedRetryPending, setFailedRetryPending] = useState(false);
  const [activeModelLabel, setActiveModelLabel] = useState("");
  const isSendingRef = useRef(false);

  // 5-Layer Memory, Active Scene & Autonomous Character state
  const [storyEvents, setStoryEvents] = useState<StoryMemoryEvent[]>([]);
  const [worldEntities, setWorldEntities] = useState<WorldMemoryEntity[]>([]);
  const [relationship, setRelationship] = useState<RelationshipMemoryRecord>(() =>
    loadRelationshipMemory("guest", "default")
  );
  const [activeScene, setActiveScene] = useState<ActiveSceneState>(() =>
    createDefaultActiveScene()
  );
  const [autonomousState, setAutonomousState] = useState<AutonomousCharacterState>(() =>
    createDefaultAutonomousState()
  );
  const [reopenGapMinutes, setReopenGapMinutes] = useState(0);
  const [reopenDismissed, setReopenDismissed] = useState(false);
  const activeSceneRef = useRef(activeScene);
  activeSceneRef.current = activeScene;
  const autonomousRef = useRef(autonomousState);
  autonomousRef.current = autonomousState;

  // Single shared action menu + selectable text modal (zero per-bubble overhead)
  const [menuMessage, setMenuMessage] = useState<ChatMessage | null>(null);
  const [selectModalText, setSelectModalText] = useState<string | null>(null);
  // Window long threads so 200+ message chats stay lightweight on budget phones
  const [visibleCount, setVisibleCount] = useState(MESSAGE_PAGE_SIZE);
  const [isRefreshingMemory, setIsRefreshingMemory] = useState(false);
  const memoryRefreshInFlightRef = useRef(false);

  const abortRef = useRef<AbortController | null>(null);
  const scrollEndRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  const hasLocalKey = hasLocalApiKey(settings);
  const hasServerKey =
    serverStatus.hasServerGroqKey || serverStatus.hasServerOpenRouterKey;
  const hasAnyKey = hasLocalKey || hasServerKey;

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
  const characterShortName = useMemo(
    () => (character ? getPrimaryCharacterName(character.name) : ""),
    [character]
  );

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

  const activeUserName =
    activePersona?.name?.trim() || profile.displayName?.trim() || "you";

  // Keep refs for stable callbacks so typing NEVER breaks React.memo on bubbles
  const chatRef = useRef(chat);
  chatRef.current = chat;
  const isDraftRef = useRef(isDraft);
  isDraftRef.current = isDraft;
  const isStreamingRef = useRef(isStreaming);
  isStreamingRef.current = isStreaming;
  const editDraftRef = useRef(editDraft);
  editDraftRef.current = editDraft;
  const streamingMsgIdRef = useRef(streamingMsgId);
  streamingMsgIdRef.current = streamingMsgId;
  const characterRef = useRef(character);
  characterRef.current = character;
  const joinedRef = useRef(joinedCharacters);
  joinedRef.current = joinedCharacters;
  const personaRef = useRef(activePersona);
  personaRef.current = activePersona;
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const persistedChatRef = useRef(persistedChat);
  persistedChatRef.current = persistedChat;

  // Reset visible window & load 5-layer memory + scene + autonomous state when switching storylines
  const currentChatId = chat?.id;
  const currentCharId = character?.id;
  useEffect(() => {
    setVisibleCount(MESSAGE_PAGE_SIZE);
    setReopenDismissed(false);
    if (!currentChatId || !currentCharId) return;
    setStoryEvents(loadStoryMemory(currentChatId));
    setWorldEntities(loadWorldMemory(currentChatId));
    setRelationship(
      loadRelationshipMemory(styleAccountKey, currentCharId, characterRef.current?.relationship)
    );
    const loadedScene = chatRef.current?.activeScene ?? loadActiveScene(currentChatId);
    setActiveScene(loadedScene);
    activeSceneRef.current = loadedScene;
    const loadedAuto = loadAutonomousState(styleAccountKey, currentCharId);
    setAutonomousState(loadedAuto);
    autonomousRef.current = loadedAuto;
    const gap = !isDraftRef.current
      ? getElapsedMinutes(loadedAuto.lastInteractionAt)
      : 0;
    setReopenGapMinutes(gap);
    if (!isDraftRef.current && chatRef.current?.hasUnreadProactive) {
      updateChatSettings(currentChatId, { hasUnreadProactive: false });
    }
  }, [currentChatId, currentCharId, styleAccountKey, updateChatSettings]);

  // Auto-scroll when messages arrive
  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: isStreaming ? "auto" : "smooth" });
  }, [chat?.messages.length, isStreaming]);

  // Close continue/time-skip popover on Escape
  useEffect(() => {
    if (!continueMenuOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setContinueMenuOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [continueMenuOpen]);

  // Clean up active stream on unmount
  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  // Clear stale missing-key notice once user adds a key or server key loads
  useEffect(() => {
    if (hasAnyKey) {
      setMissingKeyNotice(false);
    }
  }, [hasAnyKey]);

  const ensureSessionCommitted = useCallback(
    (extraMessages?: ChatMessage[]): string | null => {
      const currentChat = chatRef.current;
      if (!currentChat) return null;

      const existingId = activeSessionIdRef.current ?? persistedChatRef.current?.id;
      if (existingId && !isDraftRef.current) {
        if (extraMessages && extraMessages.length > 0) {
          setChatMessages(existingId, (prev) => [...prev, ...extraMessages]);
        }
        return existingId;
      }

      const now = new Date().toISOString();
      const committed: ConversationSession = {
        ...currentChat,
        messages: [...currentChat.messages, ...(extraMessages ?? [])],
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
    },
    [commitSession, setChatMessages]
  );

  const refreshStoryMemory = useCallback(
    async (
      sessionId: string,
      opts?: {
        silent?: boolean;
        messagesOverride?: Array<{ role: "user" | "assistant"; content: string }>;
        userTurnCount?: number;
      }
    ) => {
      const currentChat = chatRef.current;
      const currentChar = characterRef.current;
      if (!currentChat || !currentChar || memoryRefreshInFlightRef.current) return;

      const sourceMessages =
        opts?.messagesOverride ??
        currentChat.messages.map((m) => ({
          role: m.role,
          content: getActiveMessageText(m),
        }));
      const userCount =
        opts?.userTurnCount ?? sourceMessages.filter((m) => m.role === "user").length;
      if (sourceMessages.length === 0) {
        if (!opts?.silent) showToast("Send a few messages first", "info");
        return;
      }

      memoryRefreshInFlightRef.current = true;
      setIsRefreshingMemory(true);
      try {
        const res = await fetch("/api/memory-consolidate", {
          method: "POST",
          headers: buildAIHeaders(settingsRef.current, {
            provider: currentChat.providerOverride,
            model: currentChat.modelOverride,
          }),
          body: JSON.stringify({
            characterName: currentChar.name,
            userName: personaRef.current?.name?.trim() || profile.displayName?.trim() || "User",
            messages: sourceMessages,
            pinnedMemory: currentChat.pinnedMemory ?? "",
            existingStory: loadStoryMemory(sessionId),
            existingWorld: loadWorldMemory(sessionId),
            existingRelationship: loadRelationshipMemory(
              styleAccountKey,
              currentChar.id,
              currentChar.relationship
            ),
            existingScene: activeSceneRef.current,
            existingAutonomy: autonomousRef.current,
          }),
        });
        if (!res.ok) {
          if (!opts?.silent) showToast("Could not refresh memory right now", "info");
          return;
        }
        const data = (await res.json()) as {
          ok?: boolean;
          patch?: MemoryConsolidationPatch;
          reason?: string;
        };
        if (!data.ok || !data.patch) {
          if (!opts?.silent) {
            showToast(
              data.reason === "no-key"
                ? "Add an API key in Settings to consolidate memory"
                : "Memory unchanged (rate-limited or empty)",
              "info"
            );
          }
          return;
        }

        const consolidated = applyMemoryConsolidationPatch({
          userId: styleAccountKey,
          characterId: currentChar.id,
          sessionId,
          patch: data.patch,
          defaultRelLabel: currentChar.relationship,
        });
        setStoryEvents(consolidated.storyEvents);
        setWorldEntities(consolidated.worldEntities);
        setRelationship(consolidated.relationshipMemory);

        let nextScene = activeSceneRef.current;
        if (data.patch.scenePatch) {
          nextScene = saveActiveScene(
            sessionId,
            mergeScenePatch(activeSceneRef.current, data.patch.scenePatch)
          );
          activeSceneRef.current = nextScene;
          setActiveScene(nextScene);
        }

        if (data.patch.autonomyPatch) {
          const nextAuto = saveAutonomousState(
            styleAccountKey,
            currentChar.id,
            applyAutonomyPatch(autonomousRef.current, data.patch.autonomyPatch)
          );
          autonomousRef.current = nextAuto;
          setAutonomousState(nextAuto);
        }

        const patch = {
          memoryUpdatedAt: new Date().toISOString(),
          lastSummaryUserCount: userCount,
          lastConsolidationUserCount: userCount,
          activeScene: nextScene,
        };
        if (isDraftRef.current) {
          setDraftSession((prev) => (prev ? { ...prev, ...patch } : prev));
        } else {
          updateChatSettings(sessionId, patch);
        }
        if (!opts?.silent) showToast("5-layer memory consolidated", "success");
      } catch {
        if (!opts?.silent) showToast("Could not refresh memory right now", "info");
      } finally {
        memoryRefreshInFlightRef.current = false;
        setIsRefreshingMemory(false);
      }
    },
    [profile.displayName, showToast, styleAccountKey, updateChatSettings]
  );

  const runCompletion = useCallback(
    async (opts: {
      sessionId: string;
      historyMessages: Array<{ role: "user" | "assistant"; content: string }>;
      targetAssistantMsgId?: string;
      appendVariant?: boolean;
      continueMode?: boolean;
      actionMode?: ChatActionMode;
      autonomousReopenCue?: string;
    }) => {
      const currentChat = chatRef.current;
      const currentChar = characterRef.current;
      if (isStreamingRef.current || !currentChat || !currentChar) return;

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

      const cleanupEmptyPlaceholder = () => {
        if (accumulated.trim()) return;
        setChatMessages(opts.sessionId, (prev) =>
          prev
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
            .filter((m) => !(m.id === msgId && !opts.appendVariant))
        );
      };

      try {
        const retrievedMemories = retrieveRelevantMemories({
          userId: styleAccountKey,
          characterId: currentChar.id,
          sessionId: opts.sessionId,
          recentMessages: opts.historyMessages,
        });
        const userMem = loadUserMemory(styleAccountKey);
        const charMem = seedCharacterMemoryFromCard(currentChar);

        const res = await fetch("/api/chat", {
          method: "POST",
          headers: buildAIHeaders(settingsRef.current, {
            provider: currentChat.providerOverride,
            model: currentChat.modelOverride,
          }),
          body: JSON.stringify({
            character: currentChar,
            joinedCharacters: joinedRef.current,
            persona: personaRef.current,
            messages: opts.historyMessages,
            vibeMode: currentChat.vibeMode,
            responseLength: styleProfileRef.current.preferredResponseLength,
            userStyleProfile: styleProfileRef.current,
            userPersistentFacts: userMem.persistentFacts,
            characterMemory: charMem,
            retrievedMemories,
            activeScene: activeSceneRef.current,
            autonomousState: autonomousRef.current,
            autonomousReopenCue: opts.autonomousReopenCue,
            actionMode: opts.actionMode ?? (opts.continueMode ? "continue" : "normal"),
            temperature: currentChat.temperature,
            continueMode: Boolean(opts.continueMode),
            pinnedMemory: currentChat.pinnedMemory ?? "",
            autoSummary: currentChat.autoSummary ?? "",
          }),
          signal: controller.signal,
        });

        if (!res.ok || !res.body) {
          let errorMsg = `Request failed (${res.status})`;
          let errorCode = "";
          try {
            const errJson = await res.json();
            errorMsg = errJson?.error || errorMsg;
            errorCode = String(errJson?.code || "");
          } catch {
            // ignore
          }
          if (errorCode === "NO_API_KEY" || res.headers.get("X-OpenSoul-Mode") === "no-key") {
            setMissingKeyNotice(true);
            setFailedRetryPending(!opts.appendVariant && !opts.continueMode);
            cleanupEmptyPlaceholder();
            showToast("Add a free API key in Settings to start live chat", "info");
            return;
          }
          throw new Error(errorMsg);
        }

        const modelHeader = res.headers.get("X-OpenSoul-Model") || "";
        const providerHeader = res.headers.get("X-OpenSoul-Provider") || "";
        const keySource = res.headers.get("X-OpenSoul-Key-Source") || "";
        const sceneActionHeader = res.headers.get("X-OpenSoul-Scene-Action") || "";
        const sceneStatusHeader = res.headers.get("X-OpenSoul-Scene-Status") || "";
        const nextTimeHeader = res.headers.get("X-OpenSoul-Time-Of-Day") || "";
        const dividerHeader = res.headers.get("X-OpenSoul-Divider") || "";
        setMissingKeyNotice(false);
        setFailedRetryPending(false);
        setActiveModelLabel(
          `${providerHeader} · ${modelHeader}${keySource === "server" ? " (Server key)" : ""}`
        );

        // Stamp subtle timeline divider (e.g. "Next Morning") onto time-skip messages
        if (dividerHeader && !opts.appendVariant) {
          setChatMessages(opts.sessionId, (prev) =>
            prev.map((m) => (m.id === msgId ? { ...m, dividerLabel: dividerHeader } : m))
          );
        }

        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";
        let hitLengthLimit = false;

        const applyText = (text: string) => {
          if (controller.signal.aborted) return;
          setChatMessages(opts.sessionId, (prev) =>
            prev.map((m) => {
              if (m.id !== msgId) return m;
              const nextVariants = [...m.variants];
              nextVariants[m.activeVariantIndex] = text;
              return {
                ...m,
                variants: nextVariants,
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
            let evt: { delta?: unknown; error?: unknown; truncated?: unknown } | null = null;
            try {
              evt = JSON.parse(payload) as {
                delta?: unknown;
                error?: unknown;
                truncated?: unknown;
              };
            } catch {
              continue;
            }
            if (evt?.truncated === true) {
              hitLengthLimit = true;
            }
            if (typeof evt?.delta === "string") {
              accumulated += evt.delta;
              applyText(stripThinkTags(accumulated));
            } else if (evt?.error) {
              throw new Error(String(evt.error));
            }
          }
        }

        const cleanedFinal = stripThinkTags(accumulated);
        if (!controller.signal.aborted) {
          if (!cleanedFinal.trim()) {
            applyText("*She pauses for a beat, glaring at you.* \"Wait—say that again?\"");
          } else {
            const polished = polishAiReply(cleanedFinal, hitLengthLimit);
            if (polished !== cleanedFinal) {
              applyText(polished);
            }
            // Synchronously persist last action, sleep/wake status & time-skip state
            const actionBeat = extractLastActionBeat(polished);
            const isTimeSkipDone = sceneActionHeader === "time_skip";
            const detectedAfter = detectSceneStateCue(
              opts.historyMessages[opts.historyMessages.length - 1]?.role === "user"
                ? opts.historyMessages[opts.historyMessages.length - 1].content
                : "",
              polished
            );
            const nextIsSleeping = isTimeSkipDone
              ? false
              : sceneStatusHeader === "sleeping" || detectedAfter.isSleeping;
            const nextSceneStatus = isTimeSkipDone
              ? "active"
              : nextIsSleeping
                ? "sleeping"
                : detectedAfter.sceneStatus;

            const nextScene = saveActiveScene(opts.sessionId, {
              ...activeSceneRef.current,
              ...(actionBeat ? { lastCharacterAction: actionBeat } : {}),
              ...(isTimeSkipDone && nextTimeHeader
                ? { timeOfDay: nextTimeHeader }
                : nextIsSleeping && !activeSceneRef.current.timeOfDay
                  ? { timeOfDay: "late night" }
                  : {}),
              isSleeping: nextIsSleeping,
              sceneStatus: nextSceneStatus,
              activeSpeakers:
                activeSceneRef.current.activeSpeakers.length > 0
                  ? activeSceneRef.current.activeSpeakers
                  : [
                      getPrimaryCharacterName(currentChar.name),
                      personaRef.current?.name?.trim() || "You",
                    ],
            });
            activeSceneRef.current = nextScene;
            setActiveScene(nextScene);
            if (!isDraftRef.current) {
              updateChatSettings(opts.sessionId, { activeScene: nextScene });
            }

            const refreshedAuto = saveAutonomousState(styleAccountKey, currentChar.id, {
              ...autonomousRef.current,
              ...(isTimeSkipDone
                ? { currentMood: "rested", currentActivity: "starting the day", energy: 80 }
                : nextIsSleeping
                  ? { currentMood: "peaceful", currentActivity: "asleep", energy: 35 }
                  : {}),
              lastInteractionAt: new Date().toISOString(),
            });
            autonomousRef.current = refreshedAuto;
            setAutonomousState(refreshedAuto);

            // Non-blocking 5-layer memory consolidation every 6 user turns
            const userTurns = opts.historyMessages.filter((m) => m.role === "user").length;
            const lastCount =
              currentChat.lastConsolidationUserCount ??
              currentChat.lastSummaryUserCount ??
              0;
            if (!opts.appendVariant && userTurns >= 6 && userTurns - lastCount >= 6) {
              void refreshStoryMemory(opts.sessionId, {
                silent: true,
                userTurnCount: userTurns,
                messagesOverride: [
                  ...opts.historyMessages,
                  { role: "assistant", content: polished },
                ],
              });
            }
          }
        }
      } catch (err) {
        if ((err as { name?: string })?.name === "AbortError") {
          cleanupEmptyPlaceholder();
          showToast("Generation stopped", "info");
        } else {
          const message = err instanceof Error ? err.message : "Could not generate response";
          showToast(message, "error");
          cleanupEmptyPlaceholder();
          if (!opts.appendVariant && !opts.continueMode) {
            setFailedRetryPending(true);
          }
        }
      } finally {
        setIsStreaming(false);
        setStreamingMsgId(null);
        abortRef.current = null;
      }
    },
    [refreshStoryMemory, setChatMessages, showToast, styleAccountKey, updateChatSettings]
  );

  const handleCopyClean = useCallback(
    async (cleanText: string): Promise<boolean> => {
      const ok = await copyToClipboard(cleanText);
      showToast(ok ? "Copied — ready to paste" : "Copy failed", ok ? "success" : "error");
      return ok;
    },
    [showToast]
  );

  const handleCopyRaw = useCallback(
    async (rawText: string) => {
      const ok = await copyToClipboard(rawText);
      showToast(ok ? "Copied — ready to paste" : "Copy failed", ok ? "success" : "error");
    },
    [showToast]
  );

  const handleSwipeVariant = useCallback(
    (msgId: string, direction: -1 | 1) => {
      const updater = (prev: ChatMessage[]) =>
        prev.map((m) => {
          if (m.id !== msgId) return m;
          const nextIdx = m.activeVariantIndex + direction;
          if (nextIdx < 0 || nextIdx >= m.variants.length) return m;
          return { ...m, activeVariantIndex: nextIdx };
        });

      const currentChat = chatRef.current;
      if (!currentChat) return;
      if (isDraftRef.current) {
        setDraftSession((prev) =>
          prev ? { ...prev, messages: updater(prev.messages) } : prev
        );
      } else {
        setChatMessages(currentChat.id, updater);
      }
    },
    [setChatMessages]
  );

  const handleStartEdit = useCallback((msg: ChatMessage) => {
    setEditingMsgId(msg.id);
    setEditDraft(getActiveMessageText(msg));
  }, []);

  const handleCancelEdit = useCallback(() => {
    setEditingMsgId(null);
  }, []);

  const handleSaveEdit = useCallback(
    (msgId: string) => {
      const clean = editDraftRef.current.trim();
      if (!clean) {
        showToast("Message cannot be empty", "error");
        return;
      }
      const currentChat = chatRef.current;
      if (!currentChat) return;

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

      if (isDraftRef.current) {
        setDraftSession((prev) =>
          prev ? { ...prev, messages: updater(prev.messages) } : prev
        );
      } else {
        setChatMessages(currentChat.id, updater);
      }
      setEditingMsgId(null);
      setEditDraft("");
      showToast("Message updated", "success");
    },
    [setChatMessages, showToast]
  );

  const handleDeleteMessage = useCallback(
    (msgId: string) => {
      const currentChat = chatRef.current;
      if (!currentChat) return;
      if (isStreamingRef.current && streamingMsgIdRef.current === msgId) {
        abortRef.current?.abort();
      }
      if (isDraftRef.current) {
        setDraftSession((prev) =>
          prev ? { ...prev, messages: prev.messages.filter((m) => m.id !== msgId) } : prev
        );
      } else {
        setChatMessages(currentChat.id, (prev) => prev.filter((m) => m.id !== msgId));
      }
      showToast("Message deleted", "info");
    },
    [setChatMessages, showToast]
  );

  const handleRegenerateById = useCallback(
    async (msgId: string) => {
      const currentChat = chatRef.current;
      if (isStreamingRef.current || !currentChat) return;
      const messageIndex = currentChat.messages.findIndex((m) => m.id === msgId);
      if (messageIndex === -1) return;
      const target = currentChat.messages[messageIndex];
      if (target.role !== "assistant") return;

      const historyBefore = currentChat.messages.slice(0, messageIndex).map((m) => ({
        role: m.role,
        content: getActiveMessageText(m),
      }));

      const sessionId = ensureSessionCommitted();
      if (!sessionId) return;
      await runCompletion({
        sessionId,
        historyMessages: historyBefore,
        targetAssistantMsgId: target.id,
        appendVariant: true,
      });
    },
    [ensureSessionCommitted, runCompletion]
  );

  const handleOpenActionMenu = useCallback((msg: ChatMessage) => {
    setMenuMessage(msg);
  }, []);

  const handleCloseActionMenu = useCallback(() => {
    setMenuMessage(null);
  }, []);

  const handleSelectTextModal = useCallback((cleanText: string) => {
    setSelectModalText(cleanText);
  }, []);

  const handleCloseSelectModal = useCallback(() => {
    setSelectModalText(null);
  }, []);

  if (!isHydrated) {
    return <AuthSplashScreen label="Opening scene..." />;
  }

  // Prevent flashing "Storyline not found" during draft initialization or legacy characterId redirect
  if (
    !chat &&
    ((isNewRoute &&
      characterIdParam &&
      !promotedSessionId &&
      Boolean(getCharacterById(characterIdParam))) ||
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

  const applyDrawerSettings = (
    patch: Partial<
      Pick<
        ConversationSession,
        | "title"
        | "personaId"
        | "vibeMode"
        | "temperature"
        | "modelOverride"
        | "providerOverride"
        | "pinnedMemory"
        | "autoSummary"
        | "memoryUpdatedAt"
        | "lastSummaryUserCount"
        | "activeScene"
        | "lastConsolidationUserCount"
        | "lastUserMessageAt"
        | "lastProactivePingAt"
        | "notificationsMuted"
        | "hasUnreadProactive"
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

  const handleResponseLengthChange = (nextLength: ResponseLength) => {
    const updated = applyUserStyleOverrides(
      { preferredResponseLength: nextLength },
      styleAccountKey
    );
    styleProfileRef.current = updated;
    setStyleProfile(updated);
    const preset = RESPONSE_LENGTH_PRESETS[nextLength];
    applyDrawerSettings({ temperature: preset.temperature });
    showToast(`Length set to ${preset.label} (${preset.wordRange})`, "success");
  };

  const handleStartNewStoryline = () => {
    abortRef.current?.abort();
    setIsStreaming(false);
    setStreamingMsgId(null);
    setEditingMsgId(null);
    setMenuMessage(null);
    setSelectModalText(null);
    setFailedRetryPending(false);
    setVisibleCount(MESSAGE_PAGE_SIZE);
    setInput("");
    if (textareaRef.current) {
      textareaRef.current.value = "";
      textareaRef.current.style.height = "auto";
    }
    setActiveModelLabel("");

    if (!isNewRoute) {
      draftInitForCharRef.current = null;
      activeSessionIdRef.current = null;
      setPromotedSessionId(null);
      setDraftSession(null);
      router.push(`/chat/new?characterId=${encodeURIComponent(character.id)}`);
      showToast(`Started a new storyline with ${characterShortName}`, "success");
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
    showToast(`Started a new storyline with ${characterShortName}`, "success");
  };

  const handleSend = async () => {
    const rawValue = textareaRef.current ? textareaRef.current.value : input;
    const trimmed = rawValue.trim();
    if (!trimmed || isStreamingRef.current || isSendingRef.current) return;

    isSendingRef.current = true;
    setFailedRetryPending(false);

    // Clear composer immediately (React state + raw DOM value for Android IME buffers)
    setInput("");
    if (textareaRef.current) {
      textareaRef.current.value = "";
      textareaRef.current.style.height = "auto";
    }

    // Instant, zero-API-cost global UserStyleProfile + quick Autonomous mood update
    const { profile: updatedStyle, shouldRefineWithAI } = analyzeAndUpdateUserStyle(
      trimmed,
      styleAccountKey
    );
    styleProfileRef.current = updatedStyle;
    setStyleProfile(updatedStyle);
    const quickAuto = saveAutonomousState(
      styleAccountKey,
      character.id,
      inferQuickAutonomyUpdate(autonomousRef.current, trimmed)
    );
    autonomousRef.current = quickAuto;
    setAutonomousState(quickAuto);
    setReopenDismissed(true);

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

    try {
      let sessionId: string | null = null;
      try {
        sessionId = ensureSessionCommitted([userMsg]);
      } catch (err) {
        setInput(trimmed);
        if (textareaRef.current) {
          textareaRef.current.value = trimmed;
        }
        showToast(
          err instanceof Error ? err.message : "Could not send message",
          "error"
        );
        return;
      }

      if (!sessionId) {
        setInput(trimmed);
        if (textareaRef.current) {
          textareaRef.current.value = trimmed;
        }
        showToast("Could not send message — please try again", "error");
        return;
      }

      updateChatSettings(sessionId, {
        lastUserMessageAt: now,
        hasUnreadProactive: false,
      });

      await runCompletion({ sessionId, historyMessages: nextHistory });

      // Optional non-blocking background AI style refinement every ~8 user messages
      if (shouldRefineWithAI) {
        const recentUserSamples = nextHistory
          .filter((m) => m.role === "user")
          .map((m) => m.content)
          .slice(-8);
        void refineUserStyleWithAI({
          accountKey: styleAccountKey,
          profile: updatedStyle,
          recentUserMessages: recentUserSamples,
          headers: buildAIHeaders(settingsRef.current, {
            provider: chatRef.current?.providerOverride,
            model: chatRef.current?.modelOverride,
          }),
        }).then((refined) => {
          if (refined) {
            styleProfileRef.current = refined;
            setStyleProfile(refined);
          }
        });
      }
    } finally {
      isSendingRef.current = false;
    }
  };

  const handleRetryLastTurn = async () => {
    if (isStreamingRef.current || isSendingRef.current) return;
    isSendingRef.current = true;
    setFailedRetryPending(false);
    try {
      const history = chat.messages.map((m) => ({
        role: m.role,
        content: getActiveMessageText(m),
      }));
      const sessionId = ensureSessionCommitted();
      if (!sessionId) return;
      await runCompletion({ sessionId, historyMessages: history });
    } finally {
      isSendingRef.current = false;
    }
  };

  const handleAutonomousSpeakFirst = async () => {
    if (isStreamingRef.current || isSendingRef.current) return;
    isSendingRef.current = true;
    setReopenDismissed(true);
    setFailedRetryPending(false);
    try {
      const history = chat.messages.map((m) => ({
        role: m.role,
        content: getActiveMessageText(m),
      }));
      const sessionId = ensureSessionCommitted();
      if (!sessionId) return;
      const reopenCue = buildAutonomousReopenCue({
        charName: characterShortName,
        userName: activeUserName,
        elapsedMinutes: Math.max(REOPEN_GAP_MINUTES, reopenGapMinutes),
        state: autonomousRef.current,
        scene: activeSceneRef.current,
      });
      await runCompletion({
        sessionId,
        historyMessages: history,
        continueMode: true,
        autonomousReopenCue: reopenCue,
      });
    } finally {
      isSendingRef.current = false;
    }
  };

  const handleTimeSkip = async () => {
    if (isStreamingRef.current || isSendingRef.current) return;
    setContinueMenuOpen(false);
    isSendingRef.current = true;
    setFailedRetryPending(false);
    setReopenDismissed(true);
    try {
      const history = chat.messages.map((m) => ({
        role: m.role,
        content: getActiveMessageText(m),
      }));
      const sessionId = ensureSessionCommitted();
      if (!sessionId) return;
      await runCompletion({
        sessionId,
        historyMessages: history,
        continueMode: true,
        actionMode: "time_skip",
      });
    } finally {
      isSendingRef.current = false;
    }
  };

  const handleContinue = async () => {
    if (isStreamingRef.current || isSendingRef.current) return;
    setContinueMenuOpen(false);
    isSendingRef.current = true;
    setFailedRetryPending(false);
    try {
      const history = chat.messages.map((m) => ({
        role: m.role,
        content: getActiveMessageText(m),
      }));
      const sessionId = ensureSessionCommitted();
      if (!sessionId) return;
      await runCompletion({
        sessionId,
        historyMessages: history,
        continueMode: true,
        actionMode: "continue",
      });
    } finally {
      isSendingRef.current = false;
    }
  };

  const handleReset = () => {
    abortRef.current?.abort();
    setFailedRetryPending(false);
    if (isDraft) {
      const openingText = replaceTemplateTokens(
        character.firstMessage,
        character.name,
        activeUserName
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
      if (e.nativeEvent.isComposing) return;
      e.preventDefault();
      void handleSend();
    }
  };

  const vibeMeta = VIBE_CONFIGS[chat.vibeMode] ?? VIBE_CONFIGS.chai;
  const showMissingKeyBanner =
    missingKeyNotice || (!hasAnyKey && serverStatus.loaded);
  const showLiveBadge = hasAnyKey;

  const menuRawText = menuMessage ? getActiveMessageText(menuMessage) : "";
  const menuDisplayText = menuMessage
    ? replaceTemplateTokens(menuRawText, character.name, activeUserName)
    : "";

  return (
    <div className="relative flex h-dvh w-full flex-col overflow-hidden bg-background">
      {/* Lightweight Portrait Backdrop (static dark scrim on mobile, subtle blur on md+) */}
      <div className="pointer-events-none fixed inset-0 z-0 overflow-hidden">
        <Avatar
          src={character.avatarUrl}
          alt={characterShortName}
          className="h-full w-full"
          imgClassName="object-cover object-top opacity-35 md:scale-105 md:blur-xs md:opacity-35"
        />
        <div className="absolute inset-0 bg-black/75 md:bg-black/60" />
        <div className="absolute inset-0 bg-linear-to-b from-background/80 via-transparent to-background/95" />
      </div>

      {/* Solid Obsidian Top Header (zero backdrop-blur) */}
      <header className="relative z-20 flex shrink-0 items-center justify-between gap-3 border-b border-white/8 bg-[#0B0B0E]/95 px-3 py-2.5 sm:px-5">
        <div className="flex min-w-0 items-center gap-2.5">
          <Link
            href="/chats"
            aria-label="Back to chats"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-white/10 bg-surface-elevated text-zinc-100 transition hover:bg-white/15"
          >
            <ArrowLeft className="h-4.5 w-4.5" />
          </Link>

          <div className="flex shrink-0 -space-x-2.5">
            <Avatar
              src={character.avatarUrl}
              alt={characterShortName}
              className="h-10 w-10 rounded-full border-2 border-accent-border/70"
              fallbackClassName="text-xs"
            />
            {joinedCharacters.map((jc) => (
              <Avatar
                key={jc.id}
                src={jc.avatarUrl}
                alt={getPrimaryCharacterName(jc.name)}
                className="h-10 w-10 rounded-full border-2 border-surface"
                fallbackClassName="text-xs"
              />
            ))}
          </div>

          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <h1 className="truncate font-display text-[15px] font-bold text-slate-50 sm:text-base">
                {characterShortName}
                {joinedCharacters.length > 0 && (
                  <span className="ml-1 font-sans text-xs font-normal text-[#E2B8B8]">
                    +
                    {joinedCharacters
                      .map((j) => getPrimaryCharacterName(j.name).split(" ")[0])
                      .join(", ")}
                  </span>
                )}
              </h1>
              {chat.title?.trim() && (
                <span className="hidden shrink-0 rounded-full border border-accent-border/55 bg-accent-burgundy/55 px-2 py-0.5 text-[10px] font-medium text-[#EFE0E0] sm:inline">
                  {chat.title}
                </span>
              )}
            </div>
            <div className="flex items-center gap-1.5 text-[11px] text-zinc-300/85">
              <button
                type="button"
                onClick={() => {
                  if (chat.vibeMode !== "chai") {
                    applyDrawerSettings({ vibeMode: "chai", temperature: 1.0 });
                    showToast("Switched to Chai (Short & Raw)", "success");
                  } else {
                    setDrawerOpen(true);
                  }
                }}
                title={
                  chat.vibeMode !== "chai"
                    ? "Tap to switch to Chai (Short & Raw)"
                    : "Tap to change reply vibe"
                }
                className={
                  chat.vibeMode === "chai"
                    ? "shrink-0 rounded-full border border-accent/50 bg-accent-burgundy/55 px-1.5 py-px text-[9.5px] font-semibold uppercase tracking-wide text-[#EFE0E0]"
                    : "shrink-0 rounded-full border border-amber-500/40 bg-amber-500/15 px-1.5 py-px text-[9.5px] font-semibold uppercase tracking-wide text-amber-200 hover:border-accent/60 hover:bg-accent-burgundy/55 hover:text-[#EFE0E0]"
                }
              >
                {vibeMeta.shortLabel}
              </button>
              {activePersona && (
                <span className="truncate">as {activePersona.name}</span>
              )}
              {isDraft && (
                <span className="shrink-0 rounded-full border border-white/10 bg-white/6 px-1.5 py-px text-[9.5px] font-semibold uppercase tracking-wide text-zinc-300">
                  New
                </span>
              )}
              {showLiveBadge && (
                <span className="shrink-0 rounded-full bg-emerald-500/20 px-1.5 py-px text-[9.5px] font-semibold uppercase tracking-wide text-emerald-300">
                  Live
                </span>
              )}
              <span className="hidden max-w-44 truncate rounded-full border border-white/10 bg-white/4 px-1.5 py-px text-[9.5px] text-zinc-300 md:inline">
                {autonomousState.currentMood} · {autonomousState.currentActivity}
              </span>
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setDrawerOpen(true)}
          aria-label="Scene quick settings"
          className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full border border-white/12 bg-surface-elevated px-3 text-xs font-medium text-zinc-100 transition hover:border-accent-border/70 hover:bg-white/10"
        >
          <SlidersHorizontal className="h-3.5 w-3.5 text-accent-hover" />
          <span className="hidden sm:inline">Scene</span>
        </button>
      </header>

      {/* Autonomous Reopen Check-In Chip (only after noticeable gap, zero auto-spam) */}
      {!isDraft &&
        !reopenDismissed &&
        !isStreaming &&
        hasAnyKey &&
        reopenGapMinutes >= REOPEN_GAP_MINUTES && (
          <div className="relative z-20 mx-auto mt-2 flex w-[calc(100%-1.5rem)] max-w-3xl items-center justify-between gap-2 rounded-2xl border border-accent-border/45 bg-surface-elevated px-3.5 py-2 text-[11.5px] text-zinc-200">
            <span className="min-w-0 truncate">
              ~{formatElapsedGap(reopenGapMinutes)} away · {characterShortName} is{" "}
              <strong className="text-[#EFE0E0]">{autonomousState.currentMood}</strong>{" "}
              ({autonomousState.currentActivity})
            </span>
            <div className="flex shrink-0 items-center gap-1.5">
              <button
                type="button"
                onClick={() => void handleAutonomousSpeakFirst()}
                className="rounded-full border border-accent/60 bg-accent-burgundy/65 px-2.5 py-1 text-[10.5px] font-semibold text-slate-50 transition hover:bg-accent-primary"
              >
                Let {characterShortName.split(" ")[0]} speak first
              </button>
              <button
                type="button"
                onClick={() => setReopenDismissed(true)}
                aria-label="Dismiss check-in"
                className="rounded-full px-1.5 py-0.5 text-zinc-400 hover:text-white"
              >
                ×
              </button>
            </div>
          </div>
        )}

      {/* Honest Inline Notice ONLY when neither local BYOK key nor server key exists */}
      {showMissingKeyBanner && (
        <div className="relative z-20 mx-auto mt-2 flex w-[calc(100%-1.5rem)] max-w-3xl items-center justify-between gap-2 rounded-2xl border border-accent-border/55 bg-[#180A0B] px-3.5 py-2.5 text-[11.5px] text-zinc-200">
          <span className="flex min-w-0 items-center gap-2">
            <KeyRound className="h-3.5 w-3.5 shrink-0 text-accent-hover" />
            <span className="truncate">
              No API key active — add a free Groq or OpenRouter key to chat live.
            </span>
          </span>
          <Link
            href="/settings"
            className="shrink-0 rounded-full border border-accent/50 bg-accent-burgundy/60 px-2.5 py-1 text-[11px] font-semibold text-slate-50 transition hover:bg-accent-primary"
          >
            Add API Key
          </Link>
        </div>
      )}

      {/* Scrollable Message Thread (windowed to last 30 messages by default) */}
      <div className="relative z-10 flex-1 overflow-y-auto px-3 pb-4 pt-4 sm:px-6">
        <div className="mx-auto flex max-w-3xl flex-col gap-4">
          {chat.messages.length > visibleCount && (
            <div className="flex justify-center">
              <button
                type="button"
                onClick={() => setVisibleCount((prev) => prev + MESSAGE_PAGE_SIZE)}
                className="rounded-full border border-white/10 bg-surface-elevated px-4 py-1.5 text-xs font-medium text-zinc-300 transition hover:border-accent/50 hover:text-slate-50"
              >
                Load earlier messages ({chat.messages.length - visibleCount} older)
              </button>
            </div>
          )}
          {chat.messages.slice(-visibleCount).map((msg, idx, visibleSlice) => {
            const isUser = msg.role === "user";
            const rawText = getActiveMessageText(msg);
            const displayText = replaceTemplateTokens(
              rawText,
              character.name,
              activeUserName
            );
            const isThisStreaming = isStreaming && streamingMsgId === msg.id;
            const isEditing = editingMsgId === msg.id;
            const isLastAssistant = !isUser && idx === visibleSlice.length - 1;
            const senderName = isUser
              ? activePersona?.name || "You"
              : characterShortName;

            return (
              <Fragment key={msg.id}>
                {msg.dividerLabel && (
                  <div className="my-1 flex items-center gap-3">
                    <div className="h-px flex-1 bg-white/10" />
                    <span className="shrink-0 rounded-full border border-white/10 bg-surface-elevated px-3 py-0.5 text-[10.5px] font-semibold uppercase tracking-wider text-zinc-400">
                      {msg.dividerLabel}
                    </span>
                    <div className="h-px flex-1 bg-white/10" />
                  </div>
                )}
                <ChatMessageBubble
                  msg={msg}
                  displayText={displayText}
                  senderName={senderName}
                  characterAvatarUrl={character.avatarUrl}
                  isUser={isUser}
                  isStreaming={isStreaming}
                  isThisStreaming={isThisStreaming}
                  isEditing={isEditing}
                  editDraft={isEditing ? editDraft : ""}
                  isLastAssistant={isLastAssistant}
                  onEditDraftChange={setEditDraft}
                  onSaveEdit={handleSaveEdit}
                  onCancelEdit={handleCancelEdit}
                  onStartEdit={handleStartEdit}
                  onSwipeVariant={handleSwipeVariant}
                  onRegenerateById={handleRegenerateById}
                  onDelete={handleDeleteMessage}
                  onCopyClean={handleCopyClean}
                  onOpenActionMenu={handleOpenActionMenu}
                />
              </Fragment>
            );
          })}
          <div ref={scrollEndRef} />
        </div>
      </div>

      {/* Bottom Solid Composer (zero backdrop-blur) */}
      <footer className="relative z-20 shrink-0 border-t border-white/8 bg-[#0B0B0E]/95 px-3 pt-2.5 pb-[calc(0.75rem+env(safe-area-inset-bottom))] sm:px-5 sm:pb-3">
        <div className="mx-auto max-w-3xl">
          {failedRetryPending && !isStreaming && chat.messages[chat.messages.length - 1]?.role === "user" && (
            <div className="mb-2 flex items-center justify-between gap-2 rounded-xl border border-accent-border/55 bg-[#180A0B] px-3 py-1.5 text-[11.5px] text-zinc-200">
              <span>Reply didn&apos;t go through — your message is saved above.</span>
              <button
                type="button"
                onClick={() => void handleRetryLastTurn()}
                className="shrink-0 rounded-full border border-accent/60 bg-accent-burgundy/70 px-2.5 py-0.5 text-[11px] font-semibold text-slate-50 transition hover:bg-accent-primary"
              >
                Retry
              </button>
            </div>
          )}
          {!isStreaming &&
            (Boolean(activeScene.isSleeping) ||
              activeScene.sceneStatus === "sleeping") && (
              <div className="mb-2 flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-surface-elevated px-3 py-1.5 text-[11.5px] text-zinc-300">
                <span className="truncate">Scene settled for sleep.</span>
                <button
                  type="button"
                  onClick={() => void handleTimeSkip()}
                  className="shrink-0 rounded-full border border-accent/60 bg-accent-burgundy/65 px-2.5 py-0.5 text-[11px] font-semibold text-slate-50 transition hover:bg-accent-primary"
                >
                  Skip to {advanceTimeOfDay(activeScene.timeOfDay).dividerLabel}
                </button>
              </div>
            )}
          <div className="relative flex items-end gap-2">
            {continueMenuOpen && (
              <>
                <div
                  className="fixed inset-0 z-30"
                  onClick={() => setContinueMenuOpen(false)}
                />
                <div
                  role="menu"
                  className="absolute bottom-13 left-0 z-40 w-56 overflow-hidden rounded-2xl border border-white/12 bg-surface-elevated p-1.5"
                >
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => void handleContinue()}
                    className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-xs font-medium text-zinc-200 transition hover:bg-white/8 hover:text-slate-50"
                  >
                    <span>Continue scene</span>
                    <span className="text-[10px] text-zinc-500">Same beat</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => void handleTimeSkip()}
                    className={
                      Boolean(activeScene.isSleeping) ||
                      activeScene.sceneStatus === "sleeping"
                        ? "mt-0.5 flex w-full items-center justify-between rounded-xl border border-accent/55 bg-accent-burgundy/55 px-3 py-2 text-left text-xs font-semibold text-slate-50 transition hover:bg-accent-primary"
                        : "mt-0.5 flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-xs font-medium text-zinc-200 transition hover:bg-white/8 hover:text-slate-50"
                    }
                  >
                    <span>
                      Skip to {advanceTimeOfDay(activeScene.timeOfDay).dividerLabel}
                    </span>
                    {(Boolean(activeScene.isSleeping) ||
                      activeScene.sceneStatus === "sleeping") && (
                      <span className="text-[9.5px] uppercase text-[#EFE0E0]">
                        Suggested
                      </span>
                    )}
                  </button>
                </div>
              </>
            )}
            <button
              type="button"
              onClick={() => {
                if (isStreaming) return;
                setContinueMenuOpen((prev) => !prev);
              }}
              disabled={isStreaming}
              title="Continue scene or skip time"
              aria-expanded={continueMenuOpen}
              aria-haspopup="menu"
              className="flex h-11 shrink-0 items-center justify-center gap-1 rounded-2xl border border-white/12 bg-surface-elevated px-3 text-xs font-semibold text-zinc-200 transition hover:border-accent-border/65 hover:bg-accent-burgundy/45 hover:text-[#EFE0E0] disabled:opacity-40"
            >
              <FastForward className="h-4 w-4 text-accent-hover" />
              <span className="hidden sm:inline">Continue</span>
            </button>

            <div className="flex flex-1 items-end rounded-2xl border border-white/12 bg-surface-elevated px-3.5 py-2 transition focus-within:border-accent/70">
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
                placeholder={`Reply to ${characterShortName}... (*actions* in italics)`}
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
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-linear-to-tr from-accent-primary to-accent text-slate-50 transition hover:from-accent hover:to-accent-hover active:scale-95 disabled:opacity-40"
              >
                <Send className="h-4.5 w-4.5" />
              </button>
            )}
          </div>
          <p className="mt-1.5 hidden text-center text-[10.5px] text-zinc-500 sm:block">
            <kbd className="rounded bg-white/10 px-1 py-px text-zinc-300">Enter</kbd> to send ·{" "}
            <kbd className="rounded bg-white/10 px-1 py-px text-zinc-300">Shift + Enter</kbd> new line ·{" "}
            Right-click or hold message for actions &amp; clean copy
          </p>
        </div>
      </footer>

      {/* Shared Single Action Menu & Select Text Modal */}
      <MessageActionMenu
        message={menuMessage}
        displayText={menuDisplayText}
        rawText={menuRawText}
        isStreaming={isStreaming}
        onClose={handleCloseActionMenu}
        onCopyClean={(t) => {
          void handleCopyClean(t);
        }}
        onCopyRaw={(t) => {
          void handleCopyRaw(t);
        }}
        onSelectText={handleSelectTextModal}
        onEdit={handleStartEdit}
        onReroll={(id) => {
          void handleRegenerateById(id);
        }}
        onDelete={handleDeleteMessage}
      />

      <SelectTextModal
        text={selectModalText}
        onClose={handleCloseSelectModal}
        onCopy={(t) => {
          void handleCopyClean(t);
        }}
      />

      <QuickSettingsDrawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        chat={chat}
        isDraft={isDraft}
        lastModeLabel={hasAnyKey ? "live" : null}
        activeModelLabel={
          activeModelLabel ||
          (!hasLocalKey && hasServerKey
            ? serverStatus.hasServerGroqKey
              ? "Server key active · Groq"
              : "Server key active · OpenRouter"
            : "")
        }
        styleProfile={styleProfile}
        onChangeResponseLength={handleResponseLengthChange}
        storyEvents={storyEvents}
        worldEntities={worldEntities}
        relationship={relationship}
        activeScene={activeScene}
        autonomousState={autonomousState}
        onUpdateStory={(next) => setStoryEvents(saveStoryMemory(chat.id, next))}
        onUpdateWorld={(next) => setWorldEntities(saveWorldMemory(chat.id, next))}
        onUpdateRelationship={(next) => setRelationship(saveRelationshipMemory(next))}
        onUpdateScene={(next) => {
          const saved = saveActiveScene(chat.id, next);
          activeSceneRef.current = saved;
          setActiveScene(saved);
          if (!isDraft) updateChatSettings(chat.id, { activeScene: saved });
        }}
        onUpdateAutonomy={(next) => {
          const saved = saveAutonomousState(styleAccountKey, character.id, next);
          autonomousRef.current = saved;
          setAutonomousState(saved);
        }}
        isRefreshingMemory={isRefreshingMemory}
        onRefreshMemory={() => {
          void refreshStoryMemory(chat.id, { silent: false });
        }}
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
