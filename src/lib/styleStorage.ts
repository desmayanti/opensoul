import type {
  ResponseLength,
  StyleAnalyzerMeta,
  StyleAvgMessageLength,
  StyleConversationStyle,
  StyleLanguage,
  StylePronouns,
  StylePunctuationStyle,
  StyleRoleplayStyle,
  StyleVocabulary,
  UserStyleProfile,
} from "@/types/memory";

const STYLE_PROFILE_PREFIX = "opensoul_style_profile_v1:";
const STYLE_META_PREFIX = "opensoul_style_meta_v2:";

const VALID_LENGTHS: ReadonlySet<ResponseLength> = new Set([
  "short",
  "balanced",
  "detailed",
]);
const VALID_LANGUAGES: ReadonlySet<StyleLanguage> = new Set([
  "indonesian",
  "english",
  "mixed",
  "unknown",
]);
const VALID_PRONOUNS: ReadonlySet<StylePronouns> = new Set([
  "gue-lo",
  "aku-kamu",
  "saya-Anda",
  "I-you",
  "mixed",
  "unknown",
]);
const VALID_VOCAB: ReadonlySet<StyleVocabulary> = new Set([
  "slang",
  "casual",
  "formal",
]);
const VALID_PUNCT: ReadonlySet<StylePunctuationStyle> = new Set([
  "minimal",
  "expressive",
  "heavy_caps_or_marks",
]);
const VALID_MSG_LEN: ReadonlySet<StyleAvgMessageLength> = new Set([
  "short",
  "medium",
  "long",
]);
const VALID_CONV_STYLE: ReadonlySet<StyleConversationStyle> = new Set([
  "expressive",
  "calm",
  "direct",
]);
const VALID_RP_STYLE: ReadonlySet<StyleRoleplayStyle> = new Set([
  "dialogue_only",
  "narration_heavy",
  "mixed",
]);

function normalizeAccountKey(accountKey?: string | null): string {
  const clean = (accountKey ?? "").trim().toLowerCase();
  return clean || "guest";
}

function isBrowser(): boolean {
  return typeof window !== "undefined" && typeof window.localStorage !== "undefined";
}

export function isValidResponseLength(value: unknown): value is ResponseLength {
  return typeof value === "string" && VALID_LENGTHS.has(value as ResponseLength);
}

export function createDefaultUserStyleProfile(): UserStyleProfile {
  return {
    language: "unknown",
    pronouns: "unknown",
    vocabulary: "casual",
    typingStyle: {
      usesAbbreviations: false,
      commonAbbreviations: [],
      hasCasualTypos: false,
      punctuationStyle: "minimal",
    },
    avgMessageLength: "medium",
    avgWords: 0,
    conversationStyle: "calm",
    roleplayStyle: "mixed",
    preferredResponseLength: "balanced",
    adaptationConfidence: 0,
    sampleCount: 0,
    userEnabled: true,
    lastUpdated: new Date().toISOString(),
  };
}

export function createDefaultStyleMeta(): StyleAnalyzerMeta {
  return {
    langWeights: { en: 0, id: 0 },
    pronounWeights: {},
    vocabWeights: { slang: 0, casual: 0, formal: 0 },
    abbrevCounts: {},
    typoHits: 0,
    capsMarksHits: 0,
    expressivePunctHits: 0,
    directHits: 0,
    actionRatioAvg: 0.25,
    lastAiRefineCount: 0,
  };
}

