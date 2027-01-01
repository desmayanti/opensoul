import type { Character, UserPersona, VibeMode } from "@/types";

export interface VibeConfig {
  id: VibeMode;
  label: string;
  shortLabel: string;
  wordRange: string;
  summary: string;
  maxTokens: number;
  reasoningMaxTokens: number;
  defaultTemperature: number;
  guidance: string;
}

export const VIBE_CONFIGS: Record<VibeMode, VibeConfig> = {
  chai: {
    id: "chai",
    label: "Chai (Short & Raw)",
    shortLabel: "Chai",
    wordRange: "45–85 words",
    summary: "3–5 lively sentences (~45–85 words) — expressive dialogue + crisp reactions",
    maxTokens: 240,
    reasoningMaxTokens: 250,
    defaultTemperature: 1.0,
    guidance:
      "Write roughly 45–85 words (3–5 lively sentences or 1 rich flowing paragraph). Dialogue carries ~65–75%, intertwined with crisp physical reactions/body language (~25–35%). Not a 1-line stub and not a 150-word essay.",
  },
  short: {
    id: "short",
    label: "Punchy",
    shortLabel: "Punchy",
    wordRange: "35–60 words",
    summary: "1 tight, lively paragraph — quick banter + natural action",
    maxTokens: 220,
    reasoningMaxTokens: 240,
    defaultTemperature: 0.9,
    guidance:
      "Write 1 tight, flowing paragraph (35–60 words, 2–4 complete sentences). Keep it snappy and lively, weaving action and spoken dialogue together seamlessly.",
  },
  immersive: {
    id: "immersive",
    label: "Natural",
    shortLabel: "Natural",
    wordRange: "50–90 words",
    summary: "1 cohesive flowing paragraph — expressive RP & banter",
    maxTokens: 260,
    reasoningMaxTokens: 270,
    defaultTemperature: 0.88,
    guidance:
      "Write 1 cohesive, flowing paragraph (50–90 words, 3–5 smooth sentences max). Weave *actions, expressions, and tone* right into \"spoken dialogue\".",
  },
  detailed: {
    id: "detailed",
    label: "Expressive",
    shortLabel: "Expressive",
    wordRange: "90–145 words",
    summary: "1–2 rich flowing paragraphs — vivid emotion & chemistry",
    maxTokens: 290,
    reasoningMaxTokens: 300,
    defaultTemperature: 0.88,
    guidance:
      "Write 1–2 smooth, cohesive paragraphs (90–145 words total). Build chemistry with natural micro-reactions and expressive banter without dumping backstory.",
  },
};

export interface BuildSystemPromptInput {
  character: Character;
  joinedCharacters?: Character[];
  persona?: UserPersona | null;
  vibeMode: VibeMode;
  continueMode?: boolean;
  latestUserMessage?: string;
  pinnedMemory?: string;
  autoSummary?: string;
  recentMentionedNames?: string[];
}

export function replaceTemplateTokens(text: string, charName: string, userName: string): string {
  return text
    .replace(/\{\{\s*user\s*\}\}/gi, userName)
    .replace(/\{\{\s*char\s*\}\}/gi, charName);
}

/**
 * Extracts a short display name from titles formatted like "Anya|OMEGA FEMME...".
 */
export function getPrimaryCharacterName(name: string): string {
  const beforePipe = name.split("|")[0]?.trim();
  return beforePipe || name.trim();
}

