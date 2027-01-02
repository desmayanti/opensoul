import type { ActiveSceneState } from "./memory";

export type AIProvider = "openrouter" | "groq";

export type VibeMode = "chai" | "short" | "immersive" | "detailed";

export type {
  ActiveSceneState,
  AutonomousCharacterState,
  CharacterMemoryRecord,
  CharacterPromise,
  ChatActionMode,
  MemoryConsolidationPatch,
  RelationshipMemoryNote,
  RelationshipMemoryRecord,
  RelationshipNoteCategory,
  ResponseLength,
  RetrievedMemoryBundle,
  RetrievedMemoryItem,
  SceneStatus,
  StoryMemoryEvent,
  StyleAnalyzerMeta,
  StyleAvgMessageLength,
  StyleConversationStyle,
  StyleLanguage,
  StylePronouns,
  StylePunctuationStyle,
  StyleRoleplayStyle,
  StyleTypingProfile,
  StyleVocabulary,
  UserMemoryStore,
  UserStyleProfile,
  WorldEntityCategory,
  WorldMemoryEntity,
} from "./memory";

export type CharacterVisibility = "public" | "private" | "draft";

export type FeedTab = "for-you" | "new" | "trending";

export type AuthProviderMode = "local" | "supabase";

export type AuthMethod = "google" | "email";

export interface AuthAccount {
  id: string;
  email: string;
  displayName: string;
  avatarUrl: string;
  method: AuthMethod;
  mode: AuthProviderMode;
  onboardingCompleted: boolean;
  createdAt: string;
}

export interface LocalCredentialRecord {
  id: string;
  email: string;
  displayName: string;
  avatarUrl: string;
  passwordHash: string;
  /** Random hex salt generated via Web Crypto; empty string indicates a legacy email-salted hash. */
  salt?: string;
  method: AuthMethod;
  onboardingCompleted: boolean;
  createdAt: string;
}

export interface StoredAccountRecord {
  id: string;
  email: string;
  passwordHash: string;
  /** Random hex salt generated via Web Crypto; empty string indicates a legacy email-salted hash. */
  salt: string;
  authProvider: AuthMethod;
  profile: UserProfile;
  onboardingCompleted: boolean;
  createdAt: string;
}

export interface ScopedAccountData {
  profile: UserProfile;
  personas: UserPersona[];
  customCharacters: Character[];
  chats: ChatThread[];
  searchHistory: string[];
  seededChatCounts?: Record<string, number>;
}

export interface Character {
  id: string;
  name: string;
  title: string;
  tagline: string;
  avatarUrl: string;
  /** Backstory / lore (also acts as combined field for legacy characters). */
  storyBackground: string;
  /** Opening greeting used as Voice & POV mirror anchor. */
  firstMessage: string;
  /** Expanded 8-field identity (optional for backward compatibility). */
  personality?: string;
  speakingStyle?: string;
  relationship?: string;
  scenario?: string;
  exampleDialogues?: string;
  tags: string[];
  joinedCharacterIds: string[];
  visibility: CharacterVisibility;
  chatCount: number;
  isFeatured?: boolean;
  isSeeded?: boolean;
  creatorName: string;
  createdAt: string;
  updatedAt: string;
}

export interface UserPersona {
  id: string;
  name: string;
  pronouns: string;
  description: string;
  avatarUrl: string;
  isDefault?: boolean;
  isProfileSynced?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface UserProfile {
  displayName: string;
  handle: string;
  email: string;
  age: number | null;
  pronouns: string;
  personalityTraits: string[];
  personalityCustom: string;
  bio: string;
  avatarUrl: string;
  followersCount: number;
  followingCount: number;
  onboardingCompleted: boolean;
}

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  variants: string[];
  activeVariantIndex: number;
  createdAt: string;
  updatedAt: string;
  isDemo?: boolean;
  /** Optional subtle timeline divider pill shown above time-skip messages (e.g. "Next Morning"). */
  dividerLabel?: string;
  /** True when generated proactively after an inactivity gap. */
  isProactive?: boolean;
}

export interface NotificationPreferences {
  enabled: boolean;
  inactivityThresholdHours: 24 | 48 | 72 | 168;
  quietHoursEnabled: boolean;
  quietStartHour: number; // 0-23 (default 22)
  quietEndHour: number; // 0-23 (default 7)
  timezone: string; // e.g. "Asia/Jakarta"
  lastCheckedAt?: string;
}

export interface ConversationSession {
  id: string;
  characterId: string;
  title?: string;
  personaId: string | null;
  vibeMode: VibeMode;
  temperature: number;
  modelOverride: string | null;
  providerOverride: AIProvider | null;
  /** Manual user-pinned facts that characters must never forget or contradict. */
  pinnedMemory?: string;
  /** Auto-generated compact bullet-point plot log updated every 6 user turns. */
  autoSummary?: string;
  memoryUpdatedAt?: string;
  lastSummaryUserCount?: number;
  /** Structured active scene continuity state (synced every turn & on consolidation). */
  activeScene?: ActiveSceneState;
  lastConsolidationUserCount?: number;
  /** Proactive inactivity tracking (per chat session / character). */
  lastUserMessageAt?: string;
  lastProactivePingAt?: string;
  notificationsMuted?: boolean;
  hasUnreadProactive?: boolean;
  messages: ChatMessage[];
  createdAt: string;
  updatedAt: string;
}

export type ChatThread = ConversationSession;

export interface AISettings {
  provider: AIProvider;
  model: string;
  openrouterApiKey: string;
  groqApiKey: string;
  defaultVibeMode: VibeMode;
  defaultTemperature: number;
  streamingEnabled: boolean;
  /** One-time migration marker so legacy saved "immersive" defaults upgrade to "chai" once. */
  chaiDefaultApplied?: boolean;
}

export interface ModelOption {
  id: string;
  label: string;
  provider: AIProvider;
  badge: string;
  description: string;
}

export interface BackupPayload {
  version: number;
  exportedAt: string;
  profile: UserProfile;
  personas: UserPersona[];
  characters: Character[];
  chats: ChatThread[];
  searchHistory: string[];
  settings: Omit<AISettings, "openrouterApiKey" | "groqApiKey">;
}

export interface OpenSoulState {
  authUser: AuthAccount | null;
  activeAccountId?: string | null;
  accounts?: Record<string, StoredAccountRecord>;
  accountData?: Record<string, ScopedAccountData>;
  /** Unassigned single-user data migrated from legacy storage, claimed by the first logged-in account. */
  legacyPendingData?: ScopedAccountData | null;
  localAccounts: LocalCredentialRecord[];
  profile: UserProfile;
  personas: UserPersona[];
  characters: Character[];
  chats: ChatThread[];
  searchHistory: string[];
  settings: AISettings;
}
