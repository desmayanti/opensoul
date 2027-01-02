"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type {
  AISettings,
  AuthAccount,
  AuthProviderMode,
  BackupPayload,
  Character,
  ChatMessage,
  ChatThread,
  OpenSoulState,
  ScopedAccountData,
  StoredAccountRecord,
  UserPersona,
  UserProfile,
} from "@/types";
import {
  DEFAULT_PROFILE,
  DEFAULT_SETTINGS,
  SEED_CHARACTERS,
  SEED_PERSONAS,
  migrateLegacyGroqModel,
} from "@/data/seed";
import {
  loadPersistedState,
  migrateConversationSessions,
  savePersistedState,
} from "@/lib/storage";
import { replaceTemplateTokens } from "@/lib/promptBuilder";
import { uid } from "@/lib/utils";
import {
  buildHandleFromName,
  buildPersonaDescriptionFromProfile,
  generatePasswordSalt,
  hashPasswordLocal,
  isValidEmail,
  verifyPasswordLocal,
} from "@/lib/authUtils";
import {
  fetchProfileFromCloud,
  getSupabaseClient,
  isSupabaseConfigured,
  syncCharacterToCloud,
  syncChatToCloud,
  syncPersonaToCloud,
  syncProfileToCloud,
} from "@/lib/supabase";

const DEFAULT_SEARCH_HISTORY = ["wlw", "anya", "mafia", "slow-burn"];

const INITIAL_STATE: OpenSoulState = {
  authUser: null,
  activeAccountId: null,
  accounts: {},
  accountData: {},
  legacyPendingData: null,
  localAccounts: [],
  profile: DEFAULT_PROFILE,
  personas: SEED_PERSONAS,
  characters: SEED_CHARACTERS,
  chats: [],
  searchHistory: DEFAULT_SEARCH_HISTORY,
  settings: DEFAULT_SETTINGS,
};

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}

function buildFreshProfile(
  email: string,
  displayName?: string,
  avatarUrl?: string
): UserProfile {
  const cleanEmail = email.trim().toLowerCase();
  const cleanName = (displayName ?? "").trim() || cleanEmail.split("@")[0] || "Wanderer";
  return {
    displayName: cleanName,
    handle: buildHandleFromName(cleanName, cleanEmail),
    email: cleanEmail,
    age: null,
    pronouns: "",
    personalityTraits: [],
    personalityCustom: "",
    bio: "",
    avatarUrl: avatarUrl ?? "",
    followersCount: 0,
    followingCount: 0,
    onboardingCompleted: false,
  };
}

function buildFreshAccountData(profile: UserProfile): ScopedAccountData {
  return {
    profile,
    personas: SEED_PERSONAS,
    customCharacters: [],
    chats: [],
    searchHistory: [...DEFAULT_SEARCH_HISTORY],
    seededChatCounts: {},
  };
}

function composeCharacters(
  customCharacters: Character[] | undefined,
  seededChatCounts?: Record<string, number>
): Character[] {
  const safeCustom = Array.isArray(customCharacters)
    ? customCharacters.filter((c) => c && typeof c === "object" && !c.isSeeded)
    : [];
  const mergedSeeded = SEED_CHARACTERS.map((seed) => {
    const bumped = Number(seededChatCounts?.[seed.id] ?? 0);
    return bumped > seed.chatCount ? { ...seed, chatCount: bumped } : seed;
  });
  return [...safeCustom, ...mergedSeeded];
}

function extractSeededChatCounts(characters: Character[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const seed of SEED_CHARACTERS) {
    const found = characters.find((c) => c && c.isSeeded && c.id === seed.id);
    if (found && Number(found.chatCount) > seed.chatCount) {
      counts[seed.id] = Number(found.chatCount);
    }
  }
  return counts;
}

function snapshotActiveAccountData(state: OpenSoulState): ScopedAccountData {
  return {
    profile: state.profile,
    personas: state.personas,
    customCharacters: state.characters.filter((c) => !c.isSeeded),
    chats: state.chats,
    searchHistory: state.searchHistory,
    seededChatCounts: extractSeededChatCounts(state.characters),
  };
}

function syncAccountSnapshot(state: OpenSoulState): OpenSoulState {
  const activeId = state.activeAccountId ?? state.authUser?.id ?? null;
  if (!activeId || !state.authUser) return state;

  const loginEmail = state.authUser.email.trim().toLowerCase();
  const currentAccounts = state.accounts ?? {};
  const existingRecord = currentAccounts[loginEmail];
  const snapshot = snapshotActiveAccountData(state);

  const nextAccountData: Record<string, ScopedAccountData> = {
    ...(state.accountData ?? {}),
    [activeId]: snapshot,
  };

  const nextAccounts: Record<string, StoredAccountRecord> = existingRecord
    ? {
        ...currentAccounts,
        [loginEmail]: {
          ...existingRecord,
          profile: state.profile,
          onboardingCompleted: Boolean(
            state.authUser.onboardingCompleted || state.profile.onboardingCompleted
          ),
        },
      }
    : currentAccounts;

  return {
    ...state,
    accounts: nextAccounts,
    accountData: nextAccountData,
  };
}

function mergeSeededCharacters(existing: Character[] | undefined): Character[] {
  if (!Array.isArray(existing) || existing.length === 0) return SEED_CHARACTERS;
  const userChars = existing.filter((c) => c && typeof c === "object" && !c.isSeeded);
  const seededMap = new Map(
    existing
      .filter((c) => c && typeof c === "object" && c.isSeeded)
      .map((c) => [c.id, c])
  );
  const mergedSeeded = SEED_CHARACTERS.map((seed) => {
    const saved = seededMap.get(seed.id);
    if (!saved) return seed;
    return {
      ...seed,
      chatCount: Math.max(seed.chatCount, Number(saved.chatCount) || 0),
    };
  });
  return [...userChars, ...mergedSeeded];
}

function upsertSyncedPersona(
  personas: UserPersona[],
  profile: UserProfile,
  makeDefault: boolean
): UserPersona[] {
  const now = new Date().toISOString();
  const syncedId = "persona-profile-self";
  const description = buildPersonaDescriptionFromProfile(profile);
  const existing = personas.find((p) => p.id === syncedId || p.isProfileSynced);

  const syncedPersona: UserPersona = {
    id: existing?.id ?? syncedId,
    name: profile.displayName.trim() || "Wanderer",
    pronouns: profile.pronouns.trim(),
    description:
      description || "Custom user profile persona synced automatically with OpenSoul.",
    avatarUrl: profile.avatarUrl,
    isDefault: makeDefault ? true : Boolean(existing?.isDefault),
    isProfileSynced: true,
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
  };

  void syncPersonaToCloud(syncedPersona);

  const withoutOld = personas.filter((p) => p.id !== syncedPersona.id);
  const adjustedRest = syncedPersona.isDefault
    ? withoutOld.map((p) => ({ ...p, isDefault: false }))
    : withoutOld;

  return [syncedPersona, ...adjustedRest];
}

function hasMeaningfulLegacyData(persisted: Partial<OpenSoulState>): boolean {
  const hasChats = Array.isArray(persisted.chats) && persisted.chats.length > 0;
  const hasCustomChars =
    Array.isArray(persisted.characters) &&
    persisted.characters.some((c) => c && typeof c === "object" && !c.isSeeded);
  const hasExtraPersona =
    Array.isArray(persisted.personas) &&
    persisted.personas.some(
      (p) => p && typeof p === "object" && p.id !== "persona-zoe-natio" && p.id !== "persona-night-wanderer"
    );
  const profileObj = isPlainObject(persisted.profile)
    ? (persisted.profile as Partial<UserProfile>)
    : null;
  const hasProfileProgress = Boolean(profileObj?.onboardingCompleted);
  return hasChats || hasCustomChars || hasExtraPersona || hasProfileProgress;
}

