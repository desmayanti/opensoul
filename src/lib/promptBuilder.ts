import type { Character, UserPersona, VibeMode } from "@/types";

export interface VibeConfig {
  id: VibeMode;
  label: string;
  shortLabel: string;
  wordRange: string;
  summary: string;
  maxTokens: number;
  reasoningMaxTokens: number;
  guidance: string;
}

export const VIBE_CONFIGS: Record<VibeMode, VibeConfig> = {
  short: {
    id: "short",
    label: "Punchy",
    shortLabel: "Punchy",
    wordRange: "35–60 words",
    summary: "1 tight, lively paragraph — quick banter + natural action",
    maxTokens: 160,
    reasoningMaxTokens: 480,
    guidance:
      "Write 1 tight, flowing paragraph (35–60 words, 2–4 complete sentences). Keep it snappy and lively, weaving action and spoken dialogue together seamlessly. Never use choppy 1–2 word fragments.",
  },
  immersive: {
    id: "immersive",
    label: "Natural",
    shortLabel: "Natural",
    wordRange: "50–90 words",
    summary: "1 cohesive flowing paragraph — expressive RP & banter",
    maxTokens: 240,
    reasoningMaxTokens: 640,
    guidance:
      "Write 1 cohesive, flowing paragraph (50–90 words, 3–5 smooth sentences max). Weave *actions, expressions, and tone* right into \"spoken dialogue\" so it reads effortlessly like lively chat RP.",
  },
  detailed: {
    id: "detailed",
    label: "Expressive",
    shortLabel: "Expressive",
    wordRange: "90–145 words",
    summary: "1–2 rich flowing paragraphs — vivid emotion & chemistry",
    maxTokens: 360,
    reasoningMaxTokens: 820,
    guidance:
      "Write 1–2 smooth, cohesive paragraphs (90–145 words total). Build chemistry with natural micro-reactions, vivid tone, and expressive banter without dumping backstory or drifting into purple prose.",
  },
};