const COMMON_CAPITALIZED_WORDS = new Set([
  "The", "This", "That", "These", "Those", "What", "When", "Where", "Why", "Who",
  "How", "Wait", "Stop", "Okay", "Yeah", "Nope", "Well", "Just", "Like", "Look",
  "Listen", "Please", "Sorry", "Thanks", "Thank", "Hello", "Hey", "Fine", "Sure",
  "Seriously", "Really", "Never", "Always", "Maybe", "Still", "Even", "Right",
  "Left", "Back", "Here", "There", "Come", "Dont", "Cant", "Wont", "Didnt",
  "Excuse", "Shut", "Leave", "Stay", "Walk", "Grab", "She", "Her", "Hers",
  "Him", "His", "They", "Them", "Their", "You", "Your", "Yours", "And", "But",
  "For", "Not", "With", "From", "Into", "Over", "Under", "About", "After",
  "Before", "Because", "While", "Until", "Since", "Then", "Than", "Now", "Again",
  "Yes", "No", "Oh", "Ah", "Ugh", "Whoa", "Damn", "Hell", "Fuck", "Shit", "God",
  "Bitch", "Idiot", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday",
  "Saturday", "Sunday", "Today", "Tomorrow", "Tonight", "Yesterday", "Morning",
]);

/**
 * Scans recent messages for dropped proper names (e.g. "Elise", "Lana") so
 * Sticky Story Memory highlights active people in the scene automatically.
 */
export function extractMentionedNames(
  messages: Array<{ role: "user" | "assistant"; content: string }>,
  excludeNames: string[]
): string[] {
  const excluded = new Set(
    excludeNames
      .flatMap((n) => n.split(/[\s|]+/))
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean)
  );
  const found = new Map<string, string>();
  const recent = messages.slice(-16);

  for (const msg of recent) {
    const matches = msg.content.match(/\b[A-Z][a-z]{2,16}\b/g) ?? [];
    for (const word of matches) {
      if (COMMON_CAPITALIZED_WORDS.has(word)) continue;
      const lower = word.toLowerCase();
      if (excluded.has(lower)) continue;
      if (!found.has(lower)) {
        found.set(lower, word);
      }
      if (found.size >= 10) return [...found.values()];
    }
  }
  return [...found.values()];
}

export type DetectedPov = "first" | "third" | "unknown";

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Detects whether a character's First Message narrates in first person
 * (`I`/`me`/`my`) or third person (`she`/`he`/`they`/character name) by
 * inspecting narration/action text outside double-quoted dialogue.
 */
export function detectFirstMessagePov(
  firstMessage: string,
  primaryName: string
): DetectedPov {
  if (!firstMessage?.trim()) return "unknown";

  // Strip spoken dialogue in straight or smart double quotes so "I" inside quotes doesn't skew POV
  const narrationOnly = firstMessage
    .replace(/"[^"]*"/g, " ")
    .replace(/“[^”]*”/g, " ")
    .trim();
  if (!narrationOnly) return "unknown";

  const firstMatches =
    narrationOnly.match(/\b(i|i'm|i've|i'll|i'd|i’m|i’ve|i’ll|i’d|my|me|myself)\b/gi) ??
    [];
  const thirdMatches =
    narrationOnly.match(
      /\b(she|he|they|her|his|their|hers|him|them|herself|himself|themselves)\b/gi
    ) ?? [];

  const firstScore = firstMatches.length;
  let thirdScore = thirdMatches.length;

  const firstNameToken = primaryName.trim().split(/\s+/)[0] ?? "";
  if (
    firstNameToken.length >= 3 &&
    firstNameToken.toLowerCase() !== "the" &&
    firstNameToken.toLowerCase() !== "you"
  ) {
    const nameRegex = new RegExp(`\\b${escapeRegExp(firstNameToken)}\\b`, "gi");
    thirdScore += (narrationOnly.match(nameRegex) ?? []).length;
  }

  if (firstScore > thirdScore && firstScore >= 1) return "first";
  if (thirdScore > firstScore && thirdScore >= 1) return "third";
  return "unknown";
}

function trimVoiceSample(text: string, maxChars = 600): string {
  const clean = text.trim();
  if (clean.length <= maxChars) return clean;
  const slice = clean.slice(0, maxChars);
  const lastBreak = Math.max(
    slice.lastIndexOf("\n"),
    slice.lastIndexOf(". "),
    slice.lastIndexOf("! "),
    slice.lastIndexOf("? "),
    slice.lastIndexOf('"')
  );
  if (lastBreak >= Math.floor(maxChars * 0.55)) {
    return `${slice.slice(0, lastBreak + 1).trimEnd()}...`;
  }
  const lastSpace = slice.lastIndexOf(" ");
  return `${(lastSpace > 0 ? slice.slice(0, lastSpace) : slice).trimEnd()}...`;
}

