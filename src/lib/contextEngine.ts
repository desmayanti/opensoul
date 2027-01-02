import type { ActiveSceneState, SceneStatus } from "@/types/memory";

const PREFIX_SCENE = "opensoul_scene_v1:";

const SLEEP_SIGNAL_REGEX =
  /\b(?:good\s*night|goodnight|gn|tidur|tertidur|ketiduran|bobok|sleep|asleep|fall(?:s|ing)?\s+asleep|fell\s+asleep|drift(?:s|ing)?\s+off|selamat\s*malam|met\s*malem|tutup\s*mata|merem)\b|\b(?:close|closes|closing|closed)\s+(?:my|her|his|their|our)\s+eyes\b/i;

const WINDING_DOWN_REGEX =
  /\b(?:sleepy|ngantuk|mengantuk|yawn(?:s|ing)?|menguap|exhausted|capek\s+banget|lay\s+down|lie\s+down|rebahan|blanket|selimut|turn(?:s|ing)?\s+off\s+the\s+lights?|matiin\s+lampu)\b/i;

const TIME_SKIP_REGEX =
  /\b(?:time\s*skip|next\s+morning|skip\s+to\s+(?:the\s+)?(?:next\s+)?morning|besok\s+pagi|keesokan\s+paginya|keesokan\s+harinya|pagi\s+berikutnya)\b|^\s*(?:\*\s*)?skip(?:\s*\*|\s*[.!])*\s*$/i;

export function detectSceneStateCue(
  lastUserMessage = "",
  lastAssistantMessage = ""
): {
  sceneStatus: SceneStatus;
  isSleeping: boolean;
  isSleepCue: boolean;
} {
  const userSleep = SLEEP_SIGNAL_REGEX.test(lastUserMessage);
  const assistantSleep = SLEEP_SIGNAL_REGEX.test(lastAssistantMessage);
  if (userSleep || assistantSleep) {
    return { sceneStatus: "sleeping", isSleeping: true, isSleepCue: true };
  }
  const winding =
    WINDING_DOWN_REGEX.test(lastUserMessage) ||
    WINDING_DOWN_REGEX.test(lastAssistantMessage);
  if (winding) {
    return { sceneStatus: "winding_down", isSleeping: false, isSleepCue: false };
  }
  return { sceneStatus: "active", isSleeping: false, isSleepCue: false };
}

export function detectTimeSkipCue(text: string): boolean {
  if (!text?.trim()) return false;
  return TIME_SKIP_REGEX.test(text.trim());
}

export function advanceTimeOfDay(currentTimeOfDay = ""): {
  nextTimeOfDay: string;
  dividerLabel: string;
} {
  const lower = currentTimeOfDay.trim().toLowerCase();
  if (!lower || /night|malam|midnight|late|sleep|tidur/.test(lower)) {
    return { nextTimeOfDay: "next morning", dividerLabel: "Next Morning" };
  }
  if (/morning|pagi|dawn|subuh/.test(lower)) {
    return { nextTimeOfDay: "afternoon", dividerLabel: "Later That Afternoon" };
  }
  if (/afternoon|noon|siang|sore/.test(lower)) {
    return { nextTimeOfDay: "evening", dividerLabel: "Later That Evening" };
  }
  return { nextTimeOfDay: "next morning", dividerLabel: "Next Morning" };
}

function norm(sessionId?: string | null): string {
  return (sessionId ?? "").trim().toLowerCase() || "draft";
}

function isBrowser(): boolean {
  return typeof window !== "undefined" && typeof window.localStorage !== "undefined";
}

export function createDefaultActiveScene(overrides?: {
  activeSpeakers?: string[];
  location?: string;
  currentSituation?: string;
}): ActiveSceneState {
  return {
    activeSpeakers: overrides?.activeSpeakers ?? [],
    location: overrides?.location ?? "",
    timeOfDay: "",
    currentSituation: overrides?.currentSituation ?? "",
    lastCharacterAction: "",
    knowledgeBoundaries: {
      charKnows: [],
      charDoesNotKnow: [],
    },
    unresolvedThreads: [],
    updatedAt: new Date().toISOString(),
  };
}

