import type { Character } from "@/types";
import type {
  CharacterMemoryRecord,
  MemoryConsolidationPatch,
  RelationshipMemoryNote,
  RelationshipMemoryRecord,
  RelationshipNoteCategory,
  RetrievedMemoryBundle,
  RetrievedMemoryItem,
  StoryMemoryEvent,
  UserMemoryStore,
  WorldEntityCategory,
  WorldMemoryEntity,
} from "@/types/memory";
import { loadUserStyleProfile } from "@/lib/styleStorage";
import { uid } from "@/lib/utils";

/**
 * 5-Layer Continuous Learning Memory Engine
 * 1. User Memory         (global per user: style profile + persistent facts/preferences)
 * 2. Character Memory    (per character: core identity, traits, quirks, learned notes, mood baseline)
 * 3. Relationship Memory (per userId × characterId: label, trust/affection/tension, max 12 notes)
 * 4. Story Memory        (per session/storyline: max 20 dated key plot events w/ importance & status)
 * 5. World Memory        (per session/world: max 20 entities: places, jobs, family, NPCs, rules)
 *
 * Storage is abstracted cleanly behind per-layer load/save helpers so swapping
 * localStorage → Supabase tables later requires editing only this file.
 */

const PREFIX_USER = "opensoul_mem_user_v2:";
const PREFIX_CHAR = "opensoul_mem_char_v2:";
const PREFIX_REL = "opensoul_mem_rel_v2:";
const PREFIX_STORY = "opensoul_mem_story_v2:";
const PREFIX_WORLD = "opensoul_mem_world_v2:";

export const MAX_STORY_EVENTS = 20;
export const MAX_WORLD_ENTITIES = 20;
export const MAX_RELATIONSHIP_NOTES = 12;
const MAX_USER_FACTS = 16;
const MAX_CHAR_LEARNED_NOTES = 12;

const STOP_WORDS = new Set([
  "the", "and", "for", "that", "this", "with", "from", "have", "just", "what",
  "when", "where", "who", "how", "why", "you", "your", "are", "was", "were",
  "been", "will", "would", "could", "should", "not", "but", "about", "into",
  "yang", "dan", "ini", "itu", "aku", "kamu", "gue", "lo", "saya", "anda",
  "apa", "kenapa", "gimana", "kalau", "kalo", "tapi", "cuma", "buat", "sama",
  "dari", "ada", "bisa", "mau", "udah", "belum", "gak", "nggak", "lagi", "aja",
]);

function norm(value?: string | null): string {
  return (value ?? "").trim().toLowerCase() || "guest";
}

function isBrowser(): boolean {
  return typeof window !== "undefined" && typeof window.localStorage !== "undefined";
}

function readJson<T>(key: string): T | null {
  if (!isBrowser()) return null;
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function writeJson<T>(key: string, value: T): void {
  if (!isBrowser()) return;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota errors safely
  }
}

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

function clampImportance(n: unknown): 1 | 2 | 3 | 4 | 5 {
  const num = typeof n === "number" && Number.isFinite(n) ? Math.round(n) : 3;
  return clamp(num, 1, 5) as 1 | 2 | 3 | 4 | 5;
}

export function extractKeywords(text: string, maxCount = 8): string[] {
  const tokens = text
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, " ")
    .split(/\s+/)
    .filter((w) => (w.length >= 3 || /^\d+$/.test(w)) && !STOP_WORDS.has(w));
  const unique: string[] = [];
  for (const t of tokens) {
    if (!unique.includes(t)) unique.push(t);
    if (unique.length >= maxCount) break;
  }
  return unique;
}

export function formatRelativeAge(isoDate: string, nowMs = Date.now()): string {
  const ts = Date.parse(isoDate);
  if (!Number.isFinite(ts)) return "";
  const diffSec = Math.max(0, Math.floor((nowMs - ts) / 1000));
  if (diffSec < 60) return "baru saja";
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `~${diffMin} menit lalu`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `~${diffHr} jam lalu`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 7) return `~${diffDay} hari lalu`;
  const diffWeek = Math.floor(diffDay / 7);
  if (diffWeek < 5) return `~${diffWeek} minggu lalu`;
  const diffMonth = Math.max(1, Math.floor(diffDay / 30));
  return `~${diffMonth} bulan lalu`;
}

/* ---------------- Layer 1: User Memory (global per user) ---------------- */

