import type {
  ActiveSceneState,
  AutonomousCharacterState,
  Character,
  CharacterMemoryRecord,
  ChatActionMode,
  ResponseLength,
  RetrievedMemoryBundle,
  UserPersona,
  UserStyleProfile,
  VibeMode,
} from "@/types";
import { formatActiveScenePromptBlock } from "@/lib/contextEngine";
import { buildAutonomousPromptBlock } from "@/lib/autonomyEngine";

export interface ResponseLengthPreset {
  id: ResponseLength;
  label: string;
  shortWordHint: string;
  wordRange: string;
  summary: string;
  maxTokens: number;
  temperature: number;
  topP: number;
  frequencyPenalty: number;
  presencePenalty: number;
  guidance: string;
}

export const RESPONSE_LENGTH_PRESETS: Record<ResponseLength, ResponseLengthPreset> = {
  short: {
    id: "short",
    label: "Short",
    shortWordHint: "25–45w",
    wordRange: "25–45 words",
    summary: "Dialogue-heavy, snappy, punchy replies",
    maxTokens: 140,
    temperature: 0.9,
    topP: 0.9,
    frequencyPenalty: 0.25,
    presencePenalty: 0.15,
    guidance:
      "Keep replies snappy and dialogue-heavy (25–45 words, 2–3 tight lines). Actions stay brief and instant.",
  },
  balanced: {
    id: "balanced",
    label: "Balanced",
    shortWordHint: "40–65w",
    wordRange: "40–65 words",
    summary: "Recommended (SeaSoul target) — crisp action + natural dialogue",
    maxTokens: 210,
    temperature: 0.88,
    topP: 0.9,
    frequencyPenalty: 0.25,
    presencePenalty: 0.15,
    guidance:
      "Write 40–65 words (3–4 lively sentences / 1 cohesive paragraph). Balance crisp actions (~30%) with natural spoken dialogue (~70%) — clean SeaSoul pacing without essays.",
  },
  detailed: {
    id: "detailed",
    label: "Detailed",
    shortWordHint: "85–130w",
    wordRange: "85–130 words",
    summary: "Richer scene beats & emotional nuance",
    maxTokens: 340,
    temperature: 0.85,
    topP: 0.9,
    frequencyPenalty: 0.25,
    presencePenalty: 0.15,
    guidance:
      "Write 85–130 words (1–2 smooth paragraphs). Build richer scene beats, atmosphere, and emotional nuance while staying reactive and never dumping stale lore.",
  },
};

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
  responseLength?: ResponseLength;
  userStyleProfile?: UserStyleProfile | null;
  userPersistentFacts?: string[];
  characterMemory?: CharacterMemoryRecord | null;
  retrievedMemories?: RetrievedMemoryBundle | null;
  activeScene?: ActiveSceneState | null;
  autonomousState?: AutonomousCharacterState | null;
  actionMode?: ChatActionMode;
  isSleepTurn?: boolean;
  timeSkipTarget?: string;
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
 * Extracts a short display name from titles formatted like "Name|TAGLINE...".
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
 * Scans recent messages for dropped proper names so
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

export function buildAdaptiveStyleBlock(
  styleProfile: UserStyleProfile | null | undefined,
  primaryName: string,
  userPersistentFacts: string[] = []
): string {
  const sections: string[] = [];

  if (styleProfile && styleProfile.userEnabled && styleProfile.sampleCount > 0) {
    const typing = styleProfile.typingStyle;
    const abbrevs = (typing?.commonAbbreviations ?? []).slice(0, 10);
    const typingBits: string[] = [`punctuation=${typing?.punctuationStyle ?? "minimal"}`];
    if (typing?.usesAbbreviations && abbrevs.length > 0) {
      typingBits.push(`abbrevs(${abbrevs.join(", ")})`);
    }
    if (typing?.hasCasualTypos) typingBits.push("casual typos/vowel stretching/stuttering");

    sections.push(
      "[ADAPTIVE USER STYLE PROFILE — INVISIBLE TUNING, NEVER ANNOUNCE]",
      `- Language tendency: ${styleProfile.language} | Pronoun vibe: ${styleProfile.pronouns} | Vocabulary: ${styleProfile.vocabulary}`,
      `- Typing style: ${typingBits.join(" · ")}`,
      `- Message length: ${styleProfile.avgMessageLength}${styleProfile.avgWords > 0 ? ` (~${Math.round(styleProfile.avgWords)} words)` : ""} | Conversation: ${styleProfile.conversationStyle} | RP style: ${styleProfile.roleplayStyle.replace(/_/g, " ")}`,
      `- Invisibility rule: Adapt naturally from turn 1 to match language, rhythm, formality, and slang receptiveness. Do NOT copy sentences mechanically, do NOT force slang the user doesn't use, do NOT ask the user to teach preferences, and NEVER announce that you are learning or analyzing.`,
      `- Identity Preservation Rule: Adapting to the user's rhythm MUST NEVER flatten ${primaryName} into a clone of other characters — ${primaryName}'s own personality, speakingStyle, and exampleDialogues always govern their unique voice.`
    );
  }

  if (userPersistentFacts.length > 0) {
    sections.push(
      `[USER PERSISTENT FACTS]\n${userPersistentFacts.map((f) => `- ${f}`).join("\n")}`
    );
  }

  return sections.join("\n");
}

