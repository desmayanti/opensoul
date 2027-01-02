import type {
  ConversationSession,
  OpenSoulState,
  ScopedAccountData,
  StoredAccountRecord,
} from "@/types";
import { migrateLegacyGroqModel } from "@/data/seed";
import { uid } from "@/lib/utils";

const DB_NAME = "opensoul_db";
const DB_VERSION = 1;
const STORE_NAME = "kv";
const STATE_KEY = "app_state_v1";
const LS_FALLBACK_KEY = "opensoul_state_v1";
const LS_SETTINGS_BACKUP_KEY = "opensoul_settings_v1";

function isBrowser(): boolean {
  return typeof window !== "undefined";
}

function openDB(): Promise<IDBDatabase | null> {
  if (!isBrowser() || typeof indexedDB === "undefined") {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      const request = indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function idbGet<T>(key: string): Promise<T | null> {
  const db = await openDB();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, "readonly");
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(key);
      req.onsuccess = () => resolve((req.result as T) ?? null);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function idbSet<T>(key: string, value: T): Promise<boolean> {
  const db = await openDB();
  if (!db) return false;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, "readwrite");
      const store = tx.objectStore(STORE_NAME);
      store.put(value, key);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
    } catch {
      resolve(false);
    }
  });
}

function readLocalStorage<T>(key: string): T | null {
  if (!isBrowser()) return null;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

function writeLocalStorage<T>(key: string, value: T): void {
  if (!isBrowser()) return;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Quota exceeded (e.g., large uploaded avatars) — IndexedDB holds full state.
  }
}

function toIsoTimestamp(value: unknown, fallback: string): string {
  if (typeof value === "number" && Number.isFinite(value)) {
    return new Date(value).toISOString();
  }
  if (typeof value === "string" && value.trim()) {
    return value;
  }
  return fallback;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}

function sanitizeMessages(rawMessages: unknown, fallbackIso: string) {
  if (!Array.isArray(rawMessages)) return [];
  const valid: ConversationSession["messages"] = [];

  for (const item of rawMessages) {
    if (!isPlainObject(item)) continue;
    const role = item.role === "user" || item.role === "assistant" ? item.role : null;
    if (!role) continue;
    if (!Array.isArray(item.variants)) continue;
    const variants = item.variants.filter((v): v is string => typeof v === "string");
    if (variants.length === 0) continue;

    const rawIdx = typeof item.activeVariantIndex === "number" ? Math.floor(item.activeVariantIndex) : 0;
    const activeVariantIndex = Math.max(0, Math.min(rawIdx, variants.length - 1));
    const createdAt = toIsoTimestamp(item.createdAt, fallbackIso);
    const updatedAt = toIsoTimestamp(item.updatedAt, createdAt);
    const id = typeof item.id === "string" && item.id.trim() ? item.id.trim() : uid("msg");

    valid.push({
      id,
      role,
      variants,
      activeVariantIndex,
      createdAt,
      updatedAt,
      ...(typeof item.isDemo === "boolean" ? { isDemo: item.isDemo } : {}),
      ...(typeof item.dividerLabel === "string" && item.dividerLabel.trim()
        ? { dividerLabel: item.dividerLabel.trim().slice(0, 48) }
        : {}),
      ...(typeof item.isProactive === "boolean" ? { isProactive: item.isProactive } : {}),
    });
  }

  return valid;
}

/**
 * Auto-migrates legacy chats (including sessions keyed by characterId or stored
 * as a record map) into unique UUID-style ConversationSession entries so zero
 * history is lost.
 */