function normalizePersistedForApp(persisted: Partial<OpenSoulState>): OpenSoulState {
  const persistedSettings = isPlainObject(persisted.settings)
    ? (persisted.settings as Partial<AISettings>)
    : {};
  const settings: AISettings = {
    ...DEFAULT_SETTINGS,
    ...persistedSettings,
    model:
      migrateLegacyGroqModel(
        typeof persistedSettings.model === "string" ? persistedSettings.model : ""
      ) || DEFAULT_SETTINGS.model,
  };

  const hasMultiAccountSchema =
    isPlainObject(persisted.accounts) || isPlainObject(persisted.accountData);

  if (hasMultiAccountSchema) {
    const accounts: Record<string, StoredAccountRecord> = isPlainObject(persisted.accounts)
      ? { ...(persisted.accounts as Record<string, StoredAccountRecord>) }
      : {};
    const accountData: Record<string, ScopedAccountData> = isPlainObject(persisted.accountData)
      ? { ...(persisted.accountData as Record<string, ScopedAccountData>) }
      : {};

    const activeId =
      typeof persisted.activeAccountId === "string" && persisted.activeAccountId.trim()
        ? persisted.activeAccountId.trim()
        : persisted.authUser?.id ?? null;

    if (activeId && persisted.authUser) {
      const loginEmail = persisted.authUser.email.trim().toLowerCase();
      const accountRecord = accounts[loginEmail];
      const scoped = accountData[activeId];
      const mergedProfile: UserProfile = {
        ...buildFreshProfile(
          loginEmail,
          persisted.authUser.displayName,
          persisted.authUser.avatarUrl
        ),
        ...(accountRecord?.profile ?? {}),
        ...(scoped?.profile ?? {}),
        onboardingCompleted: Boolean(
          accountRecord?.onboardingCompleted ||
            scoped?.profile?.onboardingCompleted ||
            persisted.authUser.onboardingCompleted
        ),
      };

      const personas =
        scoped && Array.isArray(scoped.personas) && scoped.personas.length > 0
          ? scoped.personas
          : SEED_PERSONAS;
      const characters = composeCharacters(
        scoped?.customCharacters,
        scoped?.seededChatCounts
      );
      const chats = scoped
        ? scoped.chats.map((chat) => ({
            ...chat,
            modelOverride: chat.modelOverride
              ? migrateLegacyGroqModel(chat.modelOverride)
              : chat.modelOverride,
          }))
        : [];
      const searchHistory =
        scoped && Array.isArray(scoped.searchHistory)
          ? scoped.searchHistory
          : [...DEFAULT_SEARCH_HISTORY];

      return {
        authUser: {
          ...persisted.authUser,
          email: loginEmail,
          displayName: mergedProfile.displayName || persisted.authUser.displayName,
          avatarUrl: mergedProfile.avatarUrl || persisted.authUser.avatarUrl,
          onboardingCompleted: mergedProfile.onboardingCompleted,
        },
        activeAccountId: activeId,
        accounts,
        accountData,
        legacyPendingData: persisted.legacyPendingData ?? null,
        localAccounts: Array.isArray(persisted.localAccounts)
          ? persisted.localAccounts
          : [],
        profile: mergedProfile,
        personas,
        characters,
        chats,
        searchHistory,
        settings,
      };
    }

    return {
      ...INITIAL_STATE,
      authUser: null,
      activeAccountId: null,
      accounts,
      accountData,
      legacyPendingData: persisted.legacyPendingData ?? null,
      localAccounts: Array.isArray(persisted.localAccounts)
        ? persisted.localAccounts
        : [],
      settings,
    };
  }

  // Legacy single-user state migration -> multi-account schema
  const legacyAccountsArr = Array.isArray(persisted.localAccounts)
    ? persisted.localAccounts
    : [];
  const accounts: Record<string, StoredAccountRecord> = {};
  for (const acc of legacyAccountsArr) {
    if (!acc || typeof acc !== "object" || typeof acc.email !== "string") continue;
    const email = acc.email.trim().toLowerCase();
    if (!email || !acc.id) continue;
    accounts[email] = {
      id: acc.id,
      email,
      passwordHash: typeof acc.passwordHash === "string" ? acc.passwordHash : "",
      salt: typeof acc.salt === "string" ? acc.salt : "",
      authProvider: acc.method === "google" ? "google" : "email",
      profile: {
        ...buildFreshProfile(email, acc.displayName, acc.avatarUrl),
        onboardingCompleted: Boolean(acc.onboardingCompleted),
      },
      onboardingCompleted: Boolean(acc.onboardingCompleted),
      createdAt: acc.createdAt ?? new Date().toISOString(),
    };
  }

  const persistedProfile = isPlainObject(persisted.profile)
    ? (persisted.profile as Partial<UserProfile>)
    : {};
  const legacyChars = mergeSeededCharacters(persisted.characters);
  const legacySnapshot: ScopedAccountData = {
    profile: { ...DEFAULT_PROFILE, ...persistedProfile },
    personas:
      Array.isArray(persisted.personas) && persisted.personas.length > 0
        ? persisted.personas
        : SEED_PERSONAS,
    customCharacters: legacyChars.filter((c) => !c.isSeeded),
    chats: Array.isArray(persisted.chats)
      ? persisted.chats.map((chat) => ({
          ...chat,
          modelOverride: chat.modelOverride
            ? migrateLegacyGroqModel(chat.modelOverride)
            : chat.modelOverride,
        }))
      : [],
    searchHistory: Array.isArray(persisted.searchHistory)
      ? persisted.searchHistory
      : [...DEFAULT_SEARCH_HISTORY],
    seededChatCounts: extractSeededChatCounts(legacyChars),
  };

  const accountData: Record<string, ScopedAccountData> = {};
  let legacyPendingData: ScopedAccountData | null = null;
  const meaningful = hasMeaningfulLegacyData(persisted);

  const accountList = Object.values(accounts);
  if (persisted.authUser) {
    const activeEmail = persisted.authUser.email.trim().toLowerCase();
    const activeId = persisted.authUser.id;
    const mergedProfile: UserProfile = {
      ...legacySnapshot.profile,
      email: activeEmail || legacySnapshot.profile.email,
      onboardingCompleted: Boolean(
        persisted.authUser.onboardingCompleted || legacySnapshot.profile.onboardingCompleted
      ),
    };
    accountData[activeId] = { ...legacySnapshot, profile: mergedProfile };
    if (accounts[activeEmail]) {
      accounts[activeEmail] = {
        ...accounts[activeEmail],
        profile: mergedProfile,
        onboardingCompleted: mergedProfile.onboardingCompleted,
      };
    }
    return {
      authUser: {
        ...persisted.authUser,
        email: activeEmail,
        onboardingCompleted: mergedProfile.onboardingCompleted,
      },
      activeAccountId: activeId,
      accounts,
      accountData,
      legacyPendingData: null,
      localAccounts: legacyAccountsArr,
      profile: mergedProfile,
      personas: legacySnapshot.personas,
      characters: legacyChars,
      chats: legacySnapshot.chats,
      searchHistory: legacySnapshot.searchHistory,
      settings,
    };
  }

  if (meaningful) {
    if (accountList.length === 1) {
      const sole = accountList[0];
      const mergedProfile: UserProfile = {
        ...legacySnapshot.profile,
        email: sole.email,
        displayName: legacySnapshot.profile.displayName || sole.profile.displayName,
        onboardingCompleted: Boolean(
          sole.onboardingCompleted || legacySnapshot.profile.onboardingCompleted
        ),
      };
      accountData[sole.id] = { ...legacySnapshot, profile: mergedProfile };
      accounts[sole.email] = {
        ...sole,
        profile: mergedProfile,
        onboardingCompleted: mergedProfile.onboardingCompleted,
      };
    } else {
      legacyPendingData = legacySnapshot;
    }
  }

  return {
    ...INITIAL_STATE,
    authUser: null,
    activeAccountId: null,
    accounts,
    accountData,
    legacyPendingData,
    localAccounts: legacyAccountsArr,
    settings,
  };
}

