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
import {
  loadUserStyleMeta,
  loadUserStyleProfile,
  saveUserStyleMeta,
  saveUserStyleProfile,
} from "@/lib/styleStorage";

const DECAY = 0.88;
const MAX_ABBREVS = 10;
const HABIT_THRESHOLD = 1.25;
const AI_REFINE_INTERVAL = 8;

const INDONESIAN_MARKERS = new Set([
  "aku", "ak", "kamu", "km", "gue", "gw", "gua", "lo", "lu", "elu", "saya", "anda",
  "gak", "ga", "nggak", "ngga", "gk", "udah", "udh", "belum", "blm", "banget", "bgt",
  "sih", "dong", "deh", "nih", "tuh", "kok", "yang", "yg", "iya", "lagi", "lg", "mau",
  "bisa", "apa", "kenapa", "knp", "salah", "maaf", "sayang", "kangen", "marah",
  "sedih", "nangis", "menangis", "anjir", "anjing", "anj", "wkwk", "kalau", "kalo",
  "tapi", "tp", "cuma", "cm", "buat", "sama", "sm", "dari", "ke", "di", "ini",
  "itu", "bikin", "parah", "gila", "asli", "bener", "beneran", "gimana", "gmn",
  "juga", "jg", "aja", "dongg", "sihh", "yaa", "yah", "ya", "kan", "nihh",
  "tuhh", "capek", "cape", "seneng", "senang", "bahagia", "peluk", "cium", "bodoh",
  "bego", "tolol", "bangsat", "selingkuh", "bohong", "diam", "diem", "takut", "sakit",
  "dgn", "utk", "bkn", "kpn", "dmn", "trs", "pdhl",
]);

const ENGLISH_MARKERS = new Set([
  "i", "im", "i'm", "ive", "i've", "ill", "i'll", "you", "youre", "you're",
  "my", "your", "me", "the", "is", "are", "was", "were", "dont", "don't",
  "cant", "can't", "wont", "won't", "didnt", "didn't", "what", "why", "where",
  "when", "who", "how", "stop", "wait", "please", "sorry", "love", "hate",
  "just", "like", "really", "that", "this", "with", "for", "not", "but", "and",
  "wanna", "gonna", "gotta", "fr", "wtf", "bro", "bruh", "literally", "seriously",
  "miss", "hurt", "cry", "crying", "happy", "mad", "angry", "stupid", "idiot",
  "never", "always", "yeah", "nope", "okay", "ok", "hey", "hell", "damn", "fuck",
  "shit", "bitch", "cute", "because", "about", "right", "now", "here", "there",
]);