export function loadUserMemory(userId: string): UserMemoryStore {
  const key = `${PREFIX_USER}${norm(userId)}`;
  const stored = readJson<Partial<UserMemoryStore>>(key);
  return {
    styleProfile: loadUserStyleProfile(userId),
    persistentFacts: Array.isArray(stored?.persistentFacts)
      ? stored.persistentFacts.filter((s): s is string => typeof s === "string" && Boolean(s.trim())).slice(0, MAX_USER_FACTS)
      : [],
    preferences: Array.isArray(stored?.preferences)
      ? stored.preferences.filter((s): s is string => typeof s === "string" && Boolean(s.trim())).slice(0, 12)
      : [],
    updatedAt: typeof stored?.updatedAt === "string" ? stored.updatedAt : new Date().toISOString(),
  };
}

export function saveUserMemory(userId: string, memory: Omit<UserMemoryStore, "styleProfile">): void {
  writeJson(`${PREFIX_USER}${norm(userId)}`, {
    persistentFacts: memory.persistentFacts.slice(0, MAX_USER_FACTS),
    preferences: memory.preferences.slice(0, 12),
    updatedAt: new Date().toISOString(),
  });
}

/* ---------------- Layer 2: Character Memory (per character) ---------------- */

export function loadCharacterMemory(
  characterId: string,
  seed?: { coreIdentity?: string; moodBaseline?: string }
): CharacterMemoryRecord {
  const key = `${PREFIX_CHAR}${norm(characterId)}`;
  const stored = readJson<Partial<CharacterMemoryRecord>>(key);
  return {
    characterId,
    coreIdentity:
      typeof stored?.coreIdentity === "string" && stored.coreIdentity.trim()
        ? stored.coreIdentity
        : seed?.coreIdentity ?? "",
    traits: Array.isArray(stored?.traits)
      ? stored.traits.filter((s): s is string => typeof s === "string" && Boolean(s.trim())).slice(0, 10)
      : [],
    speakingQuirks: Array.isArray(stored?.speakingQuirks)
      ? stored.speakingQuirks.filter((s): s is string => typeof s === "string" && Boolean(s.trim())).slice(0, 10)
      : [],
    learnedNotes: Array.isArray(stored?.learnedNotes)
      ? stored.learnedNotes.filter((s): s is string => typeof s === "string" && Boolean(s.trim())).slice(0, MAX_CHAR_LEARNED_NOTES)
      : [],
    moodBaseline:
      typeof stored?.moodBaseline === "string" && stored.moodBaseline.trim()
        ? stored.moodBaseline
        : seed?.moodBaseline ?? "neutral",
    updatedAt: typeof stored?.updatedAt === "string" ? stored.updatedAt : new Date().toISOString(),
  };
}

export function saveCharacterMemory(record: CharacterMemoryRecord): CharacterMemoryRecord {
  const clean: CharacterMemoryRecord = {
    ...record,
    learnedNotes: record.learnedNotes.slice(0, MAX_CHAR_LEARNED_NOTES),
    updatedAt: new Date().toISOString(),
  };
  writeJson(`${PREFIX_CHAR}${norm(record.characterId)}`, clean);
  return clean;
}

/* ---------------- Layer 3: Relationship Memory (per userId × characterId) ---------------- */

export function makeRelationshipKey(userId: string, characterId: string): string {
  return `${norm(userId)}::${norm(characterId)}`;
}

export function loadRelationshipMemory(
  userId: string,
  characterId: string,
  defaultLabel?: string
): RelationshipMemoryRecord {
  const relKey = makeRelationshipKey(userId, characterId);
  const stored = readJson<Partial<RelationshipMemoryRecord>>(`${PREFIX_REL}${relKey}`);
  return {
    key: relKey,
    userId: norm(userId),
    characterId: norm(characterId),
    label:
      typeof stored?.label === "string" && stored.label.trim()
        ? stored.label.trim()
        : defaultLabel?.trim() || "acquaintances",
    trust: clamp(typeof stored?.trust === "number" ? stored.trust : 50, 0, 100),
    affection: clamp(typeof stored?.affection === "number" ? stored.affection : 50, 0, 100),
    tension: clamp(typeof stored?.tension === "number" ? stored.tension : 25, 0, 100),
    notes: Array.isArray(stored?.notes)
      ? stored.notes
          .filter((n): n is RelationshipMemoryNote => Boolean(n && typeof n.text === "string" && n.text.trim()))
          .slice(0, MAX_RELATIONSHIP_NOTES)
      : [],
    updatedAt: typeof stored?.updatedAt === "string" ? stored.updatedAt : new Date().toISOString(),
  };
}