function asFiniteNumber(value: unknown, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

/**
 * Safely sanitizes v2 profiles and auto-migrates any saved v1 UserStyleProfile
 * without losing preferredResponseLength, sampleCount, or userEnabled.
 */
export function sanitizeUserStyleProfile(raw: unknown): UserStyleProfile {
  const base = createDefaultUserStyleProfile();
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return base;

  const obj = raw as Record<string, unknown>;
  const rawTyping =
    obj.typingStyle && typeof obj.typingStyle === "object" && !Array.isArray(obj.typingStyle)
      ? (obj.typingStyle as Record<string, unknown>)
      : null;
  const legacyHabits =
    obj.expressiveHabits &&
    typeof obj.expressiveHabits === "object" &&
    !Array.isArray(obj.expressiveHabits)
      ? (obj.expressiveHabits as Record<string, unknown>)
      : null;

  // Migrate v1 vocabulary / avgWords / conversationStyle / roleplayStyle seamlessly
  let vocabulary: StyleVocabulary = base.vocabulary;
  if (VALID_VOCAB.has(obj.vocabulary as StyleVocabulary)) {
    vocabulary = obj.vocabulary as StyleVocabulary;
  } else if (obj.slangLevel === "high" || obj.slangLevel === "medium") {
    vocabulary = "slang";
  } else if (obj.formality === "formal") {
    vocabulary = "formal";
  }

  const avgWords = Math.max(
    0,
    Math.min(500, asFiniteNumber(obj.avgWords ?? obj.avgUserMessageWords, 0))
  );

  let avgMessageLength: StyleAvgMessageLength = base.avgMessageLength;
  if (VALID_MSG_LEN.has(obj.avgMessageLength as StyleAvgMessageLength)) {
    avgMessageLength = obj.avgMessageLength as StyleAvgMessageLength;
  } else if (avgWords > 0) {
    avgMessageLength = avgWords <= 10 ? "short" : avgWords >= 28 ? "long" : "medium";
  }

  let conversationStyle: StyleConversationStyle = base.conversationStyle;
  if (VALID_CONV_STYLE.has(obj.conversationStyle as StyleConversationStyle)) {
    conversationStyle = obj.conversationStyle as StyleConversationStyle;
  } else if (obj.sentenceStyle === "expressive" || obj.dialogueRhythm === "expressive") {
    conversationStyle = "expressive";
  } else if (obj.dialogueRhythm === "snappy") {
    conversationStyle = "direct";
  }

  let roleplayStyle: StyleRoleplayStyle = base.roleplayStyle;
  if (VALID_RP_STYLE.has(obj.roleplayStyle as StyleRoleplayStyle)) {
    roleplayStyle = obj.roleplayStyle as StyleRoleplayStyle;
  } else if (obj.narrationPreference === "dialogue_heavy") {
    roleplayStyle = "dialogue_only";
  } else if (obj.narrationPreference === "narration_heavy") {
    roleplayStyle = "narration_heavy";
  }

  const abbrevSource = rawTyping?.commonAbbreviations ?? legacyHabits?.frequentSlangTokens;
  const commonAbbreviations = Array.isArray(abbrevSource)
    ? abbrevSource
        .filter((t): t is string => typeof t === "string" && t.trim().length > 0)
        .map((t) => t.trim().toLowerCase().slice(0, 24))
        .slice(0, 10)
    : [];

  let punctuationStyle: StylePunctuationStyle = "minimal";
  if (VALID_PUNCT.has(rawTyping?.punctuationStyle as StylePunctuationStyle)) {
    punctuationStyle = rawTyping?.punctuationStyle as StylePunctuationStyle;
  } else if (legacyHabits?.usesCapsWhenEmotional) {
    punctuationStyle = "heavy_caps_or_marks";
  } else if (legacyHabits?.usesVowelStretch || legacyHabits?.usesStutterOrEllipsis) {
    punctuationStyle = "expressive";
  }

  return {
    language: VALID_LANGUAGES.has(obj.language as StyleLanguage)
      ? (obj.language as StyleLanguage)
      : base.language,
    pronouns: VALID_PRONOUNS.has(obj.pronouns as StylePronouns)
      ? (obj.pronouns as StylePronouns)
      : base.pronouns,
    vocabulary,
    typingStyle: {
      usesAbbreviations: Boolean(
        rawTyping?.usesAbbreviations ?? commonAbbreviations.length > 0
      ),
      commonAbbreviations,
      hasCasualTypos: Boolean(
        rawTyping?.hasCasualTypos ??
          legacyHabits?.usesVowelStretch ??
          legacyHabits?.usesStutterOrEllipsis
      ),
      punctuationStyle,
    },
    avgMessageLength,
    avgWords,
    conversationStyle,
    roleplayStyle,
    preferredResponseLength: isValidResponseLength(obj.preferredResponseLength)
      ? obj.preferredResponseLength
      : "balanced",
    adaptationConfidence: Math.max(
      0,
      Math.min(1, asFiniteNumber(obj.adaptationConfidence, 0))
    ),
    sampleCount: Math.max(0, Math.floor(asFiniteNumber(obj.sampleCount, 0))),
    userEnabled: typeof obj.userEnabled === "boolean" ? obj.userEnabled : true,
    lastUpdated:
      typeof obj.lastUpdated === "string" && obj.lastUpdated.trim()
        ? obj.lastUpdated
        : base.lastUpdated,
  };
}

function sanitizeStyleMeta(raw: unknown): StyleAnalyzerMeta {
  const base = createDefaultStyleMeta();
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return base;

  const obj = raw as Record<string, unknown>;
  const langObj =
    obj.langWeights && typeof obj.langWeights === "object"
      ? (obj.langWeights as Record<string, unknown>)
      : {};
  const vocabObj =
    obj.vocabWeights && typeof obj.vocabWeights === "object"
      ? (obj.vocabWeights as Record<string, unknown>)
      : {};

  const pronounWeights: Record<string, number> = {};
  if (obj.pronounWeights && typeof obj.pronounWeights === "object") {
    for (const [k, v] of Object.entries(obj.pronounWeights as Record<string, unknown>)) {
      if (typeof v === "number" && Number.isFinite(v) && v >= 0) {
        pronounWeights[k.slice(0, 24)] = v;
      }
    }
  }

  const abbrevCounts: Record<string, number> = {};
  if (obj.abbrevCounts && typeof obj.abbrevCounts === "object") {
    for (const [k, v] of Object.entries(obj.abbrevCounts as Record<string, unknown>)) {
      if (typeof v === "number" && Number.isFinite(v) && v >= 0.05) {
        abbrevCounts[k.slice(0, 24)] = v;
      }
    }
  }

  return {
    langWeights: {
      en: Math.max(0, asFiniteNumber(langObj.en, 0)),
      id: Math.max(0, asFiniteNumber(langObj.id, 0)),
    },
    pronounWeights,
    vocabWeights: {
      slang: Math.max(0, asFiniteNumber(vocabObj.slang, 0)),
      casual: Math.max(0, asFiniteNumber(vocabObj.casual, 0)),
      formal: Math.max(0, asFiniteNumber(vocabObj.formal, 0)),
    },
    abbrevCounts,
    typoHits: Math.max(0, asFiniteNumber(obj.typoHits, 0)),
    capsMarksHits: Math.max(0, asFiniteNumber(obj.capsMarksHits, 0)),
    expressivePunctHits: Math.max(0, asFiniteNumber(obj.expressivePunctHits, 0)),
    directHits: Math.max(0, asFiniteNumber(obj.directHits, 0)),
    actionRatioAvg: Math.max(0, Math.min(1, asFiniteNumber(obj.actionRatioAvg, 0.25))),
    lastAiRefineCount: Math.max(0, Math.floor(asFiniteNumber(obj.lastAiRefineCount, 0))),
    ...(VALID_LANGUAGES.has(obj.manualLanguage as StyleLanguage)
      ? { manualLanguage: obj.manualLanguage as StyleLanguage }
      : {}),
    ...(VALID_PRONOUNS.has(obj.manualPronouns as StylePronouns)
      ? { manualPronouns: obj.manualPronouns as StylePronouns }
      : {}),
  };
}

/**
 * Loads the global UserStyleProfile owned by the active user across ALL characters.
 * Strictly separate from per-session story/plot memory (`StoryMemoryEvent`, `pinnedMemory`).
 */
export function loadUserStyleProfile(accountKey?: string | null): UserStyleProfile {
  if (!isBrowser()) return createDefaultUserStyleProfile();
  try {
    const raw = window.localStorage.getItem(
      `${STYLE_PROFILE_PREFIX}${normalizeAccountKey(accountKey)}`
    );
    if (!raw) return createDefaultUserStyleProfile();
    return sanitizeUserStyleProfile(JSON.parse(raw));
  } catch {
    return createDefaultUserStyleProfile();
  }
}

export function saveUserStyleProfile(
  profile: UserStyleProfile,
  accountKey?: string | null
): UserStyleProfile {
  const clean = sanitizeUserStyleProfile({
    ...profile,
    lastUpdated: new Date().toISOString(),
  });
  if (!isBrowser()) return clean;
  try {
    window.localStorage.setItem(
      `${STYLE_PROFILE_PREFIX}${normalizeAccountKey(accountKey)}`,
      JSON.stringify(clean)
    );
  } catch {
    // Ignore storage quota / privacy-mode errors safely
  }
  return clean;
}

export function loadUserStyleMeta(accountKey?: string | null): StyleAnalyzerMeta {
  if (!isBrowser()) return createDefaultStyleMeta();
  try {
    const raw = window.localStorage.getItem(
      `${STYLE_META_PREFIX}${normalizeAccountKey(accountKey)}`
    );
    if (!raw) return createDefaultStyleMeta();
    return sanitizeStyleMeta(JSON.parse(raw));
  } catch {
    return createDefaultStyleMeta();
  }
}

export function saveUserStyleMeta(
  meta: StyleAnalyzerMeta,
  accountKey?: string | null
): void {
  if (!isBrowser()) return;
  try {
    window.localStorage.setItem(
      `${STYLE_META_PREFIX}${normalizeAccountKey(accountKey)}`,
      JSON.stringify(sanitizeStyleMeta(meta))
    );
  } catch {
    // Ignore storage quota / privacy-mode errors safely
  }
}

export function resetUserStyleProfile(
  accountKey?: string | null,
  options?: { preserveResponseLength?: boolean }
): UserStyleProfile {
  const current = loadUserStyleProfile(accountKey);
  const fresh = createDefaultUserStyleProfile();
  if (options?.preserveResponseLength) {
    fresh.preferredResponseLength = current.preferredResponseLength;
  }
  if (isBrowser()) {
    try {
      window.localStorage.removeItem(
        `${STYLE_META_PREFIX}${normalizeAccountKey(accountKey)}`
      );
    } catch {
      // ignore
    }
  }
  return saveUserStyleProfile(fresh, accountKey);
}
