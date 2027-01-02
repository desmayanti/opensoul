import type {
  ActiveSceneState,
  AutonomousCharacterState,
  CharacterPromise,
} from "@/types/memory";
import { uid } from "@/lib/utils";

/**
 * Autonomous Character Engine (Priority 4)
 * Persists live mood, energy, activity, pending promises, and lastInteractionAt
 * per `userId × characterId`.
 *
 * NOTE: True background push notifications when the app is completely closed
 * require a dedicated backend scheduler + Web Push VAPID setup. This PWA
 * stays fast and $0-cost when idle, checking elapsed gaps on reopen with
 * zero auto-spam API calls.
 */

const PREFIX_AUTO = "opensoul_autonomy_v1:";
const MAX_PROMISES = 10;
export const REOPEN_GAP_MINUTES = 10;

function makeKey(userId: string, characterId: string): string {
  return `${(userId || "guest").trim().toLowerCase()}::${(characterId || "unknown").trim().toLowerCase()}`;
}

function isBrowser(): boolean {
  return typeof window !== "undefined" && typeof window.localStorage !== "undefined";
}

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

export function createDefaultAutonomousState(seed?: {
  mood?: string;
  activity?: string;
}): AutonomousCharacterState {
  return {
    currentMood: seed?.mood || "curious",
    moodReason: "",
    energy: 72,
    currentActivity: seed?.activity || "waiting nearby",
    pendingPromises: [],
    lastInteractionAt: new Date().toISOString(),
  };
}

export function sanitizeAutonomousState(raw: unknown): AutonomousCharacterState {
  const base = createDefaultAutonomousState();
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return base;
  const obj = raw as Record<string, unknown>;

  const pendingPromises: CharacterPromise[] = Array.isArray(obj.pendingPromises)
    ? obj.pendingPromises
        .filter((p): p is Record<string, unknown> => Boolean(p && typeof p === "object"))
        .map((p) => {
          const text = typeof p.text === "string" ? p.text.trim().slice(0, 140) : "";
          if (!text) return null;
          const status: CharacterPromise["status"] =
            p.status === "kept" || p.status === "broken" ? p.status : "open";
          return {
            id: typeof p.id === "string" && p.id.trim() ? p.id.trim() : uid("prm"),
            text,
            ...(typeof p.dueHint === "string" && p.dueHint.trim()
              ? { dueHint: p.dueHint.trim().slice(0, 48) }
              : {}),
            status,
          } satisfies CharacterPromise;
        })
        .filter((p): p is CharacterPromise => p !== null)
        .slice(0, MAX_PROMISES)
    : [];

  return {
    currentMood:
      typeof obj.currentMood === "string" && obj.currentMood.trim()
        ? obj.currentMood.trim().slice(0, 32)
        : base.currentMood,
    moodReason:
      typeof obj.moodReason === "string" ? obj.moodReason.trim().slice(0, 120) : "",
    energy: clamp(
      typeof obj.energy === "number" && Number.isFinite(obj.energy)
        ? Math.round(obj.energy)
        : 72,
      0,
      100
    ),
    currentActivity:
      typeof obj.currentActivity === "string" && obj.currentActivity.trim()
        ? obj.currentActivity.trim().slice(0, 100)
        : base.currentActivity,
    pendingPromises,
    lastInteractionAt:
      typeof obj.lastInteractionAt === "string" && obj.lastInteractionAt.trim()
        ? obj.lastInteractionAt
        : base.lastInteractionAt,
  };
}

export function loadAutonomousState(
  userId: string,
  characterId: string
): AutonomousCharacterState {
  if (!isBrowser()) return createDefaultAutonomousState();
  try {
    const raw = window.localStorage.getItem(`${PREFIX_AUTO}${makeKey(userId, characterId)}`);
    if (!raw) return createDefaultAutonomousState();
    return sanitizeAutonomousState(JSON.parse(raw));
  } catch {
    return createDefaultAutonomousState();
  }
}

export function saveAutonomousState(
  userId: string,
  characterId: string,
  state: AutonomousCharacterState
): AutonomousCharacterState {
  const clean = sanitizeAutonomousState(state);
  if (!isBrowser()) return clean;
  try {
    window.localStorage.setItem(
      `${PREFIX_AUTO}${makeKey(userId, characterId)}`,
      JSON.stringify(clean)
    );
  } catch {
    // Ignore storage quota errors safely
  }
  return clean;
}