function pruneRelationshipNotes(notes: RelationshipMemoryNote[]): RelationshipMemoryNote[] {
  if (notes.length <= MAX_RELATIONSHIP_NOTES) return notes;
  const sorted = [...notes].sort((a, b) => {
    if (Boolean(a.pinned) !== Boolean(b.pinned)) return a.pinned ? -1 : 1;
    if (a.status !== b.status) return a.status === "active" ? -1 : 1;
    if (a.importance !== b.importance) return b.importance - a.importance;
    return Date.parse(b.updatedAt) - Date.parse(a.updatedAt);
  });
  return sorted.slice(0, MAX_RELATIONSHIP_NOTES);
}

export function saveRelationshipMemory(record: RelationshipMemoryRecord): RelationshipMemoryRecord {
  const clean: RelationshipMemoryRecord = {
    ...record,
    trust: clamp(Math.round(record.trust), 0, 100),
    affection: clamp(Math.round(record.affection), 0, 100),
    tension: clamp(Math.round(record.tension), 0, 100),
    notes: pruneRelationshipNotes(record.notes),
    updatedAt: new Date().toISOString(),
  };
  writeJson(`${PREFIX_REL}${record.key}`, clean);
  return clean;
}

/* ---------------- Layer 4: Story Memory (per session/storyline) ---------------- */

function pruneStoryEvents(events: StoryMemoryEvent[]): StoryMemoryEvent[] {
  if (events.length <= MAX_STORY_EVENTS) return events;
  const sorted = [...events].sort((a, b) => {
    if (Boolean(a.pinned) !== Boolean(b.pinned)) return a.pinned ? -1 : 1;
    if (a.status !== b.status) return a.status === "active" ? -1 : 1;
    if (a.importance !== b.importance) return b.importance - a.importance;
    return Date.parse(b.updatedAt) - Date.parse(a.updatedAt);
  });
  return sorted.slice(0, MAX_STORY_EVENTS);
}

export function loadStoryMemory(sessionId: string): StoryMemoryEvent[] {
  const stored = readJson<StoryMemoryEvent[]>(`${PREFIX_STORY}${norm(sessionId)}`);
  if (!Array.isArray(stored)) return [];
  return pruneStoryEvents(
    stored.filter(
      (e) => e && typeof e.summary === "string" && e.summary.trim().length > 0
    )
  );
}

export function saveStoryMemory(
  sessionId: string,
  events: StoryMemoryEvent[]
): StoryMemoryEvent[] {
  const pruned = pruneStoryEvents(events);
  writeJson(`${PREFIX_STORY}${norm(sessionId)}`, pruned);
  return pruned;
}

/* ---------------- Layer 5: World Memory (per session/world) ---------------- */

function pruneWorldEntities(entities: WorldMemoryEntity[]): WorldMemoryEntity[] {
  if (entities.length <= MAX_WORLD_ENTITIES) return entities;
  const sorted = [...entities].sort((a, b) => {
    if (Boolean(a.pinned) !== Boolean(b.pinned)) return a.pinned ? -1 : 1;
    return Date.parse(b.updatedAt) - Date.parse(a.updatedAt);
  });
  return sorted.slice(0, MAX_WORLD_ENTITIES);
}

export function loadWorldMemory(sessionId: string): WorldMemoryEntity[] {
  const stored = readJson<WorldMemoryEntity[]>(`${PREFIX_WORLD}${norm(sessionId)}`);
  if (!Array.isArray(stored)) return [];
  return pruneWorldEntities(
    stored.filter(
      (e) => e && typeof e.name === "string" && e.name.trim().length > 0
    )
  );
}

export function saveWorldMemory(
  sessionId: string,
  entities: WorldMemoryEntity[]
): WorldMemoryEntity[] {
  const pruned = pruneWorldEntities(entities);
  writeJson(`${PREFIX_WORLD}${norm(sessionId)}`, pruned);
  return pruned;
}

/* ---------------- Smart Consolidation Patch Applier ---------------- */

function mergeStringList(existing: string[], additions: string[], cap: number): string[] {
  const seen = new Set(existing.map((s) => s.trim().toLowerCase()));
  const next = [...existing];
  for (const item of additions) {
    const clean = item.trim().slice(0, 160);
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    next.push(clean);
  }
  return next.slice(-cap);
}