export function migrateConversationSessions(
  rawChats: unknown,
  options?: { upgradeLegacyImmersive?: boolean }
): ConversationSession[] {
  const upgradeLegacyImmersive = Boolean(options?.upgradeLegacyImmersive);
  const now = new Date().toISOString();
  let list: Array<Partial<ConversationSession> & { activePersonaId?: string | null }> = [];

  if (Array.isArray(rawChats)) {
    list = rawChats.filter(isPlainObject) as Array<
      Partial<ConversationSession> & { activePersonaId?: string | null }
    >;
  } else if (isPlainObject(rawChats)) {
    // Handle legacy Record<characterId, session> storage format
    list = Object.entries(rawChats)
      .filter(([, value]) => isPlainObject(value))
      .map(([key, value]) => {
        const obj = value as Partial<ConversationSession> & { activePersonaId?: string | null };
        return {
          ...obj,
          characterId: typeof obj.characterId === "string" && obj.characterId.trim() ? obj.characterId : key,
        };
      });
  } else {
    return [];
  }

  const seenIds = new Set<string>();
  const migrated: ConversationSession[] = [];

  for (const raw of list) {
    if (!isPlainObject(raw)) continue;
    if (typeof raw.characterId !== "string" || !raw.characterId.trim()) continue;
    const rawId = typeof raw.id === "string" ? raw.id.trim() : "";
    const isInvalidOrCharacterKey =
      !rawId || rawId === raw.characterId || rawId === "new" || seenIds.has(rawId);
    const id = isInvalidOrCharacterKey ? uid("session") : rawId;
    seenIds.add(id);

    const createdAt = toIsoTimestamp(raw.createdAt, now);
    const updatedAt = toIsoTimestamp(raw.updatedAt, createdAt);

    migrated.push({
      id,
      characterId: raw.characterId.trim(),
      ...(typeof raw.title === "string" && raw.title.trim() ? { title: raw.title.trim() } : {}),
      personaId:
        typeof raw.personaId === "string"
          ? raw.personaId
          : typeof raw.activePersonaId === "string"
            ? raw.activePersonaId
            : null,
      vibeMode:
        raw.vibeMode === "chai" ||
        raw.vibeMode === "short" ||
        raw.vibeMode === "immersive" ||
        raw.vibeMode === "detailed"
          ? upgradeLegacyImmersive && raw.vibeMode === "immersive"
            ? "chai"
            : raw.vibeMode
          : "chai",
      temperature:
        upgradeLegacyImmersive && raw.vibeMode === "immersive"
          ? 1.0
          : typeof raw.temperature === "number" && Number.isFinite(raw.temperature)
            ? raw.temperature
            : 1.0,
      modelOverride:
        typeof raw.modelOverride === "string" && raw.modelOverride.trim()
          ? migrateLegacyGroqModel(raw.modelOverride)
          : null,
      providerOverride:
        raw.providerOverride === "groq" || raw.providerOverride === "openrouter"
          ? raw.providerOverride
          : null,
      ...(typeof raw.pinnedMemory === "string" ? { pinnedMemory: raw.pinnedMemory } : {}),
      ...(typeof raw.autoSummary === "string" ? { autoSummary: raw.autoSummary } : {}),
      ...(typeof raw.memoryUpdatedAt === "string"
        ? { memoryUpdatedAt: raw.memoryUpdatedAt }
        : {}),
      ...(typeof raw.lastSummaryUserCount === "number" &&
      Number.isFinite(raw.lastSummaryUserCount)
        ? { lastSummaryUserCount: Math.max(0, Math.floor(raw.lastSummaryUserCount)) }
        : {}),
      ...(typeof raw.lastUserMessageAt === "string" && raw.lastUserMessageAt.trim()
        ? { lastUserMessageAt: raw.lastUserMessageAt }
        : {}),
      ...(typeof raw.lastProactivePingAt === "string" && raw.lastProactivePingAt.trim()
        ? { lastProactivePingAt: raw.lastProactivePingAt }
        : {}),
      ...(typeof raw.notificationsMuted === "boolean"
        ? { notificationsMuted: raw.notificationsMuted }
        : {}),
      ...(typeof raw.hasUnreadProactive === "boolean"
        ? { hasUnreadProactive: raw.hasUnreadProactive }
        : {}),
      messages: sanitizeMessages(raw.messages, createdAt),
      createdAt,
      updatedAt,
    });
  }

  return migrated;
}