const ABBREV_AND_SLANG: Record<string, { canonical: string; isAbbrev: boolean; isSlang: boolean }> = {
  wkwk: { canonical: "wkwk", isAbbrev: false, isSlang: true },
  wkwkwk: { canonical: "wkwk", isAbbrev: false, isSlang: true },
  haha: { canonical: "haha", isAbbrev: false, isSlang: true },
  hehe: { canonical: "hehe", isAbbrev: false, isSlang: true },
  anj: { canonical: "anj", isAbbrev: true, isSlang: true },
  anjir: { canonical: "anjir", isAbbrev: false, isSlang: true },
  anjing: { canonical: "anjir", isAbbrev: false, isSlang: true },
  bgt: { canonical: "bgt", isAbbrev: true, isSlang: true },
  gk: { canonical: "gk", isAbbrev: true, isSlang: true },
  gak: { canonical: "gak", isAbbrev: false, isSlang: true },
  ga: { canonical: "ga", isAbbrev: true, isSlang: true },
  nggak: { canonical: "nggak", isAbbrev: false, isSlang: true },
  udh: { canonical: "udh", isAbbrev: true, isSlang: true },
  blm: { canonical: "blm", isAbbrev: true, isSlang: true },
  yg: { canonical: "yg", isAbbrev: true, isSlang: false },
  dgn: { canonical: "dgn", isAbbrev: true, isSlang: false },
  utk: { canonical: "utk", isAbbrev: true, isSlang: false },
  tpi: { canonical: "tpi", isAbbrev: true, isSlang: false },
  tp: { canonical: "tp", isAbbrev: true, isSlang: false },
  bkn: { canonical: "bkn", isAbbrev: true, isSlang: false },
  km: { canonical: "km", isAbbrev: true, isSlang: false },
  gw: { canonical: "gw", isAbbrev: true, isSlang: true },
  lg: { canonical: "lg", isAbbrev: true, isSlang: false },
  sm: { canonical: "sm", isAbbrev: true, isSlang: false },
  jg: { canonical: "jg", isAbbrev: true, isSlang: false },
  gmn: { canonical: "gmn", isAbbrev: true, isSlang: false },
  knp: { canonical: "knp", isAbbrev: true, isSlang: false },
  trs: { canonical: "trs", isAbbrev: true, isSlang: false },
  pdhl: { canonical: "pdhl", isAbbrev: true, isSlang: false },
  kalo: { canonical: "kalo", isAbbrev: false, isSlang: true },
  sih: { canonical: "sih", isAbbrev: false, isSlang: true },
  dong: { canonical: "dong", isAbbrev: false, isSlang: true },
  deh: { canonical: "deh", isAbbrev: false, isSlang: true },
  kok: { canonical: "kok", isAbbrev: false, isSlang: true },
  fr: { canonical: "fr", isAbbrev: true, isSlang: true },
  wtf: { canonical: "wtf", isAbbrev: true, isSlang: true },
  omg: { canonical: "omg", isAbbrev: true, isSlang: true },
  omfg: { canonical: "omfg", isAbbrev: true, isSlang: true },
  tbh: { canonical: "tbh", isAbbrev: true, isSlang: true },
  ngl: { canonical: "ngl", isAbbrev: true, isSlang: true },
  idk: { canonical: "idk", isAbbrev: true, isSlang: true },
  smh: { canonical: "smh", isAbbrev: true, isSlang: true },
  rn: { canonical: "rn", isAbbrev: true, isSlang: true },
  af: { canonical: "af", isAbbrev: true, isSlang: true },
  pls: { canonical: "pls", isAbbrev: true, isSlang: false },
  plz: { canonical: "pls", isAbbrev: true, isSlang: false },
  thx: { canonical: "thx", isAbbrev: true, isSlang: false },
  btw: { canonical: "btw", isAbbrev: true, isSlang: false },
  imo: { canonical: "imo", isAbbrev: true, isSlang: false },
  lol: { canonical: "lol", isAbbrev: true, isSlang: true },
  lmao: { canonical: "lmao", isAbbrev: true, isSlang: true },
  bro: { canonical: "bro", isAbbrev: false, isSlang: true },
  bruh: { canonical: "bruh", isAbbrev: false, isSlang: true },
  gonna: { canonical: "gonna", isAbbrev: false, isSlang: true },
  wanna: { canonical: "wanna", isAbbrev: false, isSlang: true },
  gotta: { canonical: "gotta", isAbbrev: false, isSlang: true },
  kinda: { canonical: "kinda", isAbbrev: false, isSlang: true },
  sorta: { canonical: "sorta", isAbbrev: false, isSlang: true },
  aint: { canonical: "ain't", isAbbrev: false, isSlang: true },
  "ain't": { canonical: "ain't", isAbbrev: false, isSlang: true },
  lowkey: { canonical: "lowkey", isAbbrev: false, isSlang: true },
  highkey: { canonical: "highkey", isAbbrev: false, isSlang: true },
  nah: { canonical: "nah", isAbbrev: false, isSlang: true },
  ugh: { canonical: "ugh", isAbbrev: false, isSlang: true },
};

const FORMAL_MARKERS = new Set([
  "saya", "anda", "mohon", "tolong", "terima", "kasih", "silakan", "apakah",
  "mengapa", "bagaimana", "tidak", "belum", "sudah", "dengan", "would", "could",
  "please", "appreciate", "certainly", "perhaps", "however", "therefore",
  "sincerely", "apologize", "understand",
]);

function countWords(text: string): number {
  const clean = text.trim();
  if (!clean) return 0;
  return clean.split(/\s+/).filter(Boolean).length;
}

/**
 * Separates user spoken/casual text from `*action*` blocks and quoted third-person
 * narration so fictional RP prose doesn't corrupt the user's real-life pronoun or
 * vocabulary profile.
 */