function cleanStringList(raw: unknown, max = 12): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    if (typeof item !== "string") continue;
    const clean = item.trim().slice(0, 140);
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
    if (out.length >= max) break;
  }
  return out;
}

export function sanitizeActiveScene(raw: unknown): ActiveSceneState {
  const base = createDefaultActiveScene();
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return base;
  const obj = raw as Record<string, unknown>;
  const kb =
    obj.knowledgeBoundaries &&
    typeof obj.knowledgeBoundaries === "object" &&
    !Array.isArray(obj.knowledgeBoundaries)
      ? (obj.knowledgeBoundaries as Record<string, unknown>)
      : {};

  return {
    activeSpeakers: cleanStringList(obj.activeSpeakers, 8),
    location: typeof obj.location === "string" ? obj.location.trim().slice(0, 80) : "",
    timeOfDay: typeof obj.timeOfDay === "string" ? obj.timeOfDay.trim().slice(0, 48) : "",
    currentSituation:
      typeof obj.currentSituation === "string"
        ? obj.currentSituation.trim().slice(0, 220)
        : "",
    lastCharacterAction:
      typeof obj.lastCharacterAction === "string"
        ? obj.lastCharacterAction.trim().slice(0, 180)
        : "",
    knowledgeBoundaries: {
      charKnows: cleanStringList(kb.charKnows, 10),
      charDoesNotKnow: cleanStringList(kb.charDoesNotKnow, 10),
    },
    unresolvedThreads: cleanStringList(obj.unresolvedThreads, 10),
    ...(typeof obj.isSleeping === "boolean" ? { isSleeping: obj.isSleeping } : {}),
    ...(obj.sceneStatus === "active" ||
    obj.sceneStatus === "winding_down" ||
    obj.sceneStatus === "sleeping"
      ? { sceneStatus: obj.sceneStatus }
      : {}),
    updatedAt:
      typeof obj.updatedAt === "string" && obj.updatedAt.trim()
        ? obj.updatedAt
        : base.updatedAt,
  };
}

/**
 * Loads persisted ActiveSceneState for a storyline session (localStorage backed,
 * abstracted cleanly for future Supabase sync).
 */
export function loadActiveScene(sessionId: string): ActiveSceneState {
  if (!isBrowser()) return createDefaultActiveScene();
  try {
    const raw = window.localStorage.getItem(`${PREFIX_SCENE}${norm(sessionId)}`);
    if (!raw) return createDefaultActiveScene();
    return sanitizeActiveScene(JSON.parse(raw));
  } catch {
    return createDefaultActiveScene();
  }
}

export function saveActiveScene(
  sessionId: string,
  scene: ActiveSceneState
): ActiveSceneState {
  const clean = sanitizeActiveScene({
    ...scene,
    updatedAt: new Date().toISOString(),
  });
  if (!isBrowser()) return clean;
  try {
    window.localStorage.setItem(
      `${PREFIX_SCENE}${norm(sessionId)}`,
      JSON.stringify(clean)
    );
  } catch {
    // Ignore storage quota errors safely
  }
  return clean;
}

export interface SceneConsolidationPatch {
  activeSpeakers?: string[];
  location?: string;
  timeOfDay?: string;
  currentSituation?: string;
  lastCharacterAction?: string;
  unresolvedThreads?: string[];
  charKnowsAdd?: string[];
  charDoesNotKnowAdd?: string[];
  charDoesNotKnowRemove?: string[];
}