function similarityHit(a: string, b: string): boolean {
  const la = a.trim().toLowerCase();
  const lb = b.trim().toLowerCase();
  if (!la || !lb) return false;
  if (la === lb) return true;
  const ka = new Set(extractKeywords(la, 10));
  const kb = extractKeywords(lb, 10);
  if (ka.size === 0 || kb.length === 0) return false;
  const overlap = kb.filter((k) => ka.has(k)).length;
  return overlap / Math.max(ka.size, kb.length) >= 0.85;
}

export function applyMemoryConsolidationPatch(params: {
  userId: string;
  characterId: string;
  sessionId: string;
  patch: MemoryConsolidationPatch;
  defaultRelLabel?: string;
}): {
  userMemory: UserMemoryStore;
  characterMemory: CharacterMemoryRecord;
  relationshipMemory: RelationshipMemoryRecord;
  storyEvents: StoryMemoryEvent[];
  worldEntities: WorldMemoryEntity[];
} {
  const { userId, characterId, sessionId, patch, defaultRelLabel } = params;
  const now = new Date().toISOString();

  // 1. User Memory facts
  const userMem = loadUserMemory(userId);
  if (Array.isArray(patch.userFactsUpsert) && patch.userFactsUpsert.length > 0) {
    const nextFacts = mergeStringList(userMem.persistentFacts, patch.userFactsUpsert, MAX_USER_FACTS);
    saveUserMemory(userId, { persistentFacts: nextFacts, preferences: userMem.preferences, updatedAt: now });
    userMem.persistentFacts = nextFacts;
    userMem.updatedAt = now;
  }

  // 2. Character Memory learned notes + mood baseline
  const charMem = loadCharacterMemory(characterId);
  let charDirty = false;
  if (Array.isArray(patch.characterLearnedNotesUpsert) && patch.characterLearnedNotesUpsert.length > 0) {
    charMem.learnedNotes = mergeStringList(
      charMem.learnedNotes,
      patch.characterLearnedNotesUpsert,
      MAX_CHAR_LEARNED_NOTES
    );
    charDirty = true;
  }
  if (typeof patch.characterMoodBaseline === "string" && patch.characterMoodBaseline.trim()) {
    charMem.moodBaseline = patch.characterMoodBaseline.trim().slice(0, 40);
    charDirty = true;
  }
  const savedCharMem = charDirty ? saveCharacterMemory(charMem) : charMem;

  // 3. Relationship Memory
  let relMem = loadRelationshipMemory(userId, characterId, defaultRelLabel);
  if (patch.relationshipPatch) {
    const rp = patch.relationshipPatch;
    if (typeof rp.label === "string" && rp.label.trim()) {
      relMem.label = rp.label.trim().slice(0, 48);
    }
    if (typeof rp.trustDelta === "number" && Number.isFinite(rp.trustDelta)) {
      relMem.trust = clamp(relMem.trust + clamp(rp.trustDelta, -25, 25), 0, 100);
    }
    if (typeof rp.affectionDelta === "number" && Number.isFinite(rp.affectionDelta)) {
      relMem.affection = clamp(relMem.affection + clamp(rp.affectionDelta, -25, 25), 0, 100);
    }
    if (typeof rp.tensionDelta === "number" && Number.isFinite(rp.tensionDelta)) {
      relMem.tension = clamp(relMem.tension + clamp(rp.tensionDelta, -25, 25), 0, 100);
    }
    const nextNotes = [...relMem.notes];
    for (const nu of rp.noteUpserts ?? []) {
      const text = typeof nu?.text === "string" ? nu.text.trim().slice(0, 180) : "";
      if (!text) continue;
      const existingIdx = nextNotes.findIndex(
        (n) => (nu.id && n.id === nu.id) || similarityHit(n.text, text)
      );
      const validCat: RelationshipNoteCategory =
        nu.category === "joke" ||
        nu.category === "nickname" ||
        nu.category === "milestone" ||
        nu.category === "conflict" ||
        nu.category === "promise"
          ? nu.category
          : "other";
      if (existingIdx !== -1) {
        nextNotes[existingIdx] = {
          ...nextNotes[existingIdx],
          category: validCat,
          text,
          importance: clampImportance(nu.importance ?? nextNotes[existingIdx].importance),
          status: nu.status === "resolved" ? "resolved" : "active",
          updatedAt: now,
        };
      } else {
        nextNotes.push({
          id: nu.id || uid("reln"),
          category: validCat,
          text,
          importance: clampImportance(nu.importance),
          status: nu.status === "resolved" ? "resolved" : "active",
          createdAt: now,
          updatedAt: now,
        });
      }
    }
    relMem = saveRelationshipMemory({ ...relMem, notes: nextNotes });
  }

  // 4. Story Memory events (upsert + resolve, capped at 20)
  const storyEvents = [...loadStoryMemory(sessionId)];
  for (const resId of patch.storyResolutions ?? []) {
    const idx = storyEvents.findIndex(
      (e) => e.id === resId || similarityHit(e.summary, resId)
    );
    if (idx !== -1) {
      storyEvents[idx] = { ...storyEvents[idx], status: "resolved", updatedAt: now };
    }
  }
  for (const su of patch.storyUpserts ?? []) {
    const summary = typeof su?.summary === "string" ? su.summary.trim().slice(0, 220) : "";
    if (!summary) continue;
    const kw = Array.isArray(su.keywords) && su.keywords.length > 0
      ? su.keywords.map((k) => String(k).toLowerCase().trim()).filter(Boolean).slice(0, 8)
      : extractKeywords(summary, 8);
    const existingIdx = storyEvents.findIndex(
      (e) => (su.id && e.id === su.id) || similarityHit(e.summary, summary)
    );
    if (existingIdx !== -1) {
      const mergedKw = [...new Set([...storyEvents[existingIdx].keywords, ...kw])].slice(0, 10);
      storyEvents[existingIdx] = {
        ...storyEvents[existingIdx],
        summary,
        keywords: mergedKw,
        importance: clampImportance(su.importance ?? storyEvents[existingIdx].importance),
        status: su.status === "resolved" ? "resolved" : "active",
        updatedAt: now,
      };
    } else {
      storyEvents.push({
        id: su.id || uid("evt"),
        summary,
        keywords: kw,
        importance: clampImportance(su.importance),
        createdAt: now,
        updatedAt: now,
        status: su.status === "resolved" ? "resolved" : "active",
      });
    }
  }
  const savedStory = saveStoryMemory(sessionId, storyEvents);

  // 5. World Memory entities (upsert by id or name, capped at 20)
  const worldEntities = [...loadWorldMemory(sessionId)];
  for (const wu of patch.worldUpserts ?? []) {
    const name = typeof wu?.name === "string" ? wu.name.trim().slice(0, 60) : "";
    const details = typeof wu?.details === "string" ? wu.details.trim().slice(0, 200) : "";
    if (!name || !details) continue;
    const validCat: WorldEntityCategory =
      wu.category === "place" ||
      wu.category === "job_school" ||
      wu.category === "family" ||
      wu.category === "npc" ||
      wu.category === "rule"
        ? wu.category
        : "place";
    const kw = Array.isArray(wu.keywords) && wu.keywords.length > 0
      ? wu.keywords.map((k) => String(k).toLowerCase().trim()).filter(Boolean).slice(0, 8)
      : extractKeywords(`${name} ${details}`, 8);
    const existingIdx = worldEntities.findIndex(
      (e) => (wu.id && e.id === wu.id) || e.name.toLowerCase() === name.toLowerCase()
    );
    if (existingIdx !== -1) {
      worldEntities[existingIdx] = {
        ...worldEntities[existingIdx],
        category: validCat,
        name,
        details,
        keywords: [...new Set([...worldEntities[existingIdx].keywords, ...kw])].slice(0, 10),
        updatedAt: now,
      };
    } else {
      worldEntities.push({
        id: wu.id || uid("wld"),
        category: validCat,
        name,
        details,
        keywords: kw,
        updatedAt: now,
      });
    }
  }
  const savedWorld = saveWorldMemory(sessionId, worldEntities);

  return {
    userMemory: userMem,
    characterMemory: savedCharMem,
    relationshipMemory: relMem,
    storyEvents: savedStory,
    worldEntities: savedWorld,
  };
}