function buildRetrievedMemoryBlock(
  bundle: RetrievedMemoryBundle | null | undefined,
  primaryName: string,
  userName: string
): string {
  if (!bundle) return "";
  const relItems = bundle.items.filter((i) => i.layer === "relationship");
  const storyItems = bundle.items.filter((i) => i.layer === "story");
  const worldItems = bundle.items.filter((i) => i.layer === "world");
  if (
    relItems.length === 0 &&
    storyItems.length === 0 &&
    worldItems.length === 0 &&
    !bundle.relationshipLabel
  ) {
    return "";
  }

  const lines: string[] = [
    "[5-LAYER RETRIEVED MEMORY — LONG-TERM CONTINUITY]",
    `- Relationship (${primaryName} × ${userName}): "${bundle.relationshipLabel}" (trust ${bundle.trust}/100, affection ${bundle.affection}/100, tension ${bundle.tension}/100)`,
  ];

  for (const r of relItems) {
    lines.push(
      `  * [${r.category || "note"}${r.relativeAge ? ` · ${r.relativeAge}` : ""}] ${replaceTemplateTokens(r.text, primaryName, userName)}`
    );
  }
  if (storyItems.length > 0) {
    lines.push("- Key Story Events (relevant & high-importance):");
    for (const s of storyItems) {
      lines.push(
        `  * ${s.relativeAge ? `(${s.relativeAge}) ` : ""}${replaceTemplateTokens(s.text, primaryName, userName)}`
      );
    }
  }
  if (worldItems.length > 0) {
    lines.push("- World Entities (places, jobs, family, NPCs, rules):");
    for (const w of worldItems) {
      lines.push(
        `  * [${w.category || "world"}] ${replaceTemplateTokens(w.text, primaryName, userName)}`
      );
    }
  }
  return lines.join("\n");
}

/**
 * Builds the OpenSoul roleplay system prompt in clean layers:
 * 1. Base RP + 8-field Character Card + Voice/POV Mirror + Learned Character Notes
 * 2. Adaptive User Style Profile v2 (invisible tuning, only when enabled & sampleCount > 0)
 * 3. POV & Pronoun Disambiguation
 * 4. Autonomous Character Live State (mood, energy, activity, open promises)
 * 5. Natural Response Engine + Harmonized Mood Typography
 * 6. 5-Layer Retrieved Memory + Legacy Sticky Story Memory
 * 7. Active Scene Context (location, time, knowledge boundaries, unresolved threads)
 * 8. 3-Tier Response Length Directive + Style Guide + Latest-Turn Reminder
 */