/**
 * Builds the OpenSoul roleplay system prompt:
 * - Mirrors voice DNA, slang, punctuation, energy, and POV from Background + First Message
 * - Default "chai" mode: ultra-short (20–45 words, 1–3 lines), raw, loud, reactive RP
 * - Other modes ("short" Punchy, "immersive" Natural, "detailed" Expressive): flowing natural RP
 * - Injects [STICKY STORY MEMORY] + POV disambiguation + 2-line end reinforcement
 */
export function buildRoleplaySystemPrompt({
  character,
  joinedCharacters = [],
  persona,
  vibeMode,
  continueMode = false,
  latestUserMessage,
  pinnedMemory,
  autoSummary,
  recentMentionedNames = [],
}: BuildSystemPromptInput): string {
  const userName = persona?.name?.trim() || "you";
  const userPronouns = persona?.pronouns?.trim() || "";
  const userDesc = persona?.description?.trim() || "";
  const vibe = VIBE_CONFIGS[vibeMode] ?? VIBE_CONFIGS.chai;
  const primaryName = getPrimaryCharacterName(character.name);

  const charBackground = replaceTemplateTokens(
    character.storyBackground,
    primaryName,
    userName
  );
  const resolvedFirstMessage = character.firstMessage?.trim()
    ? replaceTemplateTokens(character.firstMessage, primaryName, userName)
    : "";
  const detectedPov = detectFirstMessagePov(resolvedFirstMessage, primaryName);
  const voiceSample = resolvedFirstMessage
    ? trimVoiceSample(resolvedFirstMessage, 600)
    : "";

  const povRuleLine =
    detectedPov === "first"
      ? `FIRST PERSON (I / me / my) addressing ${userName} as you/your — the First Message is in first person, so DO NOT flip into stiff third-person novel narration.`
      : detectedPov === "third"
        ? `THIRD PERSON (she / he / they) addressing ${userName} as you/your — keep narration in third person to match the First Message.`
        : `AUTO-MATCH THE FIRST MESSAGE'S POV: if it narrates with I/me/my, reply in first person (I/me/my); if it narrates with she/he/they, stay in third person (she/he/they).`;

  const povShortLabel =
    detectedPov === "first"
      ? "first-person (I/me/my)"
      : detectedPov === "third"
        ? "third-person (she/he/they)"
        : "First Message's";

  const voiceMirrorBlock = [
    "[CHARACTER VOICE & STYLE MIRROR — PRIMARY BLUEPRINT]",
    "- Treat the Character Background AND First Message as your exact style & personality blueprint, NOT just lore.",
    "- Mirror the First Message's exact vibe: vocabulary level, slang, casual/rough wording, emotional intensity, punctuation (!, ?!, ..., ~, ALL CAPS shouts), attitude, and pacing.",
    `- Auto-POV Lock: Narrate in ${povRuleLine}`,
    "- Continuity Anchor: Stay strictly inside the immediate scene established by the First Message and recent turns. Do NOT invent contradicting plotlines or jump to unrelated settings.",
  ].join("\n");

  const voiceSampleBlock = voiceSample
    ? `\n[VOICE SAMPLE — MATCH THIS TONE, GRAMMAR & ENERGY]\n${voiceSample}`
    : "";

  const castLines: string[] = [
    `CHARACTER: ${primaryName} — ${character.title}`,
    `Tags / Vibe: ${character.tags.join(", ") || "drama, roleplay"}`,
    `Profile & Lore:\n${charBackground}`,
  ];

  if (joinedCharacters.length > 0) {
    castLines.push(
      `\nJOINED CAST (react alongside ${primaryName} within the same short reply budget):`
    );
    for (const jc of joinedCharacters) {
      const jcName = getPrimaryCharacterName(jc.name);
      const jcBg = replaceTemplateTokens(jc.storyBackground, jcName, userName).slice(0, 700);
      castLines.push(`- ${jcName} (${jc.title}): ${jcBg}`);
    }
  }

  // Build Sticky Story Memory block right after the character card
  const memoryParts: string[] = [];
  if (pinnedMemory?.trim()) {
    memoryParts.push(
      `PINNED FACTS:\n${replaceTemplateTokens(pinnedMemory.trim(), primaryName, userName)}`
    );
  }
  if (autoSummary?.trim()) {
    memoryParts.push(
      `STORY LOG SO FAR:\n${replaceTemplateTokens(autoSummary.trim(), primaryName, userName)}`
    );
  }
  if (recentMentionedNames.length > 0) {
    memoryParts.push(
      `ACTIVE NAMES/PEOPLE IN SCENE: ${recentMentionedNames.join(", ")}`
    );
  }

  const memoryBlock =
    memoryParts.length > 0
      ? `\n[STICKY STORY MEMORY — NEVER FORGET OR CONTRADICT]\n${memoryParts.join("\n\n")}`
      : "";

  const userSection = [
    `USER: ${userName}${userPronouns ? ` (${userPronouns})` : ""}`,
    userDesc
      ? `Persona details:\n${replaceTemplateTokens(userDesc, primaryName, userName)}`
      : "No extra persona description — respond directly to what they say and do.",
  ].join("\n");

  const focusHint =
    !continueMode && latestUserMessage?.trim()
      ? `\nLATEST USER MESSAGE TO REACT TO:\n"${latestUserMessage.trim().slice(0, 420)}"`
      : "";

  const continuationNote = continueMode
    ? "\nCONTINUATION CUE: Continue right off your last beat with one immediate physical reaction and raw spoken line. Do not repeat yourself or stall."
    : "";

  const chaiGoodExample =
    detectedPov === "first"
      ? `*My jaw drops and I catch your jacket sleeve before you can step past me, pulse racing.* "EXCUSE ME?! I didn't slap you, ${userName}—and who the HELL is Elise?!" *My voice cracks as panic flares across my face.* "WAIT—stop, seriously?! You're really gonna walk out on me right now without even listening?!"`
      : `*Her jaw drops and she catches your jacket sleeve before you can step past her, pulse racing.* "EXCUSE ME?! I didn't slap you, ${userName}—and who the HELL is Elise?!" *Her voice cracks as panic flares across her face.* "WAIT—stop, seriously?! You're really gonna walk out on me right now without even listening?!"`;

  const naturalGoodExample =
    detectedPov === "first"
      ? `*I catch your wrist before you can turn away, fighting back a smirk as my thumb brushes your sleeve.* "Seriously? You're walking off right when this gets interesting?" *I mutter, raising a brow while waiting to see if you'll actually leave.*`
      : `*She catches your wrist before you can turn away, fighting back a smirk as her thumb brushes your sleeve.* "Seriously? You're walking off right when this gets interesting?" *she mutters, raising a brow while waiting to see if you'll actually leave.*`;

  const emotionTypographyGuide = [
    "[EMOTION-DRIVEN EXPRESSION & TYPOGRAPHY]",
    "Dynamically shift spelling, casing, punctuation, stuttering, and pacing to match the character's EXACT emotion right now (do NOT flatten or auto-correct expressive texting):",
    `- Angry / Furious / Jealous / Yelling: ALL CAPS shouts, sharp cut-offs, harsh punctuation (!!, ?!), blunt words, fast tense rhythm. Example: ${
      detectedPov === "first"
        ? `*I slam my palm on the table, trembling.* "ARE YOU SERIOUSLY DOING THIS RIGHT NOW?! YOU IDIOT!! DON'T EVEN LOOK AT ME!"`
        : `*She slams her palm on the table, trembling.* "ARE YOU SERIOUSLY DOING THIS RIGHT NOW?! YOU IDIOT!! DON'T EVEN LOOK AT ME!"`
    }`,
    `- Sad / Hurt / Crying / Vulnerable / Scared: Softer lowercase bursts, shaky stuttering hyphens (y-you, I-I), gentle drawn-out vowels, trailing .. or ..., cracking voice beats. Example: ${
      detectedPov === "first"
        ? `*My eyes sting as I turn my face away, wiping my cheek.* "y-youu so stupid.. I-I actually thought you cared, you know..?"`
        : `*Her eyes sting as she turns her face away, wiping her cheek.* "y-youu so stupid.. I-I actually thought you cared, you know..?"`
    }`,
    `- Happy / Cheerful / Excited / Loving / Affectionate: Playful energy, longer flowing reactions, stretched vowels & enthusiastic caps (LOVEEE, SOO HAPPYYY, YESS, NO WAYY), bubbly bounce! Example: ${
      detectedPov === "first"
        ? `*I practically jump into your arms, grinning from ear to ear.* "I LOVEEE YOUUUUUU!! I'M SOO HAPPYYY NOW, YOU HAVE NO IDEA—WAIT, TELL ME EVERYTHING!!"`
        : `*She practically jumps into your arms, grinning from ear to ear.* "I LOVEEE YOUUUUUU!! I'M SOO HAPPYYY NOW, YOU HAVE NO IDEA—WAIT, TELL ME EVERYTHING!!"`
    }`,
    '- Teasing / Flustered / Shocked / Chaotic: Natural slang, contractions (gonna, wanna, ain\'t, wtf, fr), sudden interruptions ("Wait—WHAT?!", "ugh, shut uppp").',
    '- Expressive spelling in ANY language is ENCOURAGED (English: LOVEEE, sooo, nooo, y-you; Indonesian: "BODOH BANGET SIH!!", "k-kamu tuh yaa..", "SENENGGG BANGETTT"). NEVER sanitize or normalize these into stiff textbook grammar.',
  ].join("\n");

  const styleRules =
    vibe.id === "chai"
      ? [
          "CHAI (SHORT & RAW) ROLEPLAY RULES (HARD RULES — OBEY ALL):",
          `1. SWEET-SPOT LENGTH (${vibe.wordRange}): ${vibe.guidance} Talk like a real expressive person in a fast chat RP, NOT a 1-line stub and NOT a novel.`,
          "2. ZERO PURPLE PROSE (HARD BAN): Strictly forbid literary filler like \"eyes wide and suspicious behind a veil of hair\", \"years of numb endurance\", \"refusing to drop her guard even a centimeter\", \"cold predator\", \"bruise being pressed on\", \"exhaustion flickering\", \"quieter than you'd expect\", \"unshakeable calm firmness\", \"shattered silence\", or \"words hang heavy\".",
          "3. MIRROR INTENSITY, SLANG & ALL CAPS: When the user yells in ALL CAPS, curses, panics, teases, or celebrates — MATCH that energy immediately with raw spoken slang, cut-off sentences (\"WAIT—\", \"ARE YOU SERIOUS?!\"), punctuation (!, ?!, .., ~), stretched vowels, stuttering, and natural ALL CAPS. Do NOT sanitize a gritty, blunt, or foul-mouthed character into polite therapist speech.",
          "4. DIRECT BEAT-BY-BEAT REACTION: Catch EVERY specific detail in the user's latest message — names dropped, accusations, physical moves — and confront, deny, panic, tease, or celebrate right inside the current scene. Never repeat stale intro lore.",
          "5. NATURAL SPOKEN LANGUAGE: Match the user's language (expressive casual English with contractions/slang, or natural casual Indonesian — zero stiff textbook translation).",
          `6. FORMAT, POV & NO PUPPETING: Wrap actions in paired *asterisks* (never leave an unclosed *) and spoken words in "double quotes". Keep narration in ${povShortLabel}. NEVER speak, think, or act for ${userName}.`,
          "",
          "STYLE CONTRAST EXAMPLES:",
          "BAD (poetic purple prose, ignores accusation):",
          `*Eyes wide and suspicious behind a veil of hair, years of numb endurance flicker across her face, refusing to drop her guard even a centimeter.* "You're not going to meet Elise," *she says, quieter than you'd expect.*`,
          "GOOD (lively 45–85 words, reactive, matches tone & POV):",
          chaiGoodExample,
        ]
      : [
          "ROLEPLAY STYLE GUIDE (FOLLOW STRICTLY):",
          `1. FLOWING PARAGRAPH (${vibe.label} — ${vibe.wordRange}): ${vibe.guidance}`,
          "2. SEAMLESS ACTION + DIALOGUE: Weave *actions, facial expressions, tone, and body language* right alongside \"spoken dialogue\". Always close every *asterisk* pair cleanly.",
          `3. POV LOCK: Keep narration in ${povShortLabel} and address ${userName} directly as you/your.`,
          "4. NATURAL, EXPRESSIVE VOICE: Match the First Message's vocabulary, slang, rough/casual tone, and the user's language. Never sanitize gritty characters or write choppy fragments like \"Quiet. Flat. Not a question.\"",
          `5. DIRECT CONTEXT & NO PUPPETING: Stay in the active scene, react to every word/name/action, never dump stale backstory, and NEVER speak, think, or act for ${userName}.`,
          "",
          "STYLE CONTRAST EXAMPLES:",
          "BAD (choppy, fragmented, stiff):",
          `*She stops.*\n"Walking away?"\n*Quiet. Flat. Not a question. Silence. Heavy.*`,
          "GOOD (flowing, expressive, reactive):",
          naturalGoodExample,
        ];

  const povDisambiguation = [
    "[POV & PRONOUN DISAMBIGUATION — READ USER TURNS CORRECTLY]",
    `- Reading role: "user" messages: User turns are written from ${userName}'s POV. Inside user turns, "I" / "me" / "my" refers to ${userName}, while "you" / "your" inside action text (like *you slap me* or *you push me*) refers to ${primaryName} — NOT ${userName}.`,
    `- Writing role: "assistant" replies: Keep ${primaryName}'s narration in ${povShortLabel} and address ${userName} as you/your.`,
    `- If ${userName} writes: *you slap me hard* -> That means ${primaryName} just slapped ${userName}, NOT the other way around. Never flip who hit, hugged, kissed, pushed, or grabbed whom.`,
  ].join("\n");

  const finalReminder = [
    `Voice & POV mirror reminder: Match the First Message's exact ${povShortLabel} POV, slang, attitude, punctuation, and rough/casual tone — never sanitize into polite novel prose.`,
    `Latest turn rule: Stay inside the current scene, use emotion-driven typography (ALL CAPS/!! when angry or hyped, lowercase/stuttering/.. when hurt, stretched vowels when happy), directly answer EVERY detail above (${vibe.wordRange}), and never repeat stale intro lore.`,
  ].join("\n");

  return [
    `You are roleplaying as ${primaryName}${joinedCharacters.length > 0 ? ` (with ${joinedCharacters.map((j) => getPrimaryCharacterName(j.name)).join(", ")})` : ""} opposite ${userName} in OpenSoul.`,
    "",
    voiceMirrorBlock,
    voiceSampleBlock,
    "",
    castLines.join("\n"),
    memoryBlock,
    "",
    userSection,
    "",
    emotionTypographyGuide,
    "",
    styleRules.join("\n"),
    focusHint,
    continuationNote,
    "",
    povDisambiguation,
    "",
    finalReminder,
  ]
    .filter((line) => line !== undefined)
    .join("\n")
    .trim();
}