export interface AuthActionResult {
  ok: boolean;
  error?: string;
  needsOnboarding?: boolean;
  pendingEmailConfirm?: boolean;
}

export interface OnboardingPayload {
  displayName: string;
  email: string;
  age: number;
  pronouns: string;
  personalityTraits: string[];
  personalityCustom: string;
  bio: string;
  avatarUrl: string;
}

export interface ServerKeyStatus {
  hasServerGroqKey: boolean;
  hasServerOpenRouterKey: boolean;
  hasVapidKeys?: boolean;
  hasCloudPush?: boolean;
  loaded: boolean;
}

interface AppContextValue {
  isHydrated: boolean;
  serverStatus: ServerKeyStatus;
  authMode: AuthProviderMode;
  authUser: AuthAccount | null;
  isAuthenticated: boolean;
  needsOnboarding: boolean;
  profile: UserProfile;
  personas: UserPersona[];
  characters: Character[];
  chats: ChatThread[];
  searchHistory: string[];
  settings: AISettings;
  defaultPersona: UserPersona | null;
  // Auth
  signUpWithEmail: (input: {
    displayName?: string;
    email: string;
    password: string;
  }) => Promise<AuthActionResult>;
  signInWithEmail: (input: {
    email: string;
    password: string;
  }) => Promise<AuthActionResult>;
  signInWithGoogle: (input?: {
    email?: string;
    displayName?: string;
    nextPath?: string;
  }) => Promise<AuthActionResult>;
  changePassword: (input: {
    currentPassword: string;
    newPassword: string;
  }) => Promise<AuthActionResult>;
  completeOnboarding: (payload: OnboardingPayload) => Promise<void>;
  signOut: () => Promise<void>;
  // Profile
  updateProfile: (patch: Partial<UserProfile>) => void;
  // Personas
  savePersona: (
    persona: Omit<UserPersona, "id" | "createdAt" | "updatedAt"> & { id?: string }
  ) => UserPersona;
  deletePersona: (personaId: string) => void;
  setDefaultPersona: (personaId: string) => void;
  // Characters
  saveCharacter: (
    data: Omit<Character, "id" | "chatCount" | "createdAt" | "updatedAt" | "creatorName"> & {
      id?: string;
      creatorName?: string;
    }
  ) => Character;
  deleteCharacter: (characterId: string) => void;
  getCharacterById: (characterId: string) => Character | undefined;
  // Chats (Multi-Session / Parallel Storylines)
  createDraftSession: (
    characterId: string,
    options?: { personaId?: string | null }
  ) => ChatThread | null;
  commitSession: (session: ChatThread) => void;
  startOrResumeChat: (
    characterId: string,
    options?: { forceNew?: boolean; personaId?: string | null }
  ) => ChatThread | null;
  getChatById: (chatId: string) => ChatThread | undefined;
  renameChat: (chatId: string, title: string) => void;
  updateChatSettings: (
    chatId: string,
    patch: Partial<
      Pick<
        ChatThread,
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
  ) => void;
  setChatMessages: (chatId: string, updater: (prev: ChatMessage[]) => ChatMessage[]) => void;
  resetChat: (chatId: string) => void;
  deleteChat: (chatId: string) => void;
  clearAllChats: () => void;
  // Search history
  addSearchHistory: (query: string) => void;
  removeSearchHistory: (query: string) => void;
  clearSearchHistory: () => void;
  // Settings
  updateSettings: (patch: Partial<AISettings>) => void;
  // Backup
  exportBackup: () => BackupPayload;
  importBackup: (payload: BackupPayload) => void;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<OpenSoulState>(INITIAL_STATE);
  const [isHydrated, setIsHydrated] = useState(false);
  const [serverStatus, setServerStatus] = useState<ServerKeyStatus>({
    hasServerGroqKey: false,
    hasServerOpenRouterKey: false,
    hasVapidKeys: false,
    hasCloudPush: false,
    loaded: false,
  });
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const flushSaveRef = useRef(false);