function migratePersistedState(state: Partial<OpenSoulState>): Partial<OpenSoulState> {
  const safeState = isPlainObject(state) ? state : {};
  const rawSettings = isPlainObject(safeState.settings)
    ? (safeState.settings as unknown as OpenSoulState["settings"])
    : undefined;
  const shouldUpgradeLegacyImmersive = Boolean(rawSettings && !rawSettings.chaiDefaultApplied);
  const nextSettings = rawSettings
    ? {
        ...rawSettings,
        model: migrateLegacyGroqModel(
          typeof rawSettings.model === "string" ? rawSettings.model : ""
        ),
        ...(shouldUpgradeLegacyImmersive
          ? {
              defaultVibeMode:
                rawSettings.defaultVibeMode === "immersive" || !rawSettings.defaultVibeMode
                  ? ("chai" as const)
                  : rawSettings.defaultVibeMode,
              defaultTemperature:
                rawSettings.defaultVibeMode === "immersive" || !rawSettings.defaultVibeMode
                  ? 1.0
                  : rawSettings.defaultTemperature,
              chaiDefaultApplied: true,
            }
          : { chaiDefaultApplied: true }),
      }
    : undefined;

  const nextChats =
    safeState.chats !== undefined
      ? migrateConversationSessions(safeState.chats, {
          upgradeLegacyImmersive: shouldUpgradeLegacyImmersive,
        })
      : undefined;

  // Migrate persisted multi-account registry safely if present
  let nextAccounts: Record<string, StoredAccountRecord> | undefined;
  if (isPlainObject(safeState.accounts)) {
    nextAccounts = {};
    for (const [key, val] of Object.entries(safeState.accounts)) {
      if (!isPlainObject(val)) continue;
      const email =
        typeof val.email === "string" && val.email.trim()
          ? val.email.trim().toLowerCase()
          : key.trim().toLowerCase();
      const id = typeof val.id === "string" && val.id.trim() ? val.id.trim() : "";
      if (!email || !id) continue;
      const authProvider = val.authProvider === "google" ? "google" : "email";
      const profile = isPlainObject(val.profile)
        ? (val.profile as unknown as StoredAccountRecord["profile"])
        : undefined;
      if (!profile) continue;
      nextAccounts[email] = {
        id,
        email,
        passwordHash: typeof val.passwordHash === "string" ? val.passwordHash : "",
        salt: typeof val.salt === "string" ? val.salt : "",
        authProvider,
        profile,
        onboardingCompleted: Boolean(val.onboardingCompleted),
        createdAt: toIsoTimestamp(val.createdAt, new Date().toISOString()),
      };
    }
  }

  let nextAccountData: Record<string, ScopedAccountData> | undefined;
  if (isPlainObject(safeState.accountData)) {
    nextAccountData = {};
    for (const [accountId, raw] of Object.entries(safeState.accountData)) {
      if (!accountId || !isPlainObject(raw)) continue;
      nextAccountData[accountId] = {
        profile: (isPlainObject(raw.profile)
          ? raw.profile
          : {}) as unknown as ScopedAccountData["profile"],
        personas: Array.isArray(raw.personas)
          ? (raw.personas as ScopedAccountData["personas"])
          : [],
        customCharacters: Array.isArray(raw.customCharacters)
          ? (raw.customCharacters as ScopedAccountData["customCharacters"])
          : [],
        chats: migrateConversationSessions(raw.chats, {
          upgradeLegacyImmersive: shouldUpgradeLegacyImmersive,
        }),
        searchHistory: Array.isArray(raw.searchHistory)
          ? raw.searchHistory.filter((s): s is string => typeof s === "string")
          : [],
        seededChatCounts: isPlainObject(raw.seededChatCounts)
          ? (raw.seededChatCounts as Record<string, number>)
          : undefined,
      };
    }
  }

  return {
    ...(safeState as Partial<OpenSoulState>),
    ...(nextSettings ? { settings: nextSettings } : {}),
    ...(nextChats !== undefined ? { chats: nextChats } : {}),
    ...(nextAccounts !== undefined ? { accounts: nextAccounts } : {}),
    ...(nextAccountData !== undefined ? { accountData: nextAccountData } : {}),
  };
}

/**
 * Loads the persisted OpenSoul state from IndexedDB first, falling back to localStorage.
 */
export async function loadPersistedState(): Promise<Partial<OpenSoulState> | null> {
  if (!isBrowser()) return null;
  const rawIdb = await idbGet<unknown>(STATE_KEY);
  const rawLs = readLocalStorage<unknown>(LS_FALLBACK_KEY);
  const rawLsSettings = readLocalStorage<unknown>(LS_SETTINGS_BACKUP_KEY);

  const fromIdb = isPlainObject(rawIdb) ? (rawIdb as Partial<OpenSoulState>) : null;
  const fromLs = isPlainObject(rawLs) ? (rawLs as Partial<OpenSoulState>) : null;
  const lsSettings = isPlainObject(rawLsSettings)
    ? (rawLsSettings as unknown as OpenSoulState["settings"])
    : null;

  const base = fromIdb ?? fromLs;
  if (!base && !lsSettings) return null;
  if (!base && lsSettings) return migratePersistedState({ settings: lsSettings });

  if (base && lsSettings && !isPlainObject(base.settings)) {
    return migratePersistedState({ ...base, settings: lsSettings });
  }
  return base ? migratePersistedState(base) : null;
}

/**
 * Saves state into IndexedDB (large capacity for compressed avatars & chat logs)
 * and mirrors settings + lightweight fallback into localStorage.
 */
export async function savePersistedState(state: OpenSoulState): Promise<void> {
  if (!isBrowser()) return;
  // Always persist settings (including browser-only BYOK keys) separately as well
  writeLocalStorage(LS_SETTINGS_BACKUP_KEY, state.settings);

  const ok = await idbSet(STATE_KEY, state);
  if (!ok) {
    writeLocalStorage(LS_FALLBACK_KEY, state);
    return;
  }
  // Best-effort lightweight mirror for quick inspection/fallback
  writeLocalStorage(LS_FALLBACK_KEY, state);
}

export async function clearPersistedState(): Promise<void> {
  if (!isBrowser()) return;
  const db = await openDB();
  if (db) {
    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, "readwrite");
        tx.objectStore(STORE_NAME).delete(STATE_KEY);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
  }
  try {
    window.localStorage.removeItem(LS_FALLBACK_KEY);
    window.localStorage.removeItem(LS_SETTINGS_BACKUP_KEY);
  } catch {
    // Ignore storage removal errors
  }
}
