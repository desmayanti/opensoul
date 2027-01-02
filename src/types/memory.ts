export type ResponseLength = "short" | "balanced" | "detailed";

export type StyleLanguage = "indonesian" | "english" | "mixed" | "unknown";
export type StylePronouns =
  | "gue-lo"
  | "aku-kamu"
  | "saya-Anda"
  | "I-you"
  | "mixed"
  | "unknown";
export type StyleVocabulary = "slang" | "casual" | "formal";
export type StylePunctuationStyle =
  | "minimal"
  | "expressive"
  | "heavy_caps_or_marks";
export type StyleAvgMessageLength = "short" | "medium" | "long";
export type StyleConversationStyle = "expressive" | "calm" | "direct";
export type StyleRoleplayStyle =
  | "dialogue_only"
  | "narration_heavy"
  | "mixed";

export interface StyleTypingProfile {
  usesAbbreviations: boolean;
  commonAbbreviations: string[]; // capped at top 10
  hasCasualTypos: boolean;
  punctuationStyle: StylePunctuationStyle;
}

/**
 * Adaptive User Intelligence v2 — persisted globally per logged-in user
 * across ALL characters, decoupled from character identity & plot memory.
 */
export interface UserStyleProfile {
  language: StyleLanguage;
  pronouns: StylePronouns;
  vocabulary: StyleVocabulary;
  typingStyle: StyleTypingProfile;
  avgMessageLength: StyleAvgMessageLength;
  avgWords: number;
  conversationStyle: StyleConversationStyle;
  roleplayStyle: StyleRoleplayStyle;
  preferredResponseLength: ResponseLength;
  adaptationConfidence: number; // 0.0 - 1.0
  sampleCount: number;
  userEnabled: boolean;
  lastUpdated: string;
}

export interface StyleAnalyzerMeta {
  langWeights: { en: number; id: number };
  pronounWeights: Record<string, number>;
  vocabWeights: Record<StyleVocabulary, number>;
  abbrevCounts: Record<string, number>;
  typoHits: number;
  capsMarksHits: number;
  expressivePunctHits: number;
  directHits: number;
  actionRatioAvg: number;
  lastAiRefineCount: number;
  manualLanguage?: StyleLanguage;
  manualPronouns?: StylePronouns;
}

/* ---------------- 5-Layer Continuous Learning Memory ---------------- */

export interface UserMemoryStore {
  styleProfile: UserStyleProfile;
  persistentFacts: string[];
  preferences: string[];
  updatedAt: string;
}

export interface CharacterMemoryRecord {
  characterId: string;
  coreIdentity: string;
  traits: string[];
  speakingQuirks: string[];
  learnedNotes: string[];
  moodBaseline: string;
  updatedAt: string;
}

export type RelationshipNoteCategory =
  | "joke"
  | "nickname"
  | "milestone"
  | "conflict"
  | "promise"
  | "other";

export interface RelationshipMemoryNote {
  id: string;
  category: RelationshipNoteCategory;
  text: string;
  importance: 1 | 2 | 3 | 4 | 5;
  status: "active" | "resolved";
  pinned?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface RelationshipMemoryRecord {
  key: string; // `${userId}::${characterId}`
  userId: string;
  characterId: string;
  label: string;
  trust: number; // 0 - 100
  affection: number; // 0 - 100
  tension: number; // 0 - 100
  notes: RelationshipMemoryNote[]; // capped at 12
  updatedAt: string;
}

export interface StoryMemoryEvent {
  id: string;
  summary: string;
  keywords: string[];
  importance: 1 | 2 | 3 | 4 | 5;
  createdAt: string;
  updatedAt: string;
  status: "active" | "resolved";
  pinned?: boolean;
}

export type WorldEntityCategory =
  | "place"
  | "job_school"
  | "family"
  | "npc"
  | "rule";

export interface WorldMemoryEntity {
  id: string;
  category: WorldEntityCategory;
  name: string;
  details: string;
  keywords: string[];
  updatedAt: string;
  pinned?: boolean;
}

/* ---------------- Active Scene Continuity ---------------- */

export type SceneStatus = "active" | "winding_down" | "sleeping";
export type ChatActionMode = "normal" | "continue" | "time_skip";

export interface ActiveSceneState {
  activeSpeakers: string[];
  location: string;
  timeOfDay: string;
  currentSituation: string;
  lastCharacterAction: string;
  knowledgeBoundaries: {
    charKnows: string[];
    charDoesNotKnow: string[];
  };
  unresolvedThreads: string[];
  isSleeping?: boolean;
  sceneStatus?: SceneStatus;
  updatedAt: string;
}

/* ---------------- Autonomous Character Engine ---------------- */

export interface CharacterPromise {
  id: string;
  text: string;
  dueHint?: string;
  status: "open" | "kept" | "broken";
}

export interface AutonomousCharacterState {
  currentMood: string;
  moodReason: string;
  energy: number; // 0 - 100
  currentActivity: string;
  pendingPromises: CharacterPromise[];
  lastInteractionAt: string;
}

/* ---------------- Retrieval & Consolidation Payloads ---------------- */

export interface RetrievedMemoryItem {
  id: string;
  layer: "relationship" | "story" | "world";
  text: string;
  category?: string;
  importance?: number;
  relativeAge?: string;
  pinned?: boolean;
  score: number;
}

export interface RetrievedMemoryBundle {
  relationshipLabel: string;
  trust: number;
  affection: number;
  tension: number;
  items: RetrievedMemoryItem[];
}

export interface MemoryConsolidationPatch {
  userFactsUpsert?: string[];
  characterLearnedNotesUpsert?: string[];
  characterMoodBaseline?: string;
  relationshipPatch?: {
    label?: string;
    trustDelta?: number;
    affectionDelta?: number;
    tensionDelta?: number;
    noteUpserts?: Array<{
      id?: string;
      category: RelationshipNoteCategory;
      text: string;
      importance?: number;
      status?: "active" | "resolved";
    }>;
  };
  storyUpserts?: Array<{
    id?: string;
    summary: string;
    keywords?: string[];
    importance?: number;
    status?: "active" | "resolved";
  }>;
  storyResolutions?: string[];
  worldUpserts?: Array<{
    id?: string;
    category: WorldEntityCategory;
    name: string;
    details: string;
    keywords?: string[];
  }>;
  scenePatch?: Partial<
    Pick<
      ActiveSceneState,
      | "activeSpeakers"
      | "location"
      | "timeOfDay"
      | "currentSituation"
      | "lastCharacterAction"
      | "unresolvedThreads"
    >
  > & {
    charKnowsAdd?: string[];
    charDoesNotKnowAdd?: string[];
    charDoesNotKnowRemove?: string[];
  };
  autonomyPatch?: {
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
  };
}