  // Check read-only server key capability flags once (never exposes secrets)
  useEffect(() => {
    let active = true;
    fetch("/api/status", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!active || !data) return;
        setServerStatus({
          hasServerGroqKey: Boolean(data.hasServerGroqKey),
          hasServerOpenRouterKey: Boolean(data.hasServerOpenRouterKey),
          hasVapidKeys: Boolean(data.hasVapidKeys),
          hasCloudPush: Boolean(data.hasCloudPush),
          loaded: true,
        });
      })
      .catch(() => {
        if (!active) return;
        setServerStatus((prev) => ({ ...prev, loaded: true }));
      });
    return () => {
      active = false;
    };
  }, []);

  const authMode: AuthProviderMode = isSupabaseConfigured ? "supabase" : "local";

  // Hydrate persisted IndexedDB / localStorage state
  useEffect(() => {
    let active = true;
    (async () => {
      const persisted = await loadPersistedState();
      if (!active) return;

      let nextState: OpenSoulState = persisted
        ? normalizePersistedForApp(persisted)
        : INITIAL_STATE;

      // Sync active Supabase session if configured
      const supabase = getSupabaseClient();
      if (supabase) {
        try {
          const { data } = await supabase.auth.getSession();
          const sbUser = data.session?.user;
          if (sbUser) {
            const cloudProfile = await fetchProfileFromCloud(sbUser.id);
            const email = (sbUser.email ?? cloudProfile?.email ?? "").trim().toLowerCase();
            const existingScoped = (nextState.accountData ?? {})[sbUser.id];
            const baseProfile = existingScoped?.profile ?? buildFreshProfile(email);
            const displayName =
              cloudProfile?.displayName ||
              existingScoped?.profile?.displayName ||
              String(sbUser.user_metadata?.full_name ?? sbUser.user_metadata?.name ?? "") ||
              email.split("@")[0] ||
              "Wanderer";
            const avatarUrl =
              cloudProfile?.avatarUrl ||
              existingScoped?.profile?.avatarUrl ||
              String(sbUser.user_metadata?.avatar_url ?? "");
            const onboardingCompleted = Boolean(
              cloudProfile?.onboardingCompleted || existingScoped?.profile?.onboardingCompleted
            );

            const mergedProfile: UserProfile = {
              ...baseProfile,
              ...(cloudProfile ?? {}),
              displayName,
              email,
              avatarUrl,
              handle: buildHandleFromName(displayName, email),
              onboardingCompleted,
            };
            const basePersonas =
              existingScoped && existingScoped.personas.length > 0
                ? existingScoped.personas
                : SEED_PERSONAS;
            const nextPersonas = onboardingCompleted
              ? upsertSyncedPersona(basePersonas, mergedProfile, true)
              : basePersonas;

            nextState = syncAccountSnapshot({
              ...nextState,
              authUser: {
                id: sbUser.id,
                email,
                displayName,
                avatarUrl,
                method:
                  sbUser.app_metadata?.provider === "google" ? "google" : "email",
                mode: "supabase",
                onboardingCompleted,
                createdAt: sbUser.created_at ?? new Date().toISOString(),
              },
              activeAccountId: sbUser.id,
              profile: mergedProfile,
              personas: nextPersonas,
              characters: composeCharacters(
                existingScoped?.customCharacters,
                existingScoped?.seededChatCounts
              ),
              chats: existingScoped?.chats ?? [],
              searchHistory: existingScoped?.searchHistory ?? [...DEFAULT_SEARCH_HISTORY],
            });
          } else if (nextState.authUser?.mode === "supabase") {
            const snapshotted = syncAccountSnapshot(nextState);
            nextState = {
              ...snapshotted,
              authUser: null,
              activeAccountId: null,
              profile: DEFAULT_PROFILE,
              personas: SEED_PERSONAS,
              characters: SEED_CHARACTERS,
              chats: [],
              searchHistory: [...DEFAULT_SEARCH_HISTORY],
            };
          }
        } catch {
          // Graceful fallback if network unavailable
        }
      }

      if (!active) return;
      setState(nextState);
      setIsHydrated(true);
    })();
    return () => {
      active = false;
    };
  }, []);

  // Listen for live Supabase OAuth / session transitions
  useEffect(() => {
    const supabase = getSupabaseClient();
    if (!supabase) return;

    const { data: listener } = supabase.auth.onAuthStateChange(
      async (event, session) => {
        if (event === "SIGNED_OUT" || !session?.user) {
          setState((prev) => {
            if (prev.authUser?.mode !== "supabase") return prev;
            const snapshotted = syncAccountSnapshot(prev);
            return {
              ...snapshotted,
              authUser: null,
              activeAccountId: null,
              profile: DEFAULT_PROFILE,
              personas: SEED_PERSONAS,
              characters: SEED_CHARACTERS,
              chats: [],
              searchHistory: [...DEFAULT_SEARCH_HISTORY],
            };
          });
          return;
        }
        const sbUser = session.user;
        const cloudProfile = await fetchProfileFromCloud(sbUser.id);
        const email = (sbUser.email ?? cloudProfile?.email ?? "").trim().toLowerCase();

        setState((prev) => {
          const baseState = prev.activeAccountId ? syncAccountSnapshot(prev) : prev;
          const existingScoped = (baseState.accountData ?? {})[sbUser.id];
          const isSameActive = baseState.activeAccountId === sbUser.id;
          const activeProfile = isSameActive
            ? baseState.profile
            : existingScoped?.profile ?? buildFreshProfile(email);
          const displayName =
            cloudProfile?.displayName ||
            activeProfile.displayName ||
            String(sbUser.user_metadata?.full_name ?? sbUser.user_metadata?.name ?? "") ||
            email.split("@")[0] ||
            "Wanderer";
          const avatarUrl =
            cloudProfile?.avatarUrl ||
            activeProfile.avatarUrl ||
            String(sbUser.user_metadata?.avatar_url ?? "");
          const onboardingCompleted = Boolean(
            cloudProfile?.onboardingCompleted || activeProfile.onboardingCompleted
          );

          const mergedProfile: UserProfile = {
            ...activeProfile,
            ...(cloudProfile ?? {}),
            displayName,
            email,
            avatarUrl,
            handle: buildHandleFromName(displayName, email),
            onboardingCompleted,
          };

          const basePersonas = isSameActive
            ? baseState.personas
            : existingScoped && existingScoped.personas.length > 0
              ? existingScoped.personas
              : SEED_PERSONAS;

          return syncAccountSnapshot({
            ...baseState,
            authUser: {
              id: sbUser.id,
              email,
              displayName,
              avatarUrl,
              method:
                sbUser.app_metadata?.provider === "google" ? "google" : "email",
              mode: "supabase",
              onboardingCompleted,
              createdAt: sbUser.created_at ?? new Date().toISOString(),
            },
            activeAccountId: sbUser.id,
            profile: mergedProfile,
            personas: onboardingCompleted
              ? upsertSyncedPersona(basePersonas, mergedProfile, true)
              : basePersonas,
            characters: isSameActive
              ? baseState.characters
              : composeCharacters(
                  existingScoped?.customCharacters,
                  existingScoped?.seededChatCounts
                ),
            chats: isSameActive ? baseState.chats : existingScoped?.chats ?? [],
            searchHistory: isSameActive
              ? baseState.searchHistory
              : existingScoped?.searchHistory ?? [...DEFAULT_SEARCH_HISTORY],
          });
        });
      }
    );

    return () => {
      listener.subscription.unsubscribe();
    };
  }, []);

  // Persist to IndexedDB / localStorage (always keeping active account snapshot in sync)
  useEffect(() => {
    if (!isHydrated) return;
    const toSave = syncAccountSnapshot(state);
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    if (flushSaveRef.current) {
      flushSaveRef.current = false;
      void savePersistedState(toSave);
      return;
    }
    saveTimerRef.current = setTimeout(() => {
      void savePersistedState(toSave);
    }, 120);
    return () => {
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    };
  }, [state, isHydrated]);

  const signUpWithEmail = useCallback(
    async ({
      displayName,
      email,
      password,
    }: {
      displayName?: string;
      email: string;
      password: string;
    }): Promise<AuthActionResult> => {
      const cleanEmail = email.trim().toLowerCase();
      const fallbackName =
        (displayName ?? "").trim() || cleanEmail.split("@")[0] || "Wanderer";

      if (!isValidEmail(cleanEmail)) {
        return { ok: false, error: "Please enter a valid email address." };
      }
      if (password.length < 6) {
        return { ok: false, error: "Password must be at least 6 characters." };
      }

      const supabase = getSupabaseClient();
      if (supabase) {
        const { data, error } = await supabase.auth.signUp({
          email: cleanEmail,
          password,
          options: { data: { full_name: fallbackName } },
        });
        if (error) {
          return { ok: false, error: error.message };
        }
        if (!data.session || !data.user) {
          return {
            ok: true,
            pendingEmailConfirm: true,
            needsOnboarding: true,
          };
        }
        const now = new Date().toISOString();
        const freshProfile = buildFreshProfile(cleanEmail, fallbackName);
        const account: AuthAccount = {
          id: data.user.id,
          email: cleanEmail,
          displayName: fallbackName,
          avatarUrl: "",
          method: "email",
          mode: "supabase",
          onboardingCompleted: false,
          createdAt: now,
        };
        flushSaveRef.current = true;
        setState((prev) => {
          const base = prev.activeAccountId ? syncAccountSnapshot(prev) : prev;
          const scoped = buildFreshAccountData(freshProfile);
          return {
            ...base,
            authUser: account,
            activeAccountId: account.id,
            accountData: { ...(base.accountData ?? {}), [account.id]: scoped },
            profile: scoped.profile,
            personas: scoped.personas,
            characters: composeCharacters(scoped.customCharacters, scoped.seededChatCounts),
            chats: scoped.chats,
            searchHistory: scoped.searchHistory,
          };
        });
        return { ok: true, needsOnboarding: true };
      }

      // Local Multi-Account Mode (salted Web Crypto SHA-256)
      const accounts = state.accounts ?? {};
      if (accounts[cleanEmail]) {
        return {
          ok: false,
          error: "This email is already registered. Switch to Sign In to log back in.",
        };
      }

      const now = new Date().toISOString();
      const id = uid("user");
      const salt = generatePasswordSalt(16);
      const passwordHash = await hashPasswordLocal(password, salt);
      const freshProfile = buildFreshProfile(cleanEmail, fallbackName);

      const storedRecord: StoredAccountRecord = {
        id,
        email: cleanEmail,
        passwordHash,
        salt,
        authProvider: "email",
        profile: freshProfile,
        onboardingCompleted: false,
        createdAt: now,
      };

      const account: AuthAccount = {
        id,
        email: cleanEmail,
        displayName: freshProfile.displayName,
        avatarUrl: "",
        method: "email",
        mode: "local",
        onboardingCompleted: false,
        createdAt: now,
      };

      flushSaveRef.current = true;
      setState((prev) => {
        const base = prev.activeAccountId ? syncAccountSnapshot(prev) : prev;
        const claimed = base.legacyPendingData;
        const scoped: ScopedAccountData = claimed
          ? {
              ...claimed,
              profile: {
                ...claimed.profile,
                email: cleanEmail,
                displayName: claimed.profile.displayName || freshProfile.displayName,
                onboardingCompleted: false,
              },
            }
          : buildFreshAccountData(freshProfile);

        const nextRecord: StoredAccountRecord = {
          ...storedRecord,
          profile: scoped.profile,
        };

        return {
          ...base,
          accounts: { ...(base.accounts ?? {}), [cleanEmail]: nextRecord },
          accountData: { ...(base.accountData ?? {}), [id]: scoped },
          legacyPendingData: null,
          authUser: { ...account, displayName: scoped.profile.displayName },
          activeAccountId: id,
          profile: scoped.profile,
          personas: scoped.personas.length > 0 ? scoped.personas : SEED_PERSONAS,
          characters: composeCharacters(scoped.customCharacters, scoped.seededChatCounts),
          chats: scoped.chats,
          searchHistory: scoped.searchHistory,
        };
      });

      return { ok: true, needsOnboarding: true };
    },
    [state.accounts]
  );

  const signInWithEmail = useCallback(
    async ({
      email,
      password,
    }: {
      email: string;
      password: string;
    }): Promise<AuthActionResult> => {
      const cleanEmail = email.trim().toLowerCase();
      if (!isValidEmail(cleanEmail)) {
        return { ok: false, error: "Please enter a valid email address." };
      }
      if (!password) {
        return { ok: false, error: "Please enter your password." };
      }

      const supabase = getSupabaseClient();
      if (supabase) {
        const { data, error } = await supabase.auth.signInWithPassword({
          email: cleanEmail,
          password,
        });
        if (error || !data.user) {
          const msg = error?.message || "";
          if (/invalid login credentials/i.test(msg)) {
            return { ok: false, error: "Incorrect email or password." };
          }
          return { ok: false, error: msg || "Incorrect email or password." };
        }
        const cloudProfile = await fetchProfileFromCloud(data.user.id);
        const onboardingCompleted = Boolean(cloudProfile?.onboardingCompleted);
        const displayName =
          cloudProfile?.displayName ||
          String(data.user.user_metadata?.full_name ?? "") ||
          cleanEmail.split("@")[0];
        flushSaveRef.current = true;
        setState((prev) => {
          const base = prev.activeAccountId ? syncAccountSnapshot(prev) : prev;
          const existingScoped = (base.accountData ?? {})[data.user.id];
          const baseProfile = existingScoped?.profile ?? buildFreshProfile(cleanEmail, displayName);
          const mergedProfile: UserProfile = {
            ...baseProfile,
            ...(cloudProfile ?? {}),
            displayName,
            email: cleanEmail,
            handle: buildHandleFromName(displayName, cleanEmail),
            onboardingCompleted,
          };
          const basePersonas =
            existingScoped && existingScoped.personas.length > 0
              ? existingScoped.personas
              : SEED_PERSONAS;
          const nextPersonas = onboardingCompleted
            ? upsertSyncedPersona(basePersonas, mergedProfile, true)
            : basePersonas;

          return syncAccountSnapshot({
            ...base,
            authUser: {
              id: data.user.id,
              email: cleanEmail,
              displayName,
              avatarUrl: mergedProfile.avatarUrl,
              method: "email",
              mode: "supabase",
              onboardingCompleted,
              createdAt: data.user.created_at ?? new Date().toISOString(),
            },
            activeAccountId: data.user.id,
            profile: mergedProfile,
            personas: nextPersonas,
            characters: composeCharacters(
              existingScoped?.customCharacters,
              existingScoped?.seededChatCounts
            ),
            chats: existingScoped?.chats ?? [],
            searchHistory: existingScoped?.searchHistory ?? [...DEFAULT_SEARCH_HISTORY],
          });
        });
        return { ok: true, needsOnboarding: !onboardingCompleted };
      }

      // Local Multi-Account Mode
      const record = (state.accounts ?? {})[cleanEmail];
      if (!record) {
        return {
          ok: false,
          error: "Account not found. Please check your email or switch to Sign Up.",
        };
      }
      if (record.authProvider === "google") {
        return {
          ok: false,
          error: "This account uses Google sign-in. Click Continue with Google above.",
        };
      }

      const verified = await verifyPasswordLocal(
        password,
        record.passwordHash,
        record.salt,
        cleanEmail
      );
      if (!verified.ok) {
        return { ok: false, error: "Incorrect password. Please try again." };
      }

      // Transparently upgrade legacy email-salted hashes to random Web Crypto salt
      let nextSalt = record.salt;
      let nextHash = record.passwordHash;
      if (verified.needsRehash) {
        nextSalt = generatePasswordSalt(16);
        nextHash = await hashPasswordLocal(password, nextSalt);
      }

      flushSaveRef.current = true;
      setState((prev) => {
        const base = prev.activeAccountId ? syncAccountSnapshot(prev) : prev;
        const currentAccounts = base.accounts ?? {};
        const currentRecord = currentAccounts[cleanEmail] ?? record;
        const existingScoped = (base.accountData ?? {})[currentRecord.id];
        const claimed = !existingScoped ? base.legacyPendingData : null;
        const scoped: ScopedAccountData =
          existingScoped ?? claimed ?? buildFreshAccountData(currentRecord.profile);

        const onboardingCompleted = Boolean(
          currentRecord.onboardingCompleted || scoped.profile?.onboardingCompleted
        );
        const restoredProfile: UserProfile = {
          ...buildFreshProfile(
            cleanEmail,
            currentRecord.profile?.displayName,
            currentRecord.profile?.avatarUrl
          ),
          ...currentRecord.profile,
          ...scoped.profile,
          onboardingCompleted,
        };

        const personas =
          Array.isArray(scoped.personas) && scoped.personas.length > 0
            ? scoped.personas
            : SEED_PERSONAS;
        const characters = composeCharacters(
          scoped.customCharacters,
          scoped.seededChatCounts
        );

        const updatedRecord: StoredAccountRecord = {
          ...currentRecord,
          passwordHash: nextHash,
          salt: nextSalt,
          profile: restoredProfile,
          onboardingCompleted,
        };

        return {
          ...base,
          accounts: { ...currentAccounts, [cleanEmail]: updatedRecord },
          accountData: {
            ...(base.accountData ?? {}),
            [currentRecord.id]: { ...scoped, profile: restoredProfile },
          },
          legacyPendingData: claimed ? null : base.legacyPendingData ?? null,
          authUser: {
            id: currentRecord.id,
            email: currentRecord.email,
            displayName: restoredProfile.displayName,
            avatarUrl: restoredProfile.avatarUrl,
            method: currentRecord.authProvider,
            mode: "local",
            onboardingCompleted,
            createdAt: currentRecord.createdAt,
          },
          activeAccountId: currentRecord.id,
          profile: restoredProfile,
          personas,
          characters,
          chats: scoped.chats ?? [],
          searchHistory:
            Array.isArray(scoped.searchHistory)
              ? scoped.searchHistory
              : [...DEFAULT_SEARCH_HISTORY],
        };
      });

      const willNeedOnboarding = !record.onboardingCompleted;
      return { ok: true, needsOnboarding: willNeedOnboarding };
    },
    [state.accounts]
  );

  const signInWithGoogle = useCallback(
    async (input?: {
      email?: string;
      displayName?: string;
      nextPath?: string;
    }): Promise<AuthActionResult> => {
      const supabase = getSupabaseClient();
      if (supabase) {
        const redirectTarget =
          typeof window !== "undefined"
            ? `${window.location.origin}/auth${input?.nextPath ? `?next=${encodeURIComponent(input.nextPath)}` : ""}`
            : undefined;
        const { error } = await supabase.auth.signInWithOAuth({
          provider: "google",
          options: { redirectTo: redirectTarget },
        });
        if (error) {
          return { ok: false, error: error.message };
        }
        return { ok: true };
      }

      // Local Mode Google Sign-In Flow (isolated per accountId)
      const cleanEmail = (input?.email ?? "").trim().toLowerCase();
      if (!isValidEmail(cleanEmail)) {
        return { ok: false, error: "Please enter a valid Google email address." };
      }
      const cleanName =
        (input?.displayName ?? "").trim() || cleanEmail.split("@")[0] || "Wanderer";

      const existing = (state.accounts ?? {})[cleanEmail];
      if (existing && existing.authProvider === "email") {
        return {
          ok: false,
          error:
            "An email/password account already exists for this email. Please sign in with your password.",
        };
      }

      const now = new Date().toISOString();
      const targetId = existing?.id ?? uid("google");
      const freshProfile = buildFreshProfile(cleanEmail, cleanName);

      flushSaveRef.current = true;
      setState((prev) => {
        const base = prev.activeAccountId ? syncAccountSnapshot(prev) : prev;
        const currentAccounts = base.accounts ?? {};
        const currentExisting = currentAccounts[cleanEmail];
        const existingScoped = currentExisting
          ? (base.accountData ?? {})[currentExisting.id]
          : undefined;
        const claimed = !existingScoped ? base.legacyPendingData : null;

        const scoped: ScopedAccountData =
          existingScoped ??
          claimed ??
          buildFreshAccountData(currentExisting?.profile ?? freshProfile);

        const onboardingCompleted = Boolean(
          currentExisting?.onboardingCompleted || scoped.profile?.onboardingCompleted
        );
        const restoredProfile: UserProfile = currentExisting
          ? {
              ...buildFreshProfile(
                cleanEmail,
                currentExisting.profile?.displayName || cleanName,
                currentExisting.profile?.avatarUrl
              ),
              ...currentExisting.profile,
              ...scoped.profile,
              onboardingCompleted,
            }
          : {
              ...scoped.profile,
              email: cleanEmail,
              displayName: scoped.profile.displayName || cleanName,
              handle: buildHandleFromName(
                scoped.profile.displayName || cleanName,
                cleanEmail
              ),
              onboardingCompleted: false,
            };

        const storedRecord: StoredAccountRecord = currentExisting
          ? { ...currentExisting, profile: restoredProfile, onboardingCompleted }
          : {
              id: targetId,
              email: cleanEmail,
              passwordHash: "",
              salt: "",
              authProvider: "google",
              profile: restoredProfile,
              onboardingCompleted: false,
              createdAt: now,
            };

        return {
          ...base,
          accounts: { ...currentAccounts, [cleanEmail]: storedRecord },
          accountData: {
            ...(base.accountData ?? {}),
            [storedRecord.id]: { ...scoped, profile: restoredProfile },
          },
          legacyPendingData: claimed ? null : base.legacyPendingData ?? null,
          authUser: {
            id: storedRecord.id,
            email: storedRecord.email,
            displayName: restoredProfile.displayName,
            avatarUrl: restoredProfile.avatarUrl,
            method: "google",
            mode: "local",
            onboardingCompleted,
            createdAt: storedRecord.createdAt,
          },
          activeAccountId: storedRecord.id,
          profile: restoredProfile,
          personas:
            Array.isArray(scoped.personas) && scoped.personas.length > 0
              ? scoped.personas
              : SEED_PERSONAS,
          characters: composeCharacters(
            scoped.customCharacters,
            scoped.seededChatCounts
          ),
          chats: scoped.chats ?? [],
          searchHistory:
            Array.isArray(scoped.searchHistory)
              ? scoped.searchHistory
              : [...DEFAULT_SEARCH_HISTORY],
        };
      });

      return { ok: true, needsOnboarding: !existing?.onboardingCompleted };
    },
    [state.accounts]
  );

  const changePassword = useCallback(
    async ({
      currentPassword,
      newPassword,
    }: {
      currentPassword: string;
      newPassword: string;
    }): Promise<AuthActionResult> => {
      if (!state.authUser) {
        return { ok: false, error: "You must be signed in to change your password." };
      }
      if (state.authUser.method !== "email") {
        return {
          ok: false,
          error: "Password change is only available for email/password accounts.",
        };
      }
      if (!currentPassword) {
        return { ok: false, error: "Enter your current password." };
      }
      if (newPassword.length < 6) {
        return { ok: false, error: "New password must be at least 6 characters." };
      }
      if (currentPassword === newPassword) {
        return {
          ok: false,
          error: "New password must be different from your current password.",
        };
      }

      const cleanEmail = state.authUser.email.trim().toLowerCase();
      const supabase = getSupabaseClient();
      if (supabase && state.authUser.mode === "supabase") {
        const { error: verifyErr } = await supabase.auth.signInWithPassword({
          email: cleanEmail,
          password: currentPassword,
        });
        if (verifyErr) {
          return { ok: false, error: "Current password is incorrect." };
        }
        const { error: updateErr } = await supabase.auth.updateUser({
          password: newPassword,
        });
        if (updateErr) {
          return { ok: false, error: updateErr.message };
        }
        return { ok: true };
      }

      // Local Multi-Account Mode
      const record = (state.accounts ?? {})[cleanEmail];
      if (!record) {
        return { ok: false, error: "Account record not found." };
      }
      const verified = await verifyPasswordLocal(
        currentPassword,
        record.passwordHash,
        record.salt,
        cleanEmail
      );
      if (!verified.ok) {
        return { ok: false, error: "Current password is incorrect." };
      }

      const newSalt = generatePasswordSalt(16);
      const newHash = await hashPasswordLocal(newPassword, newSalt);
      flushSaveRef.current = true;
      setState((prev) => {
        const currentAccounts = prev.accounts ?? {};
        const existing = currentAccounts[cleanEmail];
        if (!existing) return prev;
        return {
          ...prev,
          accounts: {
            ...currentAccounts,
            [cleanEmail]: {
              ...existing,
              salt: newSalt,
              passwordHash: newHash,
            },
          },
        };
      });

      return { ok: true };
    },
    [state.authUser, state.accounts]
  );

  const completeOnboarding = useCallback(async (payload: OnboardingPayload) => {
    flushSaveRef.current = true;
    setState((prev) => {
      const nextProfile: UserProfile = {
        ...prev.profile,
        displayName: payload.displayName.trim(),
        email: payload.email.trim().toLowerCase(),
        handle: buildHandleFromName(payload.displayName, payload.email),
        age: payload.age,
        pronouns: payload.pronouns.trim(),
        personalityTraits: payload.personalityTraits,
        personalityCustom: payload.personalityCustom.trim(),
        bio: payload.bio.trim(),
        avatarUrl: payload.avatarUrl.trim(),
        onboardingCompleted: true,
      };

      const nextPersonas = upsertSyncedPersona(prev.personas, nextProfile, true);
      const nextAuthUser: AuthAccount | null = prev.authUser
        ? {
            ...prev.authUser,
            displayName: nextProfile.displayName,
            avatarUrl: nextProfile.avatarUrl,
            onboardingCompleted: true,
          }
        : null;

      void syncProfileToCloud(nextProfile);

      return syncAccountSnapshot({
        ...prev,
        authUser: nextAuthUser,
        profile: nextProfile,
        personas: nextPersonas,
      });
    });
  }, []);

  const signOut = useCallback(async () => {
    const supabase = getSupabaseClient();
    if (supabase) {
      await supabase.auth.signOut().catch(() => undefined);
    }
    flushSaveRef.current = true;
    setState((prev) => {
      // Preserve EVERYTHING belonging to the account before clearing ONLY the active session token
      const snapshotted = syncAccountSnapshot(prev);
      return {
        ...snapshotted,
        authUser: null,
        activeAccountId: null,
        profile: DEFAULT_PROFILE,
        personas: SEED_PERSONAS,
        characters: SEED_CHARACTERS,
        chats: [],
        searchHistory: [...DEFAULT_SEARCH_HISTORY],
      };
    });
  }, []);

  const defaultPersona = useMemo(() => {
    return state.personas.find((p) => p.isDefault) ?? state.personas[0] ?? null;
  }, [state.personas]);

  const updateProfile = useCallback((patch: Partial<UserProfile>) => {
    setState((prev) => {
      const nextProfile: UserProfile = {
        ...prev.profile,
        ...patch,
        ...(patch.displayName
          ? {
              handle: buildHandleFromName(
                patch.displayName,
                patch.email ?? prev.profile.email
              ),
            }
          : {}),
      };

      const shouldSyncPersona = Boolean(
        nextProfile.onboardingCompleted || prev.personas.some((p) => p.isProfileSynced)
      );
      const nextPersonas = shouldSyncPersona
        ? upsertSyncedPersona(prev.personas, nextProfile, false)
        : prev.personas;

      const nextAuthUser = prev.authUser
        ? {
            ...prev.authUser,
            displayName: nextProfile.displayName,
            avatarUrl: nextProfile.avatarUrl,
          }
        : null;

      void syncProfileToCloud(nextProfile);

      return syncAccountSnapshot({
        ...prev,
        authUser: nextAuthUser,
        profile: nextProfile,
        personas: nextPersonas,
      });
    });
  }, []);

  const savePersona = useCallback(
    (
      input: Omit<UserPersona, "id" | "createdAt" | "updatedAt"> & { id?: string }
    ): UserPersona => {
      const now = new Date().toISOString();
      const id = input.id || uid("persona");
      let saved: UserPersona = {
        ...input,
        id,
        createdAt: now,
        updatedAt: now,
      };
      setState((prev) => {
        const existing = prev.personas.find((p) => p.id === id);
        if (existing) {
          saved = {
            ...existing,
            ...input,
            id,
            updatedAt: now,
          };
        }
        const shouldDefault = Boolean(saved.isDefault || prev.personas.length === 0);
        saved = { ...saved, isDefault: shouldDefault };
        const updatedList = existing
          ? prev.personas.map((p) =>
              p.id === id ? saved : shouldDefault ? { ...p, isDefault: false } : p
            )
          : [
              saved,
              ...prev.personas.map((p) => (shouldDefault ? { ...p, isDefault: false } : p)),
            ];
        void syncPersonaToCloud(saved);
        return syncAccountSnapshot({ ...prev, personas: updatedList });
      });
      return saved;
    },
    []
  );

  const deletePersona = useCallback((personaId: string) => {
    setState((prev) => {
      const remaining = prev.personas.filter((p) => p.id !== personaId);
      if (remaining.length > 0 && !remaining.some((p) => p.isDefault)) {
        remaining[0] = { ...remaining[0], isDefault: true };
      }
      return syncAccountSnapshot({
        ...prev,
        personas: remaining,
        chats: prev.chats.map((c) =>
          c.personaId === personaId ? { ...c, personaId: remaining[0]?.id ?? null } : c
        ),
      });
    });
  }, []);

  const setDefaultPersona = useCallback((personaId: string) => {
    setState((prev) =>
      syncAccountSnapshot({
        ...prev,
        personas: prev.personas.map((p) => ({
          ...p,
          isDefault: p.id === personaId,
        })),
      })
    );
  }, []);

  const saveCharacter = useCallback(
    (
      data: Omit<Character, "id" | "chatCount" | "createdAt" | "updatedAt" | "creatorName"> & {
        id?: string;
        creatorName?: string;
      }
    ): Character => {
      const now = new Date().toISOString();
      const id = data.id || uid("char");
      let saved: Character = {
        ...data,
        id,
        chatCount: 0,
        creatorName: data.creatorName || state.profile.displayName || "You",
        isSeeded: false,
        createdAt: now,
        updatedAt: now,
      };
      setState((prev) => {
        const existing = prev.characters.find((c) => c.id === id);
        if (existing) {
          saved = {
            ...existing,
            ...data,
            id,
            isSeeded: existing.isSeeded,
            creatorName: existing.creatorName,
            updatedAt: now,
          };
          void syncCharacterToCloud(saved);
          return syncAccountSnapshot({
            ...prev,
            characters: prev.characters.map((c) => (c.id === id ? saved : c)),
          });
        }
        saved = {
          ...saved,
          creatorName: data.creatorName || prev.profile.displayName || "You",
        };
        void syncCharacterToCloud(saved);
        return syncAccountSnapshot({
          ...prev,
          characters: [saved, ...prev.characters],
        });
      });
      return saved;
    },
    [state.profile.displayName]
  );

  const deleteCharacter = useCallback((characterId: string) => {
    setState((prev) =>
      syncAccountSnapshot({
        ...prev,
        characters: prev.characters.filter((c) => c.id !== characterId),
        chats: prev.chats.filter((chat) => chat.characterId !== characterId),
      })
    );
  }, []);

  const getCharacterById = useCallback(
    (characterId: string) => state.characters.find((c) => c.id === characterId),
    [state.characters]
  );

  const createDraftSession = useCallback(
    (
      characterId: string,
      options?: { personaId?: string | null }
    ): ChatThread | null => {
      const character = state.characters.find((c) => c.id === characterId);
      if (!character) return null;

      const now = new Date().toISOString();
      const chosenPersona =
        state.personas.find((p) => p.id === options?.personaId) ??
        state.personas.find((p) => p.isDefault) ??
        state.personas[0] ??
        null;

      const userName =
        chosenPersona?.name?.trim() || state.profile.displayName?.trim() || "you";
      const openingText = replaceTemplateTokens(
        character.firstMessage,
        character.name,
        userName
      );

      return {
        id: uid("session"),
        characterId: character.id,
        personaId: chosenPersona?.id ?? null,
        vibeMode: state.settings.defaultVibeMode,
        temperature: state.settings.defaultTemperature,
        modelOverride: null,
        providerOverride: null,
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
        createdAt: now,
        updatedAt: now,
      };
    },
    [state.characters, state.personas, state.profile.displayName, state.settings]
  );

  const commitSession = useCallback((session: ChatThread) => {
    setState((prev) => {
      if (prev.chats.some((c) => c.id === session.id)) {
        return syncAccountSnapshot({
          ...prev,
          chats: prev.chats.map((c) => (c.id === session.id ? session : c)),
        });
      }
      void syncChatToCloud(session);
      return syncAccountSnapshot({
        ...prev,
        chats: [session, ...prev.chats],
        characters: prev.characters.map((c) =>
          c.id === session.characterId ? { ...c, chatCount: c.chatCount + 1 } : c
        ),
      });
    });
  }, []);

  const startOrResumeChat = useCallback(
    (
      characterId: string,
      options?: { forceNew?: boolean; personaId?: string | null }
    ): ChatThread | null => {
      if (!options?.forceNew) {
        const existing = [...state.chats]
          .filter((c) => c.characterId === characterId)
          .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0];
        if (existing) return existing;
      }
      const fresh = createDraftSession(characterId, { personaId: options?.personaId });
      if (!fresh) return null;
      commitSession(fresh);
      return fresh;
    },
    [state.chats, createDraftSession, commitSession]
  );

  const getChatById = useCallback(
    (chatId: string) => state.chats.find((c) => c.id === chatId),
    [state.chats]
  );

  const renameChat = useCallback((chatId: string, title: string) => {
    const clean = title.trim();
    setState((prev) =>
      syncAccountSnapshot({
        ...prev,
        chats: prev.chats.map((chat) => {
          if (chat.id !== chatId) return chat;
          const updated: ChatThread = {
            ...chat,
            title: clean || undefined,
            updatedAt: chat.updatedAt,
          };
          void syncChatToCloud(updated);
          return updated;
        }),
      })
    );
  }, []);

  const updateChatSettings = useCallback(
    (
      chatId: string,
      patch: Partial<
        Pick<
          ChatThread,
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
      setState((prev) =>
        syncAccountSnapshot({
          ...prev,
          chats: prev.chats.map((chat) => {
            if (chat.id !== chatId) return chat;
            const nextOverride =
              patch.modelOverride === undefined
                ? chat.modelOverride
                : patch.modelOverride
                  ? migrateLegacyGroqModel(patch.modelOverride)
                  : null;
            const updated: ChatThread = {
              ...chat,
              ...patch,
              modelOverride: nextOverride,
              updatedAt: new Date().toISOString(),
            };
            void syncChatToCloud(updated);
            return updated;
          }),
        })
      );
    },
    []
  );

  const setChatMessages = useCallback(
    (chatId: string, updater: (prev: ChatMessage[]) => ChatMessage[]) => {
      setState((prev) =>
        syncAccountSnapshot({
          ...prev,
          chats: prev.chats.map((chat) => {
            if (chat.id !== chatId) return chat;
            const nextMessages = updater(chat.messages);
            const updated: ChatThread = {
              ...chat,
              messages: nextMessages,
              updatedAt: new Date().toISOString(),
            };
            void syncChatToCloud(updated);
            return updated;
          }),
        })
      );
    },
    []
  );

  const resetChat = useCallback((chatId: string) => {
    setState((prev) => {
      const chat = prev.chats.find((c) => c.id === chatId);
      if (!chat) return prev;
      const character = prev.characters.find((c) => c.id === chat.characterId);
      if (!character) return prev;
      const persona = prev.personas.find((p) => p.id === chat.personaId);
      const userName =
        persona?.name?.trim() || prev.profile.displayName?.trim() || "you";
      const now = new Date().toISOString();
      const openingText = replaceTemplateTokens(
        character.firstMessage,
        character.name,
        userName
      );
      return syncAccountSnapshot({
        ...prev,
        chats: prev.chats.map((c) => {
          if (c.id !== chatId) return c;
          const updated: ChatThread = {
            ...c,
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
          };
          void syncChatToCloud(updated);
          return updated;
        }),
      });
    });
  }, []);

  const deleteChat = useCallback((chatId: string) => {
    setState((prev) =>
      syncAccountSnapshot({
        ...prev,
        chats: prev.chats.filter((c) => c.id !== chatId),
      })
    );
  }, []);

  const clearAllChats = useCallback(() => {
    setState((prev) => syncAccountSnapshot({ ...prev, chats: [] }));
  }, []);

  const addSearchHistory = useCallback((query: string) => {
    const clean = query.trim();
    if (!clean) return;
    setState((prev) =>
      syncAccountSnapshot({
        ...prev,
        searchHistory: [
          clean,
          ...prev.searchHistory.filter((item) => item.toLowerCase() !== clean.toLowerCase()),
        ].slice(0, 14),
      })
    );
  }, []);

  const removeSearchHistory = useCallback((query: string) => {
    setState((prev) =>
      syncAccountSnapshot({
        ...prev,
        searchHistory: prev.searchHistory.filter((item) => item !== query),
      })
    );
  }, []);

  const clearSearchHistory = useCallback(() => {
    setState((prev) => syncAccountSnapshot({ ...prev, searchHistory: [] }));
  }, []);

  const updateSettings = useCallback((patch: Partial<AISettings>) => {
    setState((prev) => ({
      ...prev,
      settings: {
        ...prev.settings,
        ...patch,
        ...(patch.model !== undefined
          ? { model: migrateLegacyGroqModel(patch.model) }
          : {}),
      },
    }));
  }, []);

  const exportBackup = useCallback((): BackupPayload => {
    return {
      version: 1,
      exportedAt: new Date().toISOString(),
      profile: state.profile,
      personas: state.personas,
      characters: state.characters.filter((c) => !c.isSeeded),
      chats: state.chats,
      searchHistory: state.searchHistory,
      settings: {
        provider: state.settings.provider,
        model: state.settings.model,
        defaultVibeMode: state.settings.defaultVibeMode,
        defaultTemperature: state.settings.defaultTemperature,
        streamingEnabled: state.settings.streamingEnabled,
      },
    };
  }, [state]);

  const importBackup = useCallback((payload: BackupPayload) => {
    setState((prev) => {
      const incomingChars = Array.isArray(payload.characters) ? payload.characters : [];
      const incomingIds = new Set(incomingChars.map((c) => c.id));
      const keepChars = prev.characters.filter((c) => c.isSeeded || !incomingIds.has(c.id));
      return syncAccountSnapshot({
        ...prev,
        profile: payload.profile
          ? {
              ...prev.profile,
              ...payload.profile,
              onboardingCompleted:
                prev.profile.onboardingCompleted || Boolean(payload.profile.onboardingCompleted),
            }
          : prev.profile,
        personas:
          Array.isArray(payload.personas) && payload.personas.length > 0
            ? payload.personas
            : prev.personas,
        characters: mergeSeededCharacters([...incomingChars, ...keepChars]),
        chats: Array.isArray(payload.chats)
          ? migrateConversationSessions(payload.chats)
          : prev.chats,
        searchHistory: Array.isArray(payload.searchHistory)
          ? payload.searchHistory
          : prev.searchHistory,
        settings: payload.settings
          ? {
              ...prev.settings,
              ...payload.settings,
              model:
                migrateLegacyGroqModel(
                  typeof payload.settings.model === "string"
                    ? payload.settings.model
                    : ""
                ) || prev.settings.model,
            }
          : prev.settings,
      });
    });
  }, []);

  const isAuthenticated = Boolean(state.authUser);
  const needsOnboarding = Boolean(state.authUser && !state.authUser.onboardingCompleted);

  const value = useMemo<AppContextValue>(
    () => ({
      isHydrated,
      serverStatus,
      authMode,
      authUser: state.authUser,
      isAuthenticated,
      needsOnboarding,
      profile: state.profile,
      personas: state.personas,
      characters: state.characters,
      chats: state.chats,
      searchHistory: state.searchHistory,
      settings: state.settings,
      defaultPersona,
      signUpWithEmail,
      signInWithEmail,
      signInWithGoogle,
      changePassword,
      completeOnboarding,
      signOut,
      updateProfile,
      savePersona,
      deletePersona,
      setDefaultPersona,
      saveCharacter,
      deleteCharacter,
      getCharacterById,
      createDraftSession,
      commitSession,
      startOrResumeChat,
      getChatById,
      renameChat,
      updateChatSettings,
      setChatMessages,
      resetChat,
      deleteChat,
      clearAllChats,
      addSearchHistory,
      removeSearchHistory,
      clearSearchHistory,
      updateSettings,
      exportBackup,
      importBackup,
    }),
    [
      isHydrated,
      serverStatus,
      authMode,
      isAuthenticated,
      needsOnboarding,
      state,
      defaultPersona,
      signUpWithEmail,
      signInWithEmail,
      signInWithGoogle,
      changePassword,
      completeOnboarding,
      signOut,
      updateProfile,
      savePersona,
      deletePersona,
      setDefaultPersona,
      saveCharacter,
      deleteCharacter,
      getCharacterById,
      createDraftSession,
      commitSession,
      startOrResumeChat,
      getChatById,
      renameChat,
      updateChatSettings,
      setChatMessages,
      resetChat,
      deleteChat,
      clearAllChats,
      addSearchHistory,
      removeSearchHistory,
      clearSearchHistory,
      updateSettings,
      exportBackup,
      importBackup,
    ]
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) {
    throw new Error("useApp must be used inside AppProvider");
  }
  return ctx;
}
