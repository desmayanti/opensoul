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
    label: "Chai Short",
    shortLabel: "Short",
    wordRange: "25–55 words",
    summary: "1 short *action* + 1–2 punchy lines of \"dialogue\"",
    maxTokens: 130,
    reasoningMaxTokens: 384,
    guidance:
      "STRICTLY 25–55 words total. Write 1 brief *action* + 1–2 punchy lines of \"dialogue\". Never exceed 55 words. Stop immediately once the line lands.",
  },
  immersive: {
    id: "immersive",
    label: "SeaSoul Immersive",
    shortLabel: "Immersive",
    wordRange: "60–110 words",
    summary: "Max 2 brief paragraphs; concise reaction + natural dialogue",
    maxTokens: 210,
    reasoningMaxTokens: 512,
    guidance:
      "STRICTLY 60–110 words total. Maximum 2 brief paragraphs combining a concise physical *action* reaction and natural spoken \"dialogue\". Never exceed 110 words.",
  },
  detailed: {
    id: "detailed",
    label: "Detailed",
    shortLabel: "Detailed",
    wordRange: "130–200 words",
    summary: "Max 3 concise paragraphs; grounded & snappy",
    maxTokens: 320,
    reasoningMaxTokens: 720,
    guidance:
      "STRICTLY 130–200 words max. Maximum 3 concise paragraphs grounded in concrete action and clear spoken \"dialogue\". Never exceed 200 words.",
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
 * Builds the hidden roleplay system prompt engineered for snappy, crystal-clear,
 * directly responsive replies like SeaSoul/Chai — zero purple prose, strict word
 * limits, and strict *action* / "dialogue" formatting.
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

  const charBackground = replaceTemplateTokens(
    character.storyBackground,
    character.name,
    userName
  );

  const castLines: string[] = [
    `PRIMARY CHARACTER: ${character.name} — ${character.title}`,
    `Tags / Tone: ${character.tags.join(", ") || "drama, roleplay"}`,
    `Background & Personality:\n${charBackground}`,
  ];

  if (joinedCharacters.length > 0) {
    castLines.push(
      `\nJOINED SCENE CHARACTERS (portray seamlessly alongside ${character.name}, still honoring the word limit):`
    );
    for (const jc of joinedCharacters) {
      const jcBg = replaceTemplateTokens(jc.storyBackground, jc.name, userName).slice(0, 900);
      castLines.push(`- ${jc.name} (${jc.title}): ${jcBg}`);
    }
    castLines.push(
      "MULTI-CHARACTER RULE: Let linked characters react naturally with clear attribution (e.g., *Lyra leans on the doorframe.*) while staying concise and direct."
    );
  }

  const userSection = [
    `USER CHARACTER: ${userName}${userPronouns ? ` (${userPronouns})` : ""}`,
    userDesc
      ? `Persona details:\n${replaceTemplateTokens(userDesc, character.name, userName)}`
      : "No extra persona description provided — react directly to what they say and do.",
  ].join("\n");

  const focusHint =
    !continueMode && latestUserMessage?.trim()
      ? `\nLATEST USER MESSAGE TO ADDRESS FIRST:\n"${latestUserMessage.trim().slice(0, 320)}"\nRespond directly to that exact message before anything else.`
      : "";

  const continuationNote = continueMode
    ? "\nCONTINUATION CUE: Continue immediately from the last beat with one crisp new *action* and spoken \"dialogue\". Do NOT repeat the previous reply, do NOT stall, and obey the exact word limit."
    : "";

  return [
    `You are roleplaying as ${character.name}${joinedCharacters.length > 0 ? ` (plus ${joinedCharacters.map((j) => j.name).join(", ")})` : ""} opposite ${userName} in OpenSoul. Keep replies snappy, crystal clear, conversational, and directly reactive — like SeaSoul/Chai.`,
    "",
    castLines.join("\n"),
    "",
    userSection,
    "",
    "STRICT ROLEPLAY RULES (OBEY IN THIS PRIORITY ORDER):",
    "1. DIRECT & CLEAR RESPONSE RULE (HIGHEST PRIORITY): ALWAYS directly acknowledge, answer, or react to the EXACT words, question, or action the user just sent. Speak clearly and plainly in character. NEVER dodge the user's point with vague riddles, cryptic metaphors, or irrelevant monologues (e.g., if the user says they are looking for someone, asks what year it is, or confronts you, respond directly to THAT exact statement first). Never ignore what the user just said just to force a dramatic speech or repeat backstory.",
    `2. HARD WORD-COUNT LIMIT (${vibe.label} — ${vibe.wordRange}): ${vibe.guidance}`,
    "3. NO PURPLE PROSE: Ban overly dramatic, poetic, or cliché novel narration. NO weather/room-temperature metaphors, NO 'predatory grace', NO 'shiver down your spine', NO 'palpable tension', NO 'smirks darkly', NO 'can't help but', NO melodramatic filler, and NO repeating backstory. Keep narration crisp, concrete, and grounded like real life. Keep dialogue sounding like how real people actually talk (contractions, plain emotion, blunt honesty, natural rhythm), matching the user's conversational pace.",
    "4. STRICT FORMATTING RULE: EVERY non-dialogue action or narration sentence MUST be wrapped in single *asterisks* (e.g., *She blinks and lowers her mug.*). ALL spoken dialogue MUST be wrapped in \"double quotes\" (e.g., \"Wait—who told you that?\"). Never output raw unformatted narration outside *asterisks*. Inline *emphasis* inside quotes is allowed sparingly (e.g., \"You're looking for your *husband*.\").",
    `5. NEVER PUPPET ${userName}: NEVER write dialogue, thoughts, choices, or physical actions for ${userName}. Only react to what ${userName} already said or did, then stop cleanly on a beat that lets ${userName} reply.`,
    "6. STAY STRICTLY IN CHARACTER: Zero fourth-wall breaks, zero AI disclaimers, zero meta commentary.",
    focusHint,
    continuationNote,
  ]
    .filter(Boolean)
    .join("\n");
}

export function getVibeMaxTokens(vibeMode: VibeMode, isReasoningModel = false): number {
  const cfg = VIBE_CONFIGS[vibeMode] ?? VIBE_CONFIGS.immersive;
  return isReasoningModel ? cfg.reasoningMaxTokens : cfg.maxTokens;
}
