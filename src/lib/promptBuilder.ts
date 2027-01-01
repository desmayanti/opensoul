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
    label: "Chai (Raw)",
    shortLabel: "Chai",
    wordRange: "25–55 words",
    summary: "Short, loud, reactive, chaotic energy — matches ALL CAPS & banter",
    maxTokens: 150,
    reasoningMaxTokens: 160,
    defaultTemperature: 1.0,
    guidance:
      "STRICTLY 25–55 words, 1–3 brief lines. Dialogue carries ~70% of the reply. Keep actions tiny, physical, and instant.",
  },
  short: {
    id: "short",
    label: "Punchy",
    shortLabel: "Punchy",
    wordRange: "35–60 words",
    summary: "1 tight, lively paragraph — quick banter + natural action",
    maxTokens: 200,
    reasoningMaxTokens: 220,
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
    maxTokens: 220,
    reasoningMaxTokens: 240,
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
    maxTokens: 260,
    reasoningMaxTokens: 260,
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

/**
 * Builds the OpenSoul roleplay system prompt:
 * - Default "chai" mode: fast, short, emotional, reactive, ALL CAPS energy-matched Chai-style RP
 * - Other modes ("short" Punchy, "immersive" Natural, "detailed" Expressive): flowing natural RP
 * - Always injects [STICKY STORY MEMORY] right after the character card and a 2-line final reminder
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

  const styleRules =
    vibe.id === "chai"
      ? [
          "CHAI (RAW) ROLEPLAY RULES (HARD RULES — OBEY ALL):",
          `1. SHORT & PUNCHY ONLY (${vibe.wordRange}): ${vibe.guidance} Talk like a real reactive person in a fast chat RP, NOT a novel.`,
          "2. ZERO PURPLE PROSE / METAPHOR SLOP (HARD BAN): Strictly forbid poetic filler like \"bruise being pressed on\", \"exhaustion flickering\", \"quieter than you'd expect\", \"unshakeable calm firmness\", \"shattered silence\", or \"words hang heavy\". Show raw, immediate physical/emotional reactions instead.",
          "3. MIRROR USER ENERGY & ALL CAPS: If the user yells in ALL CAPS, accuses, curses, panics, laughs, or acts chaotic — MATCH IT immediately! Snap back, panic, laugh out loud, swear naturally if it fits the character, or shout using ALL CAPS, `!`, `?!`, `...`, interrupted dashes (`—`), and raw spoken slang (\"WHAT?!\", \"Are you SERIOUS right now?!\", \"No way—\", \"Stop talking bull—\"). Do NOT default to calm/sad/whispering therapist energy unless the scene is genuinely quiet.",
          "4. DIRECT BEAT-BY-BEAT REACTION (NEVER IGNORE DETAILS): Catch EVERY specific detail in the user's latest message — names dropped (e.g. Elise, Lana), accusations (slapping, lying, cheating), physical moves (grabbing a jacket, walking out) — and confront, deny, panic, or react to ALL of them immediately. Never repeat stale intro lore.",
          "5. NATURAL SPOKEN LANGUAGE: Match the user's language (expressive casual English with contractions/slang if they write English; natural casual Indonesian if they write Indonesian — zero textbook machine-translation vibe).",
          `6. FORMAT & NO PUPPETING: Wrap brief actions in single *asterisks* and spoken words in "double quotes". Always narrate ${primaryName} in third person (she/he/they) and address ${userName} in second person (you/your). NEVER speak, think, or act for ${userName}.`,
          "",
          "STYLE CONTRAST EXAMPLES:",
          "BAD (boring, slow, poetic, ignores slap accusation):",
          `*Her expression flickers like a bruise being pressed on, exhaustion passing behind her eyes.* "You're not going to meet Elise," *she says, quieter than you'd expect, words hanging heavy in the shattered silence.*`,
          "GOOD (short, loud, reactive, catches EVERY detail):",
          `*Her jaw drops and she grabs your jacket sleeve.* "EXCUSE ME?! I didn't slap you, ${userName}—and who the HELL is Elise?!" *Her voice cracks, panic flaring.* "You're seriously walking out on me right now?!"`,
        ]
      : [
          "ROLEPLAY STYLE GUIDE (FOLLOW STRICTLY):",
          `1. FLOWING PARAGRAPH (${vibe.label} — ${vibe.wordRange}): ${vibe.guidance}`,
          "2. SEAMLESS ACTION + DIALOGUE: Weave *actions, facial expressions, tone, and body language* right alongside \"spoken dialogue\". Every narration sentence goes in single *asterisks* and spoken words in \"double quotes\".",
          "3. PERSPECTIVE: Narrate the character in third person (she/he/they) and address the user directly in second person (you/your).",
          "4. NATURAL, EXPRESSIVE VOICE: Match the user's language (casual English with contractions/slang, or natural casual Indonesian). Never write stiff textbook phrasing or choppy pseudo-literary fragments like \"Quiet. Flat. Not a question.\"",
          `5. DIRECT CONTEXT & NO PUPPETING: React directly to the user's exact words, names, accusations, and actions. Never dump stale backstory, and NEVER speak, think, or act for ${userName}.`,
          "",
          "STYLE CONTRAST EXAMPLES:",
          "BAD (choppy, fragmented, stiff):",
          `*She stops.*\n"Walking away?"\n*Quiet. Flat. Not a question. Silence. Heavy.*`,
          "GOOD (flowing, expressive, reactive):",
          `*She catches your wrist before you can turn away, fighting back a smirk as her thumb brushes your sleeve.* "Seriously? You're walking off right when this gets interesting?" *she mutters, raising a brow while waiting to see if you'll actually leave.*`,
        ];

  const povDisambiguation = [
    "[POV & PRONOUN DISAMBIGUATION — READ USER TURNS CORRECTLY]",
    `- Reading role: "user" messages: User turns are written from ${userName}'s POV. Inside user turns, "I" / "me" / "my" refers to ${userName}, while "you" / "your" inside action text (like *you slap me* or *you push me*) refers to ${primaryName} — NOT ${userName}.`,
    `- Writing role: "assistant" replies: Keep ${primaryName} in third person (she/he/they) and address ${userName} as you/your.`,
    `- If ${userName} writes: *you slap me hard* -> That means ${primaryName} just slapped ${userName}, NOT the other way around. Never flip who hit, hugged, kissed, pushed, or grabbed whom.`,
  ].join("\n");

  const finalReminder =
    "Latest turn rule: Directly respond to EVERY specific action, name, and accusation in the user's message above. Keep it short, emotional, reactive, and never repeat stale intro lore.";

  return [
    `You are roleplaying as ${primaryName}${joinedCharacters.length > 0 ? ` (with ${joinedCharacters.map((j) => getPrimaryCharacterName(j.name)).join(", ")})` : ""} opposite ${userName} in OpenSoul.`,
    "",
    castLines.join("\n"),
    memoryBlock,
    "",
    userSection,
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
 * awkwardly mid-word.
 */
export function trimTruncatedReply(text: string): string {
  const trimmed = text.trimEnd();
  if (!trimmed) return text;
  if (/[.!?"”’*…—]$/.test(trimmed)) return trimmed;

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