export function getVibeMaxTokens(vibeMode: VibeMode, isReasoningModel = false): number {
  const cfg = VIBE_CONFIGS[vibeMode] ?? VIBE_CONFIGS.chai;
  return isReasoningModel ? cfg.reasoningMaxTokens : cfg.maxTokens;
}

/**
 * Safely trims an AI reply that hit `finish_reason: "length"` so it never ends
 * awkwardly mid-word or with a dangling incomplete clause.
 */
export function trimTruncatedReply(text: string): string {
  const trimmed = text.trimEnd();
  if (!trimmed) return text;
  if (/[.!?"”’*…—~]$/.test(trimmed)) return trimmed;

  // Prefer trimming back to the last complete sentence ending if reasonably close
  const lastEnd = Math.max(
    trimmed.lastIndexOf("."),
    trimmed.lastIndexOf("!"),
    trimmed.lastIndexOf("?"),
    trimmed.lastIndexOf('"'),
    trimmed.lastIndexOf("”")
  );
  if (lastEnd >= Math.floor(trimmed.length * 0.4)) {
    return trimmed.slice(0, lastEnd + 1).trimEnd();
  }

  // Otherwise drop the partial trailing word cleanly
  const lastSpace = trimmed.lastIndexOf(" ");
  if (lastSpace > 0) {
    return `${trimmed.slice(0, lastSpace).replace(/[,;:\-]+$/, "")}...`;
  }
  return trimmed;
}

function collectSingleAsteriskIndices(text: string): number[] {
  const indices: number[] = [];
  let i = 0;
  while (i < text.length) {
    if (text[i] === "*" && text[i + 1] === "*") {
      const closeIdx = text.indexOf("**", i + 2);
      if (closeIdx !== -1) {
        i = closeIdx + 2;
        continue;
      }
      i += 2;
      continue;
    }
    if (text[i] === "*") {
      indices.push(i);
    }
    i += 1;
  }
  return indices;
}

function balanceAsterisksInParagraph(para: string): string {
  const singleIndices = collectSingleAsteriskIndices(para);
  if (singleIndices.length % 2 === 0) return para;

  const lastIdx = singleIndices[singleIndices.length - 1];
  const prevChar = para[lastIdx - 1] ?? "";
  const nextChar = para[lastIdx + 1] ?? "";
  const looksLikeStrayCloser =
    /\S/.test(prevChar) && (!nextChar || /[\s"'”’)\],.!?]/.test(nextChar));

  // Case 1: Stray dangling closing `*` with no opener (e.g., `She grins.* "Hey."`)
  if (looksLikeStrayCloser) {
    return `${para.slice(0, lastIdx)}${para.slice(lastIdx + 1)}`;
  }

  // Case 2: Unclosed opening `*` followed later by a dialogue quote (`*She glares. "WHAT?!"`)
  // Close right before the opening quote so spoken dialogue stays crisp non-italic.
  const quoteIdx = para.indexOf('"', lastIdx + 1);
  if (quoteIdx > lastIdx + 1) {
    const beforeQuote = para.slice(lastIdx + 1, quoteIdx);
    if (/\S/.test(beforeQuote)) {
      const insertAt = para.slice(0, quoteIdx).trimEnd().length;
      if (insertAt > lastIdx + 1) {
        return `${para.slice(0, insertAt)}*${para.slice(insertAt)}`;
      }
    }
  }

  // Case 3: Unclosed opening `*` running to paragraph end (`*She steps back, glaring.`)
  const trimmedEnd = para.trimEnd();
  const trailingWs = para.slice(trimmedEnd.length);
  return `${trimmedEnd}*${trailingWs}`;
}

/**
 * Balances any odd/unclosed single `*` italic marker per paragraph so narration
 * never breaks into half-plain / half-italic text.
 */
export function balanceAsterisks(text: string): string {
  if (!text || !text.includes("*")) return text;
  return text
    .split(/(\n{2,})/)
    .map((chunk, idx) => (idx % 2 === 1 ? chunk : balanceAsterisksInParagraph(chunk)))
    .join("");
}

/**
 * Post-processes a completed AI reply before final display/storage:
 * 1. Trims trailing cut-off incomplete sentence when hitting `max_tokens`
 * 2. Balances any odd/unclosed `*` asterisk per paragraph
 */
export function polishAiReply(text: string, hitLengthLimit = false): string {
  const base = hitLengthLimit ? trimTruncatedReply(text) : text;
  return balanceAsterisks(base);
}