export function mergeScenePatch(
  current: ActiveSceneState,
  patch: SceneConsolidationPatch
): ActiveSceneState {
  const removeSet = new Set(
    (patch.charDoesNotKnowRemove ?? []).map((s) => s.trim().toLowerCase()).filter(Boolean)
  );
  const nextKnows = cleanStringList(
    [...current.knowledgeBoundaries.charKnows, ...(patch.charKnowsAdd ?? [])],
    10
  );
  const nextDoesNotKnow = cleanStringList(
    [
      ...current.knowledgeBoundaries.charDoesNotKnow.filter(
        (item) => !removeSet.has(item.trim().toLowerCase())
      ),
      ...(patch.charDoesNotKnowAdd ?? []),
    ],
    10
  );

  return sanitizeActiveScene({
    activeSpeakers:
      Array.isArray(patch.activeSpeakers) && patch.activeSpeakers.length > 0
        ? patch.activeSpeakers
        : current.activeSpeakers,
    location:
      typeof patch.location === "string" && patch.location.trim()
        ? patch.location
        : current.location,
    timeOfDay:
      typeof patch.timeOfDay === "string" && patch.timeOfDay.trim()
        ? patch.timeOfDay
        : current.timeOfDay,
    currentSituation:
      typeof patch.currentSituation === "string" && patch.currentSituation.trim()
        ? patch.currentSituation
        : current.currentSituation,
    lastCharacterAction:
      typeof patch.lastCharacterAction === "string" && patch.lastCharacterAction.trim()
        ? patch.lastCharacterAction
        : current.lastCharacterAction,
    knowledgeBoundaries: {
      charKnows: nextKnows,
      charDoesNotKnow: nextDoesNotKnow,
    },
    unresolvedThreads:
      Array.isArray(patch.unresolvedThreads) && patch.unresolvedThreads.length > 0
        ? patch.unresolvedThreads
        : current.unresolvedThreads,
    ...(current.isSleeping !== undefined ? { isSleeping: current.isSleeping } : {}),
    ...(current.sceneStatus !== undefined ? { sceneStatus: current.sceneStatus } : {}),
    updatedAt: new Date().toISOString(),
  });
}

/**
 * Extracts a compact last concrete *action* beat from an assistant reply so
 * `ActiveSceneState.lastCharacterAction` updates synchronously on every turn.
 */
export function extractLastActionBeat(assistantText: string): string {
  const actions = assistantText.match(/\*([^*]+)\*/g);
  if (!actions || actions.length === 0) return "";
  const last = actions[actions.length - 1].replace(/\*/g, "").trim();
  return last.length > 160 ? `${last.slice(0, 157).trimEnd()}...` : last;
}

export function formatActiveScenePromptBlock(
  scene: ActiveSceneState | null | undefined,
  charName: string
): string {
  if (!scene) return "";
  const lines: string[] = [];
  if (scene.location) lines.push(`- Location: ${scene.location}`);
  if (scene.timeOfDay) lines.push(`- Time / Atmosphere: ${scene.timeOfDay}`);
  if (scene.activeSpeakers.length > 0) {
    lines.push(`- Present in scene: ${scene.activeSpeakers.join(", ")}`);
  }
  if (scene.currentSituation) {
    lines.push(`- Current situation: ${scene.currentSituation}`);
  }
  if (scene.lastCharacterAction) {
    lines.push(`- Last action by ${charName}: ${scene.lastCharacterAction}`);
  }
  if (scene.knowledgeBoundaries.charKnows.length > 0) {
    lines.push(`- ${charName} KNOWS: ${scene.knowledgeBoundaries.charKnows.join("; ")}`);
  }
  if (scene.knowledgeBoundaries.charDoesNotKnow.length > 0) {
    lines.push(
      `- ${charName} DOES NOT KNOW YET (NEVER mention or magically guess these!): ${scene.knowledgeBoundaries.charDoesNotKnow.join("; ")}`
    );
  }
  if (scene.unresolvedThreads.length > 0) {
    lines.push(`- Open/unresolved threads: ${scene.unresolvedThreads.join("; ")}`);
  }
  if (scene.isSleeping || scene.sceneStatus === "sleeping") {
    lines.push("- Scene status: SLEEPING (quiet wrap-up — do NOT force cheesy dialogue)");
  } else if (scene.sceneStatus === "winding_down") {
    lines.push("- Scene status: winding down toward rest/sleep");
  }
  if (lines.length === 0) return "";
  return `[ACTIVE SCENE CONTEXT — STAY CONTINUOUS & RESPECT KNOWLEDGE BOUNDARIES]\n${lines.join("\n")}`;
}