function splitSpokenAndAction(text: string): {
  spokenText: string;
  actionWords: number;
  totalWords: number;
} {
  const actionBlocks = text.match(/\*[^*]+\*/g) ?? [];
  const actionWords = actionBlocks.reduce((sum, blk) => sum + countWords(blk), 0);
  const withoutActions = text.replace(/\*[^*]+\*/g, " ");
  // If user writes a scripted third-person narration line (e.g. `She said "hi"`), prefer text inside quotes or strip `she/he said`
  const spokenText = withoutActions
    .replace(/\b(?:she|he|they)\s+(?:said|asked|replied|muttered|whispered|shouted)\b/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
  const totalWords = countWords(text);
  return { spokenText, actionWords, totalWords };
}

function collapseStretchForMatch(token: string): string {
  const lower = token.toLowerCase();
  if (/^wkwk+$/i.test(lower)) return "wkwk";
  if (/^ha(ha)+$/i.test(lower)) return "haha";
  if (/^he(he)+$/i.test(lower)) return "hehe";
  return lower.replace(/(.)\1{2,}/g, "$1");
}

function computeConfidence(sampleCount: number): number {
  if (sampleCount <= 0) return 0;
  const table: Record<number, number> = {
    1: 0.15,
    2: 0.25,
    3: 0.35,
    4: 0.43,
    5: 0.5,
    6: 0.56,
    7: 0.61,
    8: 0.65,
  };
  if (table[sampleCount] !== undefined) return table[sampleCount];
  const grown = 0.65 + 0.3 * (1 - Math.exp(-(sampleCount - 8) / 14));
  return Number(Math.min(0.95, grown).toFixed(2));
}

export function getConfidenceLabel(confidence: number): string {
  if (confidence <= 0) return "Ready";
  if (confidence < 0.35) return "Learning...";
  if (confidence < 0.65) return "Developing";
  return "Confident";
}

function detectTurnPronouns(spokenTokens: string[]): StylePronouns | null {
  let gueLo = 0;
  let akuKamu = 0;
  let sayaAnda = 0;
  let iYou = 0;

  for (const raw of spokenTokens) {
    const t = raw.replace(/[^a-z']/g, "");
    if (!t) continue;
    if (t === "gue" || t === "gw" || t === "gua" || t === "lo" || t === "lu" || t === "elu") {
      gueLo += 1;
    } else if (t === "aku" || t === "kamu" || t === "km" || t === "ak") {
      akuKamu += 1;
    } else if (t === "saya" || t === "anda") {
      sayaAnda += 1;
    } else if (
      t === "i" || t === "i'm" || t === "im" || t === "my" || t === "me" ||
      t === "you" || t === "you're" || t === "youre" || t === "your"
    ) {
      iYou += 1;
    }
  }

  const scores: Array<[StylePronouns, number]> = [
    ["gue-lo", gueLo],
    ["aku-kamu", akuKamu],
    ["saya-Anda", sayaAnda],
    ["I-you", iYou],
  ];
  const nonZero = scores.filter(([, s]) => s > 0).sort((a, b) => b[1] - a[1]);
  if (nonZero.length === 0) return null;
  if (nonZero.length >= 2 && nonZero[0][1] === nonZero[1][1]) return "mixed";
  return nonZero[0][0];
}

function decayMap<K extends string>(map: Record<K, number>): Record<K, number> {
  const next = {} as Record<K, number>;
  for (const [k, v] of Object.entries(map) as Array<[K, number]>) {
    const decayed = v * DECAY;
    if (decayed >= 0.05) {
      next[k] = Number(decayed.toFixed(4));
    }
  }
  return next;
}

/**
 * Instant, zero-API-cost Adaptive User Intelligence v2 heuristic update.
 * Uses decaying weighted moving averages across all 7 observation dimensions.
 */
export function analyzeAndUpdateUserStyle(
  messageText: string,
  accountKey?: string | null
): { profile: UserStyleProfile; meta: StyleAnalyzerMeta; shouldRefineWithAI: boolean } {
  const current = loadUserStyleProfile(accountKey);
  const meta = loadUserStyleMeta(accountKey);
  const trimmed = messageText.trim();

  if (!trimmed || !current.userEnabled) {
    return { profile: current, meta, shouldRefineWithAI: false };
  }

  const { spokenText, actionWords, totalWords } = splitSpokenAndAction(trimmed);
  if (totalWords === 0) {
    return { profile: current, meta, shouldRefineWithAI: false };
  }

  // Analyze spoken/casual text primarily (fall back to full text only if pure *action*)
  const styleBasis = spokenText.length >= 2 ? spokenText : trimmed;
  const rawTokens = styleBasis
    .toLowerCase()
    .split(/[\s,.;:!?()[\]{}"“”~—–/]+/)
    .filter(Boolean);

  // Decay old weights smoothly before recording new signal
  const nextLangWeights = {
    en: Number((meta.langWeights.en * DECAY).toFixed(4)),
    id: Number((meta.langWeights.id * DECAY).toFixed(4)),
  };
  const nextPronounWeights = decayMap(meta.pronounWeights);
  const nextVocabWeights: Record<StyleVocabulary, number> = {
    slang: Number((meta.vocabWeights.slang * DECAY).toFixed(4)),
    casual: Number((meta.vocabWeights.casual * DECAY).toFixed(4)),
    formal: Number((meta.vocabWeights.formal * DECAY).toFixed(4)),
  };
  let nextAbbrevCounts = decayMap(meta.abbrevCounts);

  let turnEn = 0;
  let turnId = 0;
  let turnFormal = 0;
  let turnSlang = 0;

  for (const tok of rawTokens) {
    const clean = tok.replace(/[^a-z']/g, "");
    if (!clean) continue;
    const normalized = collapseStretchForMatch(clean);

    if (INDONESIAN_MARKERS.has(clean) || INDONESIAN_MARKERS.has(normalized)) turnId += 1;
    if (ENGLISH_MARKERS.has(clean) || ENGLISH_MARKERS.has(normalized)) turnEn += 1;
    if (FORMAL_MARKERS.has(clean)) turnFormal += 1;

    const entry = ABBREV_AND_SLANG[clean] ?? ABBREV_AND_SLANG[normalized];
    if (entry) {
      if (entry.isSlang) turnSlang += 1;
      if (entry.isAbbrev || entry.isSlang) {
        nextAbbrevCounts[entry.canonical] = Number(
          ((nextAbbrevCounts[entry.canonical] ?? 0) + 1).toFixed(4)
        );
      }
    }
  }

  if (turnEn > 0 || turnId > 0) {
    const total = turnEn + turnId;
    nextLangWeights.en = Number((nextLangWeights.en + turnEn / total).toFixed(4));
    nextLangWeights.id = Number((nextLangWeights.id + turnId / total).toFixed(4));
  }

  // Only inspect pronoun habits from spoken text (ignore scripted third-person narration)
  const spokenTokens = spokenText
    ? spokenText
        .toLowerCase()
        .split(/[\s,.;:!?()[\]{}"“”~—–/]+/)
        .filter(Boolean)
    : [];
  const turnPronoun = detectTurnPronouns(spokenTokens);
  if (turnPronoun) {
    nextPronounWeights[turnPronoun] = Number(
      ((nextPronounWeights[turnPronoun] ?? 0) + 1).toFixed(4)
    );
  }

  // Vocabulary classification
  const hasLowerStart = /^[a-z]/.test(styleBasis);
  if (turnSlang >= 1) {
    nextVocabWeights.slang = Number((nextVocabWeights.slang + 1).toFixed(4));
  } else if (turnFormal >= 2 || (turnFormal >= 1 && totalWords >= 8 && !hasLowerStart)) {
    nextVocabWeights.formal = Number((nextVocabWeights.formal + 1).toFixed(4));
  } else {
    nextVocabWeights.casual = Number((nextVocabWeights.casual + 1).toFixed(4));
  }

  // Typing style signals: casual typos/stretches/stuttering + punctuation intensity
  const letters = styleBasis.replace(/[^a-zA-Z]/g, "");
  const upperRatio =
    letters.length > 0 ? (letters.match(/[A-Z]/g)?.length ?? 0) / letters.length : 0;
  const hasHeavyCapsOrMarks =
    (letters.length >= 4 && upperRatio > 0.35) ||
    /\b[A-Z]{3,}\b/.test(styleBasis) ||
    /[?!]{2,}/.test(styleBasis);
  const hasVowelStretch = /([a-zA-Z])\1{2,}/.test(styleBasis);
  const hasStutterOrEllipsis =
    /\b[a-zA-Z]-[a-zA-Z]{2,}/.test(styleBasis) || /\.{2,}/.test(styleBasis);
  const hasCasualMissingApostrophe = /\b(im|dont|cant|wont|didnt|youre|thats|whats)\b/i.test(
    styleBasis
  );
  const hasExpressivePunct =
    hasVowelStretch || hasStutterOrEllipsis || /[!?~]/.test(styleBasis);
  const isDirectShort = totalWords <= 8 && !hasHeavyCapsOrMarks && !hasVowelStretch;

  const typoHits = Number(
    (
      meta.typoHits * DECAY +
      (hasVowelStretch || hasStutterOrEllipsis || hasCasualMissingApostrophe ? 1 : 0)
    ).toFixed(4)
  );
  const capsMarksHits = Number(
    (meta.capsMarksHits * DECAY + (hasHeavyCapsOrMarks ? 1 : 0)).toFixed(4)
  );
  const expressivePunctHits = Number(
    (meta.expressivePunctHits * DECAY + (hasExpressivePunct ? 1 : 0)).toFixed(4)
  );
  const directHits = Number(
    (meta.directHits * DECAY + (isDirectShort ? 1 : 0)).toFixed(4)
  );

  // Moving averages
  const sampleCount = current.sampleCount + 1;
  const avgWords = Number(
    (current.avgWords <= 0
      ? totalWords
      : current.avgWords * 0.72 + totalWords * 0.28
    ).toFixed(1)
  );
  const avgMessageLength: StyleAvgMessageLength =
    avgWords <= 10 ? "short" : avgWords >= 28 ? "long" : "medium";

  const turnActionRatio = totalWords > 0 ? actionWords / totalWords : 0;
  const actionRatioAvg = Number(
    (current.sampleCount === 0
      ? turnActionRatio
      : meta.actionRatioAvg * 0.72 + turnActionRatio * 0.28
    ).toFixed(3)
  );

  // Derive language (respect manual override)
  let language: StyleLanguage = meta.manualLanguage ?? current.language;
  if (!meta.manualLanguage) {
    const enW = nextLangWeights.en;
    const idW = nextLangWeights.id;
    const sumW = enW + idW;
    if (sumW < 0.2) language = "unknown";
    else if (enW / sumW >= 0.7) language = "english";
    else if (idW / sumW >= 0.7) language = "indonesian";
    else language = "mixed";
  }

  // Derive pronouns (respect manual override)
  let pronouns: StylePronouns = meta.manualPronouns ?? current.pronouns;
  if (!meta.manualPronouns) {
    const entries = Object.entries(nextPronounWeights).sort((a, b) => b[1] - a[1]);
    if (entries.length === 0) {
      pronouns = "unknown";
    } else if (
      entries.length >= 2 &&
      entries[1][1] >= entries[0][1] * 0.65 &&
      entries[0][0] !== "mixed"
    ) {
      pronouns = "mixed";
    } else {
      pronouns = entries[0][0] as StylePronouns;
    }
  }

  // Derive vocabulary
  const vocabEntries: Array<[StyleVocabulary, number]> = [
    ["slang", nextVocabWeights.slang],
    ["casual", nextVocabWeights.casual],
    ["formal", nextVocabWeights.formal],
  ];
  vocabEntries.sort((a, b) => b[1] - a[1]);
  const vocabulary: StyleVocabulary =
    vocabEntries[0][1] > 0 ? vocabEntries[0][0] : "casual";

  // Trim rolling abbreviation/slang map
  const sortedAbbrevs = Object.entries(nextAbbrevCounts)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 24);
  nextAbbrevCounts = Object.fromEntries(sortedAbbrevs);

  const commonAbbreviations = sortedAbbrevs
    .filter(([, score]) => score >= 0.6)
    .slice(0, MAX_ABBREVS)
    .map(([token]) => token);

  const punctuationStyle: StylePunctuationStyle =
    capsMarksHits >= HABIT_THRESHOLD
      ? "heavy_caps_or_marks"
      : expressivePunctHits >= HABIT_THRESHOLD
        ? "expressive"
        : "minimal";

  const hasCasualTypos = typoHits >= HABIT_THRESHOLD;
  const usesAbbreviations = commonAbbreviations.length > 0;

  const roleplayStyle: StyleRoleplayStyle =
    actionRatioAvg < 0.12
      ? "dialogue_only"
      : actionRatioAvg > 0.55
        ? "narration_heavy"
        : "mixed";

  const conversationStyle: StyleConversationStyle =
    punctuationStyle === "heavy_caps_or_marks" ||
    punctuationStyle === "expressive" ||
    hasCasualTypos
      ? "expressive"
      : directHits >= HABIT_THRESHOLD && avgMessageLength === "short"
        ? "direct"
        : "calm";

  const nextProfile: UserStyleProfile = saveUserStyleProfile(
    {
      ...current,
      language,
      pronouns,
      vocabulary,
      typingStyle: {
        usesAbbreviations,
        commonAbbreviations,
        hasCasualTypos,
        punctuationStyle,
      },
      avgMessageLength,
      avgWords,
      conversationStyle,
      roleplayStyle,
      adaptationConfidence: computeConfidence(sampleCount),
      sampleCount,
      lastUpdated: new Date().toISOString(),
    },
    accountKey
  );

  const nextMeta: StyleAnalyzerMeta = {
    ...meta,
    langWeights: nextLangWeights,
    pronounWeights: nextPronounWeights,
    vocabWeights: nextVocabWeights,
    abbrevCounts: nextAbbrevCounts,
    typoHits,
    capsMarksHits,
    expressivePunctHits,
    directHits,
    actionRatioAvg,
  };
  saveUserStyleMeta(nextMeta, accountKey);

  const shouldRefineWithAI =
    sampleCount >= AI_REFINE_INTERVAL &&
    sampleCount - nextMeta.lastAiRefineCount >= AI_REFINE_INTERVAL;

  return { profile: nextProfile, meta: nextMeta, shouldRefineWithAI };
}

export function applyUserStyleOverrides(
  patch: Partial<{
    language: StyleLanguage;
    pronouns: StylePronouns | "auto";
    preferredResponseLength: ResponseLength;
    userEnabled: boolean;
  }>,
  accountKey?: string | null
): UserStyleProfile {
  const current = loadUserStyleProfile(accountKey);
  const meta = loadUserStyleMeta(accountKey);

  if (patch.language !== undefined) {
    if (patch.language === "unknown") delete meta.manualLanguage;
    else meta.manualLanguage = patch.language;
  }
  if (patch.pronouns !== undefined) {
    if (patch.pronouns === "auto" || patch.pronouns === "unknown") {
      delete meta.manualPronouns;
    } else {
      meta.manualPronouns = patch.pronouns;
    }
  }
  saveUserStyleMeta(meta, accountKey);

  return saveUserStyleProfile(
    {
      ...current,
      ...(patch.language !== undefined ? { language: patch.language } : {}),
      ...(patch.pronouns !== undefined && patch.pronouns !== "auto"
        ? { pronouns: patch.pronouns }
        : {}),
      ...(patch.preferredResponseLength !== undefined
        ? { preferredResponseLength: patch.preferredResponseLength }
        : {}),
      ...(patch.userEnabled !== undefined ? { userEnabled: patch.userEnabled } : {}),
    },
    accountKey
  );
}

/**
 * Optional lightweight background AI refinement called every ~8 user messages.
 * Sends ephemeral short user samples (never stored in the profile) and silently
 * skips on 429, timeout, or network error so chat never blocks.
 */
export async function refineUserStyleWithAI(opts: {
  accountKey?: string | null;
  profile: UserStyleProfile;
  recentUserMessages: string[];
  headers: Record<string, string>;
}): Promise<UserStyleProfile | null> {
  if (!opts.profile.userEnabled || opts.profile.sampleCount < AI_REFINE_INTERVAL) {
    return null;
  }

  const samples = opts.recentUserMessages
    .map((m) => m.trim().slice(0, 160))
    .filter(Boolean)
    .slice(-8);
  if (samples.length < 4) return null;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);

  try {
    const res = await fetch("/api/style-profile", {
      method: "POST",
      headers: opts.headers,
      body: JSON.stringify({ samples }),
      signal: controller.signal,
    });
    if (!res.ok) return null;

    const data = (await res.json()) as {
      ok?: boolean;
      refinement?: Partial<
        Pick<
          UserStyleProfile,
          "language" | "vocabulary" | "conversationStyle" | "roleplayStyle"
        >
      >;
    };
    if (!data.ok || !data.refinement) return null;

    const latest = loadUserStyleProfile(opts.accountKey);
    const meta = loadUserStyleMeta(opts.accountKey);
    if (!latest.userEnabled) return null;

    meta.lastAiRefineCount = latest.sampleCount;
    saveUserStyleMeta(meta, opts.accountKey);

    const ref = data.refinement;
    return saveUserStyleProfile(
      {
        ...latest,
        ...(!meta.manualLanguage && latest.language === "unknown" && ref.language
          ? { language: ref.language }
          : {}),
        ...(ref.vocabulary ? { vocabulary: ref.vocabulary } : {}),
        ...(ref.conversationStyle ? { conversationStyle: ref.conversationStyle } : {}),
        ...(ref.roleplayStyle ? { roleplayStyle: ref.roleplayStyle } : {}),
      },
      opts.accountKey
    );
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}