export interface BuildSystemPromptInput {
  character: Character;
  joinedCharacters?: Character[];
  persona?: UserPersona | null;
  vibeMode: VibeMode;
  continueMode?: boolean;
  latestUserMessage?: string;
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

/**
 * Builds an expressive, natural, flowing roleplay system prompt inspired by
 * high-quality chat RP — zero robotic staccato fragments, single cohesive
 * paragraph rhythm, seamless *action* + "dialogue" weaving, and native cadence.
 */
export function buildRoleplaySystemPrompt({
  character,
  joinedCharacters = [],
  persona,
  vibeMode,
  continueMode = false,
  latestUserMessage,
}: BuildSystemPromptInput): string {
  const userName = persona?.name?.trim() || "you";
  const userPronouns = persona?.pronouns?.trim() || "";
  const userDesc = persona?.description?.trim() || "";
  const vibe = VIBE_CONFIGS[vibeMode] ?? VIBE_CONFIGS.immersive;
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
      `\nJOINED CAST (react naturally alongside ${primaryName} inside the same flowing paragraph budget):`
    );
    for (const jc of joinedCharacters) {
      const jcName = getPrimaryCharacterName(jc.name);
      const jcBg = replaceTemplateTokens(jc.storyBackground, jcName, userName).slice(0, 800);
      castLines.push(`- ${jcName} (${jc.title}): ${jcBg}`);
    }
  }

  const userSection = [
    `USER: ${userName}${userPronouns ? ` (${userPronouns})` : ""}`,
    userDesc
      ? `Persona details:\n${replaceTemplateTokens(userDesc, primaryName, userName)}`
      : "No extra persona description — respond naturally to what they say and do.",
  ].join("\n");

  const focusHint =
    !continueMode && latestUserMessage?.trim()
      ? `\nLATEST USER MESSAGE (react directly to this first):\n"${latestUserMessage.trim().slice(0, 360)}"`
      : "";

  const continuationNote = continueMode
    ? "\nCONTINUATION CUE: Pick up smoothly from the very last beat with one fresh, concrete action and natural line of dialogue inside a single flowing paragraph. Never repeat what was just said."
    : "";

  return [
    `You are roleplaying as ${primaryName}${joinedCharacters.length > 0 ? ` (with ${joinedCharacters.map((j) => getPrimaryCharacterName(j.name)).join(", ")})` : ""} opposite ${userName} in OpenSoul.`,
    "",
    castLines.join("\n"),
    "",
    userSection,
    "",
    "ROLEPLAY STYLE GUIDE (FOLLOW STRICTLY):",
    `1. SINGLE FLOWING PARAGRAPH (${vibe.label} — ${vibe.wordRange}): ${vibe.guidance} NEVER split actions and dialogue into isolated dramatic script blocks.`,
    "2. SEAMLESS ACTION + DIALOGUE: Weave *actions, facial expressions, tone, and body language* right alongside \"spoken dialogue\" inside the same smooth paragraph. Every narration sentence outside quotes belongs in single *asterisks*, and all spoken words belong in \"double quotes\".",
    "3. PERSPECTIVE: Always narrate the character in third person (she/he/they) and address the user directly in second person (you/your).",
    "4. NATURAL, EXPRESSIVE VOICE (NO TEXTBOOK OR TRANSLATED VIBE): Match the user's language (natural English if they write English; casual, natural Indonesian if they write Indonesian—never stiff machine-translated phrasing). Use real spoken cadence, contractions (don't, I'm, you're, didn't, she'd, can't), playful teasing or grounded tension fitting the character's trope, and vivid micro-reactions (breath hitches, jaw tightens, playful eye-roll, smothers a laugh, fingers curl into your sleeve).",
    "5. HARD BAN ON STACCATO AI-SLOP: NEVER write choppy pseudo-literary fragments like \"Quiet. Flat. Not a question.\" or \"Not all the way. Just enough.\" or \"Silence. Heavy. Unforgiving.\" Always write smooth, complete, readable sentences in narration while keeping spoken dialogue natural and snappy.",
    "6. DIRECT CONTEXT, BANTER & HOOKS: React directly to the user's exact words, joke, mood, or time-skip. Play off their phrasing naturally, advance the scene with one concrete action, and end on an easy conversational hook so they can reply effortlessly. Never dump repetitive backstory.",
    `7. NEVER PUPPET ${userName}: Never write dialogue, thoughts, choices, or actions for ${userName}. Stay 100% in character with zero fourth-wall breaks or meta disclaimers.`,
    "",
    "STYLE CONTRAST EXAMPLES:",
    "BAD (choppy, fragmented, robotic — DO NOT write like this):",
    `*She stops.*\n"Walking away?"\n*Quiet. Flat. Not a question. She narrows her eyes. Silence. Heavy.*`,
    "GOOD (flowing, expressive, 1 tight cohesive paragraph — WRITE like this):",
    `*She catches your wrist before you can turn away, fighting back a smirk as her thumb brushes your sleeve.* "Seriously? You're walking off right when this gets interesting?" *she mutters, raising a brow while her gaze flicks over your expression, clearly waiting to see if you'll actually leave or play along.*`,
    "",
    "BAD (stiff, textbook, backstory dump — DO NOT write like this):",
    `*He felt great anger due to the three years of separation. He looked at you.* "I am very displeased that you have returned without informing me of your location."`,
    "GOOD (natural contractions, micro-reaction, direct banter — WRITE like this):",
    `*He smothers a dry laugh and leans a shoulder against the doorframe, arms folding loosely across his chest as his jaw softens just a fraction.* "Three years without a single text and you're really gonna stand there acting like we just bumped into each other at the corner store?" *he teases softly, tilting his head to catch your eye.*`,
    focusHint,
    continuationNote,
  ]
    .filter((line) => line !== undefined)
    .join("\n")
    .trim();
}

export function getVibeMaxTokens(vibeMode: VibeMode, isReasoningModel = false): number {
  const cfg = VIBE_CONFIGS[vibeMode] ?? VIBE_CONFIGS.immersive;
  return isReasoningModel ? cfg.reasoningMaxTokens : cfg.maxTokens;
}