export function applyAutonomyPatch(
  current: AutonomousCharacterState,
  patch: {
    currentMood?: string;
    moodReason?: string;
    energy?: number;
    currentActivity?: string;
    promiseUpserts?: Array<{
      id?: string;
      text: string;
      dueHint?: string;
      status?: "open" | "kept" | "broken";
    }>;
  }
): AutonomousCharacterState {
  const nextPromises = [...current.pendingPromises];
  for (const pu of patch.promiseUpserts ?? []) {
    const text = typeof pu?.text === "string" ? pu.text.trim().slice(0, 140) : "";
    if (!text) continue;
    const idx = nextPromises.findIndex(
      (p) =>
        (pu.id && p.id === pu.id) ||
        p.text.toLowerCase() === text.toLowerCase()
    );
    const status: CharacterPromise["status"] =
      pu.status === "kept" || pu.status === "broken" ? pu.status : "open";
    if (idx !== -1) {
      nextPromises[idx] = {
        ...nextPromises[idx],
        text,
        ...(pu.dueHint ? { dueHint: pu.dueHint.slice(0, 48) } : {}),
        status,
      };
    } else {
      nextPromises.push({
        id: pu.id || uid("prm"),
        text,
        ...(pu.dueHint ? { dueHint: pu.dueHint.slice(0, 48) } : {}),
        status,
      });
    }
  }

  return sanitizeAutonomousState({
    ...current,
    ...(typeof patch.currentMood === "string" && patch.currentMood.trim()
      ? { currentMood: patch.currentMood.trim() }
      : {}),
    ...(typeof patch.moodReason === "string" ? { moodReason: patch.moodReason.trim() } : {}),
    ...(typeof patch.energy === "number" && Number.isFinite(patch.energy)
      ? { energy: clamp(Math.round(patch.energy), 0, 100) }
      : {}),
    ...(typeof patch.currentActivity === "string" && patch.currentActivity.trim()
      ? { currentActivity: patch.currentActivity.trim() }
      : {}),
    pendingPromises: nextPromises,
    lastInteractionAt: new Date().toISOString(),
  });
}

/**
 * Lightweight zero-API-cost mood/energy update executed synchronously after each turn.
 */
export function inferQuickAutonomyUpdate(
  current: AutonomousCharacterState,
  lastUserMessage: string
): AutonomousCharacterState {
  const text = lastUserMessage.trim();
  const angry = /\b(angry|mad|hate|idiot|stupid|shut up|wtf|marah|benci|bodoh|gila|anjir|bohong|selingkuh)\b/i.test(text) || /[?!]{2,}/.test(text);
  const sad = /\b(cry|crying|sad|hurt|scared|sorry|leave me|nangis|sedih|sakit|takut|maaf|hancur)\b/i.test(text);
  const happy = /\b(love|happy|yay|hug|kiss|thank|cute|cinta|sayang|senang|seneng|peluk|cium|makasih)\b/i.test(text);

  let nextMood = current.currentMood;
  let nextReason = current.moodReason;
  let nextEnergy = current.energy;

  if (angry) {
    nextMood = "annoyed";
    nextReason = "heated exchange just happened";
    nextEnergy = clamp(current.energy + 10, 0, 100);
  } else if (sad) {
    nextMood = "worried";
    nextReason = "user seemed hurt or vulnerable";
    nextEnergy = clamp(current.energy - 8, 15, 100);
  } else if (happy) {
    nextMood = "happy";
    nextReason = "warm, affectionate moment";
    nextEnergy = clamp(current.energy + 8, 0, 100);
  }

  return {
    ...current,
    currentMood: nextMood,
    moodReason: nextReason,
    energy: nextEnergy,
    lastInteractionAt: new Date().toISOString(),
  };
}

export function getElapsedMinutes(lastInteractionAt: string, nowMs = Date.now()): number {
  const ts = Date.parse(lastInteractionAt);
  if (!Number.isFinite(ts)) return 0;
  return Math.max(0, Math.floor((nowMs - ts) / 60_000));
}

export function formatElapsedGap(minutes: number): string {
  if (minutes < 60) return `${minutes} min`;
  const hrs = Math.floor(minutes / 60);
  if (hrs < 24) return `${hrs} hr`;
  const days = Math.floor(hrs / 24);
  return `${days} day${days === 1 ? "" : "s"}`;
}

export function buildAutonomousPromptBlock(
  state: AutonomousCharacterState | null | undefined,
  charName: string
): string {
  if (!state) return "";
  const openPromises = state.pendingPromises.filter((p) => p.status === "open");
  const lines = [
    `[CHARACTER LIVE STATE — ${charName.toUpperCase()} ACTS INDEPENDENTLY]`,
    `- Current mood: ${state.currentMood}${state.moodReason ? ` (${state.moodReason})` : ""} | Energy: ${state.energy}/100`,
    `- Current activity: ${state.currentActivity}`,
    ...(openPromises.length > 0
      ? [
          `- Open promises to remember: ${openPromises
            .map((p) => `${p.text}${p.dueHint ? ` (${p.dueHint})` : ""}`)
            .join("; ")}`,
        ]
      : []),
    `- Initiative rule: Act on this mood/activity naturally instead of waiting passively for directions. Bring up open promises when relevant, shift topic if bored, or push back if annoyed.`,
  ];
  return lines.join("\n");
}

export function buildAutonomousReopenCue(params: {
  charName: string;
  userName: string;
  elapsedMinutes: number;
  state: AutonomousCharacterState;
  scene?: ActiveSceneState | null;
}): string {
  const { charName, userName, elapsedMinutes, state, scene } = params;
  const openPromises = state.pendingPromises.filter((p) => p.status === "open");
  const threads = scene?.unresolvedThreads ?? [];
  const gapLabel = formatElapsedGap(elapsedMinutes);

  const refs: string[] = [];
  if (openPromises.length > 0) refs.push(`open promise: "${openPromises[0].text}"`);
  if (threads.length > 0) refs.push(`unresolved thread: "${threads[0]}"`);

  return `(Autonomous check-in: ~${gapLabel} have passed since ${userName} last replied. As ${charName}, speak first right now — naturally reference the gap, your current mood "${state.currentMood}", and what you were doing ("${state.currentActivity}")${refs.length > 0 ? `, and casually bring up ${refs.join(" / ")}` : ""}. Do NOT act or speak for ${userName}.)`;
}