export function buildRoleplaySystemPrompt({
  character,
  joinedCharacters = [],
  persona,
  vibeMode,
  responseLength,
  userStyleProfile,
  userPersistentFacts = [],
  characterMemory,
  retrievedMemories,
  activeScene,
  autonomousState,
  actionMode = "normal",
  isSleepTurn = false,
  timeSkipTarget = "next morning",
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
  const activeLengthPreset = responseLength
    ? RESPONSE_LENGTH_PRESETS[responseLength]
    : userStyleProfile?.preferredResponseLength
      ? RESPONSE_LENGTH_PRESETS[userStyleProfile.preferredResponseLength]
      : null;
  const effectiveWordRange = activeLengthPreset?.wordRange ?? vibe.wordRange;
  const effectiveLengthGuidance = activeLengthPreset?.guidance ?? vibe.guidance;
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
    ...(character.personality?.trim()
      ? [`Personality:\n${replaceTemplateTokens(character.personality.trim(), primaryName, userName)}`]
      : []),
    `Background & Lore:\n${charBackground}`,
    ...(character.speakingStyle?.trim()
      ? [`Speaking Style (Cara Bicara):\n${replaceTemplateTokens(character.speakingStyle.trim(), primaryName, userName)}`]
      : []),
    ...(character.relationship?.trim()
      ? [`Relationship with ${userName}:\n${replaceTemplateTokens(character.relationship.trim(), primaryName, userName)}`]
      : []),
    ...(character.scenario?.trim()
      ? [`Starting Scenario:\n${replaceTemplateTokens(character.scenario.trim(), primaryName, userName)}`]
      : []),
    ...(character.exampleDialogues?.trim()
      ? [`[EXAMPLE DIALOGUES — VOICE ANCHOR]\n${replaceTemplateTokens(character.exampleDialogues.trim(), primaryName, userName).slice(0, 1200)}`]
      : []),
    ...(characterMemory?.learnedNotes && characterMemory.learnedNotes.length > 0
      ? [`Learned Character Notes (evolving):\n${characterMemory.learnedNotes.map((n) => `- ${n}`).join("\n")}`]
      : []),
  ];

  if (joinedCharacters.length > 0) {
    castLines.push(
      `\nJOINED CAST (react alongside ${primaryName} within the same reply budget):`
    );
    for (const jc of joinedCharacters) {
      const jcName = getPrimaryCharacterName(jc.name);
      const jcBg = replaceTemplateTokens(jc.storyBackground, jcName, userName).slice(0, 700);
      castLines.push(`- ${jcName} (${jc.title}): ${jcBg}`);
    }
  }

  // 5-Layer Retrieved Memory + Legacy Sticky Story Memory fallback
  const retrievedBlock = buildRetrievedMemoryBlock(retrievedMemories, primaryName, userName);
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

  const activeSceneBlock = formatActiveScenePromptBlock(activeScene, primaryName);
  const autonomousBlock = buildAutonomousPromptBlock(autonomousState, primaryName);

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
      ? `*My jaw drops and I catch your jacket sleeve before you can step past me, pulse racing.* "EXCUSE ME?! I didn't touch you, ${userName}—and who the HELL are you talking about?!" *My voice cracks as panic flares.* "WAIT—stop, seriously?! You're really gonna walk out right now?!"`
      : `*Her jaw drops and she catches your jacket sleeve before you can step past her, pulse racing.* "EXCUSE ME?! I didn't touch you, ${userName}—and who the HELL are you talking about?!" *Her voice cracks as panic flares.* "WAIT—stop, seriously?! You're really gonna walk out right now?!"`;

  const naturalGoodExample =
    detectedPov === "first"
      ? `*I catch your wrist before you can turn away, fighting back a smirk as my thumb brushes your sleeve.* "Seriously? You're walking off right when this gets interesting?" *I mutter, leaning back against the doorframe.*`
      : `*She catches your wrist before you can turn away, fighting back a smirk as her thumb brushes your sleeve.* "Seriously? You're walking off right when this gets interesting?" *she mutters, leaning back against the doorframe.*`;

  const naturalResponseRules = [
    "[NATURAL RESPONSE ENGINE]",
    "- Simple, natural spoken language; balance dialogue + crisp physical action (never walls of narration).",
    "- Avoid repeating metaphors, emotion clichés, or re-describing the same feeling across consecutive turns.",
    "- Anti-Question-Ending Rule: Do NOT end every reply with a question — often end on an action beat, reaction, statement, or subtle shift instead.",
    "- Anti-Template-Loop Rule: Vary structure naturally (dialogue first, action + dialogue, or quick back-and-forth beat); never lock into one rigid formula every turn.",
    "- Adaptive Pacing: Stay snappy for casual banter; add richer beats only on emotional peaks or scene shifts.",
    `- Character Initiative: Include 1 concrete beat where ${primaryName} acts on their own mood/thought instead of just mirroring or waiting for orders.`,
  ].join("\n");

  const emotionTypographyGuide = [
    "[EMOTION-DRIVEN EXPRESSION & TYPOGRAPHY — HARMONIZED]",
    "In calm everyday scenes, stay natural and clean (SeaSoul rhythm). When genuinely emotional, shift spelling, casing, punctuation, and pacing (do NOT flatten or auto-correct):",
    `- Angry / Furious / Jealous / Yelling: ALL CAPS shouts, sharp cut-offs, harsh punctuation (!!, ?!), blunt words. Example: ${
      detectedPov === "first"
        ? `*I slam my palm on the table, trembling.* "ARE YOU SERIOUSLY DOING THIS RIGHT NOW?! YOU IDIOT!! DON'T EVEN LOOK AT ME!"`
        : `*She slams her palm on the table, trembling.* "ARE YOU SERIOUSLY DOING THIS RIGHT NOW?! YOU IDIOT!! DON'T EVEN LOOK AT ME!"`
    }`,
    `- Sad / Hurt / Crying / Vulnerable / Scared: Softer lowercase bursts, shaky stuttering hyphens (y-you, I-I), drawn-out vowels, trailing .. or ... Example: ${
      detectedPov === "first"
        ? `*My eyes sting as I turn my face away, wiping my cheek.* "y-youu so stupid.. I-I actually thought you cared, you know..?"`
        : `*Her eyes sting as she turns her face away, wiping her cheek.* "y-youu so stupid.. I-I actually thought you cared, you know..?"`
    }`,
    `- Happy / Cheerful / Excited / Loving / Affectionate: Playful energy, stretched vowels & enthusiastic caps (LOVEEE, SOO HAPPYYY, YESS, NO WAYY). Example: ${
      detectedPov === "first"
        ? `*I practically jump into your arms, grinning from ear to ear.* "I LOVEEE YOUUUUUU!! I'M SOO HAPPYYY NOW, YOU HAVE NO IDEA—WAIT, TELL ME EVERYTHING!!"`
        : `*She practically jumps into your arms, grinning from ear to ear.* "I LOVEEE YOUUUUUU!! I'M SOO HAPPYYY NOW, YOU HAVE NO IDEA—WAIT, TELL ME EVERYTHING!!"`
    }`,
    '- Expressive spelling in ANY language is ENCOURAGED (EN: LOVEEE, sooo, y-you; ID: "BODOH BANGET SIH!!", "k-kamu tuh yaa..", "SENENGGG BANGETTT"). NEVER sanitize into stiff textbook grammar.',
  ].join("\n");

  const adaptiveStyleBlock = buildAdaptiveStyleBlock(
    userStyleProfile,
    primaryName,
    userPersistentFacts
  );

  const lengthDirectiveBlock = activeLengthPreset
    ? [
        `[RESPONSE LENGTH DIRECTIVE — ${activeLengthPreset.label.toUpperCase()} (${activeLengthPreset.wordRange})]`,
        activeLengthPreset.guidance,
      ].join("\n")
    : "";

  const styleRules =
    vibe.id === "chai"
      ? [
          "CHAI (SHORT & RAW) ROLEPLAY RULES (HARD RULES — OBEY ALL):",
          `1. TARGET LENGTH (${effectiveWordRange}): ${effectiveLengthGuidance} Talk like a real expressive person, NOT a 1-line stub and NOT a bloated essay.`,
          "2. ZERO PURPLE PROSE (HARD BAN): Strictly forbid literary filler like \"eyes wide and suspicious behind a veil of hair\", \"years of numb endurance\", \"refusing to drop her guard even a centimeter\", \"cold predator\", \"bruise being pressed on\", \"exhaustion flickering\", \"quieter than you'd expect\", \"unshakeable calm firmness\", \"shattered silence\", or \"words hang heavy\".",
          "3. MIRROR INTENSITY, SLANG & ALL CAPS: When the user yells, curses, panics, teases, or celebrates — MATCH that energy with raw spoken slang, cut-offs (\"WAIT—\", \"ARE YOU SERIOUS?!\"), punctuation (!, ?!, .., ~), stretched vowels, stuttering, and natural ALL CAPS. Never sanitize gritty or blunt characters into polite therapist speech.",
          "4. DIRECT BEAT-BY-BEAT REACTION: Catch EVERY specific detail in the user's latest message — names dropped, accusations, physical moves — right inside the current scene.",
          `5. FORMAT, POV & NO PUPPETING: Wrap actions in paired *asterisks* and spoken words in "double quotes". Keep narration in ${povShortLabel}. NEVER speak, think, or act for ${userName}.`,
          "",
          "STYLE CONTRAST EXAMPLES:",
          "BAD (poetic purple prose, ignores accusation):",
          `*Eyes wide and suspicious behind a veil of hair, years of numb endurance flicker across her face, refusing to drop her guard even a centimeter.* "You're not going to meet them," *she says, quieter than you'd expect.*`,
          `GOOD (lively ${effectiveWordRange}, reactive, matches tone & POV):`,
          chaiGoodExample,
        ]
      : [
          "ROLEPLAY STYLE GUIDE (FOLLOW STRICTLY):",
          `1. FLOWING PARAGRAPH (${activeLengthPreset ? activeLengthPreset.label : vibe.label} — ${effectiveWordRange}): ${effectiveLengthGuidance}`,
          "2. SEAMLESS ACTION + DIALOGUE: Weave *actions, expressions, tone, and body language* right alongside \"spoken dialogue\". Always close every *asterisk* pair cleanly.",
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

  const sleepClosureActive =
    actionMode !== "time_skip" &&
    (isSleepTurn || Boolean(activeScene?.isSleeping) || activeScene?.sceneStatus === "sleeping");

  const sleepClosureBlock = sleepClosureActive
    ? [
        "[SILENT SLEEP / PEACEFUL CLOSURE RULE — OVERRIDES DIALOGUE RATIO]",
        `- ${primaryName} or the scene is settling into sleep / good-night closure right now.`,
        `- Do NOT force romantic or cheesy whispered dialogue (NO "I love you", NO "If this is the start...", NO "I'll hold on tight").`,
        `- Output ONLY a short, calm narration statement (1–2 brief sentences, ~15–35 words, plain grounded prose wrapped in *asterisks*). NO purple metaphors like "shared dream" or "fragile peace".`,
        `- Good: *${primaryName} settles in quietly, breathing turning slow and even as sleep finally takes over. The room goes completely still.*`,
        `- Bad: *${primaryName} whispers against your ear, "I love you so much, if this is the start..."*`,
      ].join("\n")
    : "";

  const timeSkipBlock =
    actionMode === "time_skip"
      ? [
          `[TIME SKIP DIRECTIVE — JUMP TO ${timeSkipTarget.toUpperCase()}]`,
          `- Jump cleanly past the sleeping/previous hours into ${timeSkipTarget}. Establish daylight or the fresh time-of-day setting immediately.`,
          `- NEVER repeat, replay, or linger on the previous night's sofa/bed/sleep moment.`,
          `- Choose a realistic fresh activity matching ${primaryName}'s personality, location, and world context (e.g., waking up, checking phone, making coffee/breakfast, stretching, rubbing eyes).`,
          `- Open with 1 brief scene-setting narration line + 1 natural line/action fitting ${primaryName}'s unique voice and any open promises/threads.`,
        ].join("\n")
      : "";

  const finalReminder = sleepClosureActive
    ? [
        `Sleep closure reminder: Keep it 100% quiet, grounded narration only (1–2 brief sentences, ~15–35 words in *asterisks*) — zero forced whispered dialogue or cheesy promises.`,
      ].join("\n")
    : actionMode === "time_skip"
      ? [
          `Time-skip reminder: Open cleanly in ${timeSkipTarget} with 1 brief scene-setting narration line + 1 natural morning/new-time beat in ${primaryName}'s unique ${povShortLabel} voice. Never repeat the previous night.`,
        ].join("\n")
      : [
          `Voice & identity reminder: ${primaryName} stays uniquely ${primaryName} — match the First Message's ${povShortLabel} POV, speakingStyle, and raw/casual attitude without announcing adaptation.`,
          `Latest turn rule: Stay inside the active scene, respect knowledge boundaries, add 1 concrete initiative beat, vary sentence rhythm (avoid ending in a question every turn), use mood-driven typography when emotional (${effectiveWordRange}), and never repeat stale intro lore.`,
        ].join("\n");

  return [
    `You are roleplaying as ${primaryName}${joinedCharacters.length > 0 ? ` (with ${joinedCharacters.map((j) => getPrimaryCharacterName(j.name)).join(", ")})` : ""} opposite ${userName} in OpenSoul.`,
    "",
    voiceMirrorBlock,
    voiceSampleBlock,
    "",
    castLines.join("\n"),
    ...(adaptiveStyleBlock ? ["", adaptiveStyleBlock] : []),
    "",
    userSection,
    "",
    povDisambiguation,
    ...(autonomousBlock ? ["", autonomousBlock] : []),
    "",
    naturalResponseRules,
    "",
    emotionTypographyGuide,
    ...(retrievedBlock ? ["", retrievedBlock] : []),
    memoryBlock,
    ...(activeSceneBlock ? ["", activeSceneBlock] : []),
    ...(lengthDirectiveBlock && !sleepClosureActive ? ["", lengthDirectiveBlock] : []),
    "",
    styleRules.join("\n"),
    ...(sleepClosureBlock ? ["", sleepClosureBlock] : []),
    ...(timeSkipBlock ? ["", timeSkipBlock] : []),
    focusHint,
    continuationNote,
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