/* ---------------- Keyword + Recency Memory Retrieval ---------------- */

export function retrieveRelevantMemories(params: {
  userId: string;
  characterId: string;
  sessionId: string;
  recentMessages: Array<{ role: "user" | "assistant"; content: string }>;
  maxStory?: number;
  maxWorld?: number;
  maxRelationship?: number;
  nowMs?: number;
}): RetrievedMemoryBundle {
  const {
    userId,
    characterId,
    sessionId,
    recentMessages,
    maxStory = 5,
    maxWorld = 5,
    maxRelationship = 4,
    nowMs = Date.now(),
  } = params;

  const rel = loadRelationshipMemory(userId, characterId);
  const story = loadStoryMemory(sessionId);
  const world = loadWorldMemory(sessionId);

  // Tokenize last 3 user messages + last assistant message
  const lastUsers = recentMessages
    .filter((m) => m.role === "user")
    .slice(-3)
    .map((m) => m.content);
  const lastAssistant = [...recentMessages]
    .reverse()
    .find((m) => m.role === "assistant")?.content;
  const queryText = [...lastUsers, lastAssistant ?? ""].join(" ");
  const queryTokens = new Set(extractKeywords(queryText, 32));

  const recencyBonus = (iso: string): number => {
    const ts = Date.parse(iso);
    if (!Number.isFinite(ts)) return 0;
    const ageDays = Math.max(0, (nowMs - ts) / 86_400_000);
    return Math.max(0, 1.8 - ageDays * 0.12);
  };

  const keywordScore = (text: string, keywords: string[]): number => {
    if (queryTokens.size === 0) return 0;
    const allKw = new Set([...keywords.map((k) => k.toLowerCase()), ...extractKeywords(text, 16)]);
    let hits = 0;
    for (const q of queryTokens) {
      if (allKw.has(q)) {
        hits += 1;
        continue;
      }
      // Prefix partial match for Indonesian/English roots (e.g. "rumah" ~ "rumahnya")
      for (const k of allKw) {
        if (q.length >= 4 && k.length >= 4 && (q.startsWith(k) || k.startsWith(q))) {
          hits += 0.7;
          break;
        }
      }
    }
    return hits * 2.5;
  };

  const scoredRel: RetrievedMemoryItem[] = rel.notes
    .map((n) => ({
      id: n.id,
      layer: "relationship" as const,
      category: n.category,
      text: n.text,
      importance: n.importance,
      pinned: n.pinned,
      relativeAge: formatRelativeAge(n.updatedAt, nowMs),
      score:
        keywordScore(n.text, []) +
        n.importance * 0.9 +
        recencyBonus(n.updatedAt) +
        (n.status === "active" ? 1.0 : -0.8) +
        (n.pinned ? 5.0 : 0),
    }))
    .sort((a, b) => b.score - a.score)
    .slice(0, maxRelationship);

  const scoredStory: RetrievedMemoryItem[] = story
    .map((e) => ({
      id: e.id,
      layer: "story" as const,
      text: e.status === "resolved" ? `[resolved] ${e.summary}` : e.summary,
      importance: e.importance,
      pinned: e.pinned,
      relativeAge: formatRelativeAge(e.createdAt, nowMs),
      score:
        keywordScore(e.summary, e.keywords) +
        e.importance * 1.1 +
        recencyBonus(e.updatedAt) +
        (e.status === "active" ? 1.2 : -1.0) +
        (e.pinned ? 5.0 : 0),
    }))
    .sort((a, b) => b.score - a.score)
    .slice(0, maxStory);

  const scoredWorld: RetrievedMemoryItem[] = world
    .map((w) => ({
      id: w.id,
      layer: "world" as const,
      category: w.category,
      text: `${w.name}: ${w.details}`,
      pinned: w.pinned,
      relativeAge: formatRelativeAge(w.updatedAt, nowMs),
      score:
        keywordScore(`${w.name} ${w.details}`, w.keywords) +
        recencyBonus(w.updatedAt) * 0.6 +
        (w.pinned ? 5.0 : 0),
    }))
    .sort((a, b) => b.score - a.score)
    .slice(0, maxWorld);

  return {
    relationshipLabel: rel.label,
    trust: rel.trust,
    affection: rel.affection,
    tension: rel.tension,
    items: [...scoredRel, ...scoredStory, ...scoredWorld],
  };
}

export function seedCharacterMemoryFromCard(character: Character): CharacterMemoryRecord {
  const existing = loadCharacterMemory(character.id);
  if (existing.coreIdentity) return existing;
  return {
    ...existing,
    coreIdentity: [character.personality, character.title].filter(Boolean).join(" — "),
    speakingQuirks: character.speakingStyle
      ? [character.speakingStyle.slice(0, 120)]
      : existing.speakingQuirks,
  };
}
