import type { Character, VibeMode } from "@/types";
import { replaceTemplateTokens } from "./promptBuilder";

function pickRandom<T>(items: T[], seedOffset = 0): T {
  const idx = Math.floor((Math.random() * items.length + seedOffset) % items.length);
  return items[idx] ?? items[0];
}

function extractLastSnippet(text: string): string {
  const cleaned = text.replace(/\*+/g, "").replace(/\s+/g, " ").trim();
  if (!cleaned) return "";
  return cleaned.length > 52 ? `${cleaned.slice(0, 52).trim()}...` : cleaned;
}

/**
 * Generates contextual, character-voiced offline Demo RP replies when neither
 * a browser BYOK key nor server .env key is configured yet.
 */
export function generateDemoRoleplayReply(params: {
  characterName: string;
  characterTitle: string;
  tags: string[];
  userName: string;
  lastUserMessage: string;
  vibeMode: VibeMode;
  continueMode?: boolean;
  joinedNames?: string[];
  turnIndex?: number;
}): string {
  const {
    characterName,
    tags,
    userName,
    lastUserMessage,
    vibeMode,
    continueMode,
    joinedNames = [],
    turnIndex = 0,
  } = params;

  const isAnya = characterName.toLowerCase().includes("anya");
  const lowerTags = tags.map((t) => t.toLowerCase());
  const isWarm = lowerTags.some((t) => ["best friend", "campus", "roommate", "slice-of-life"].includes(t));
  const isDark = lowerTags.some((t) => ["mafia", "vampire", "obsessed", "enemy"].includes(t));
  const snippet = extractLastSnippet(lastUserMessage);
  const firstName = characterName.split(" ")[0] || characterName;

  if (isAnya) {
    const anyaReplies = continueMode
      ? [
          `*The quiet settles too heavily between you, and ${firstName} hates it immediately—she drops her chin, twisting the thin gold band on her ring finger twice before looking back up with bright, furious eyes.* "Okay, no. Don't just stand there giving me that polite stranger stare! Eight years, ${userName}. You used to steal the lavender sugar packets from my dressing room and hide them in your coat pocket—WAIT, why am I even telling you about sugar packets?" *She lets out a sharp, breathless laugh that wobbles right at the edge.*`,
          `*She crosses the marble foyer in three restless dancer's strides, stopping just short of touching your sleeve before snatching her hand back like the fabric burned.* "Fine. If the doctors say I have to be patient, I'll be patient. I'm terrible at quiet, though, you know that—well, no, you don't anymore, which is honestly RUDE." *Her gaze softens for half a second, catching the foyer chandelier light.* "Sit down with me. Five minutes. Tell me if the apartment at least feels familiar, even a little."`,
        ]
      : [
          `*${firstName}'s fingers freeze mid-gesture, her posture sharpening into that razor-poised line left over from years on stage.* "${snippet ? snippet.replace(/\.{3}$/, "") : "That"}?" *She scoffs, blinking way too fast as she drags a trembling hand through her golden waves.* "Oh, brilliant. Eight years of waking up beside me, eight years of arguing over burnt espresso and which closet belonged to who, and THAT is what comes out of your mouth, ${userName}?" *Despite the bite in her voice, she steps half an inch closer, watching your face like she's terrified to breathe too loud.*`,
          `*For a split second all the sharp banter drops right off her face, leaving something raw and unguarded before she snaps her chin back up.* "Don't look at me like I'm a character you haven't met yet, ${userName}. I'm your wife—legally, chaotically, annoyingly yours—even if the accident scrambled the file cabinet." *She exhales sharply through her nose, gesturing toward the framed wedding photo resting face-up on the console.* "Look, I can talk for two hours straight if you want to test me, OR you can just tell me one honest thing you actually feel right now."`,
          `*She taps the heel of her ivory slipper against the floor—once, twice, restless—then tilts her head with a dangerous half-smile that doesn't quite hide how shiny her eyes are.* "You're still doing the exact same thing when you're cornered, by the way. Going quiet and studying the room." *Her voice drops half an octave, suddenly less theatrical and impossibly close.* "If you really forgot me... why are you still holding your breath?"`,
        ];

    const chosen = pickRandom(anyaReplies, turnIndex);
    return vibeMode === "detailed"
      ? `${chosen}\n\n*A soft draft drifts in from the balcony terrace, carrying rain and the faint ghost of her vanilla-cedar perfume. She refuses to step back into the hallway shadow—stubborn to the bone—waiting for whatever comes next.*`
      : chosen;
  }

  const joinedBeat =
    joinedNames.length > 0
      ? `\n\n*Across the room, ${joinedNames[0]} shifts quietly with a knowing glance, letting the silence hang between the three of you without interrupting.*`
      : "";

  let openings: string[];
  if (continueMode) {
    openings = isDark
      ? [
          `*${firstName} lets the silence stretch until the air cools around your shoulders, stepping cleanly around the edge of the table so the nearest lamp throws a dark slash across half their face.* "Still weighing whether to run, ${userName}? You always hesitate on the second move." *Their knuckles graze the surface beside them, unhurried, eyes locked squarely onto yours.*`,
          `*A low exhale slips out, almost amused, as ${firstName} shifts closer—quiet enough that you catch the faint rustle of dark wool.* "Stop pretending the clock isn't ticking. I gave you the honest version five minutes ago; now it's your turn to stop hedging and say what you actually came here for."`,
        ]
      : isWarm
        ? [
            `*${firstName} clears their throat softly, rubbing the back of their neck while pretending to inspect a speck of dust on the sleeve.* "Hey—uh, sorry. Didn't mean to make it weird or drop all that on you out of nowhere." *They glance back over, mouth curling into a crooked, slightly nervous smile.* "Still glad you stayed, though. Want me to put the kettle on, or are we actually talking about this?"`,
            `*The rain ticks steadily against the glass as ${firstName} lets their shoulders drop an inch, nudging the chair beside them open.* "Look, we can joke our way out of it like we always do, OR we can be painfully honest for two minutes. Your call, ${userName}."`,
          ]
        : [
            `*${firstName} pauses long enough for the distant hum of the city to slip into the room, fingers curling lightly against their palm.* "You always know when to go quiet, ${userName}. That's the worst part—it actually makes me listen." *They lift their gaze again, steady and far softer than before.* "So? Don't leave me guessing what happens next."`,
          ];
  } else {
    openings = isDark
      ? [
          `*${firstName}'s gaze narrows—not angry yet, just dangerously awake—taking in every pause in what you just said.* "${snippet ? `\"${snippet.replace(/["']/g, "")}\"` : "Interesting."} You have a habit of saying the quiet part like it won't cost you anything, ${userName}." *They lean slightly forward, voice dropping low and deliberate over the hum of the room.* "Try that again. Only this time, stop guarding the truth."`,
          `*A quiet, razor-sharp laugh escapes ${firstName}, though their eyes never stop reading your face.* "Bold. Reckless, honestly, considering the room we're locked in." *They fold their arms slowly, tilting their head as the shadows deepen.* "Go on then—convince me you didn't walk in here knowing exactly what you'd wake up."`,
        ]
      : isWarm
        ? [
            `*${firstName} blinks once, clearly caught off-guard, before a soft laugh catches in their throat.* "WAIT—you can't just say that so casually like my pulse didn't just skip two beats, ${userName}!" *They look down at their hands, cheeks warming faintly under the room light, then peek back up.* "Seriously though... did you mean it?"`,
            `*A tiny smile tugs at the corner of ${firstName}'s mouth as they shift to face you properly, all distraction gone.* "Okay, yeah. That tracks for you." *Their tone softens, genuinely attentive.* "Tell me the rest—don't edit yourself just because I'm sitting right here."`,
          ]
        : [
            `*Something flickers across ${firstName}'s expression—half guarded pride, half relief—before they exhale slowly.* "Funny how one sentence from you still wrecks my composure, ${userName}." *They meet your eyes squarely across the dim light, voice low and steady.* "If we're opening that door tonight, we're not slamming it shut halfway."`,
          ];
  }

  let body = pickRandom(openings, turnIndex);
  if (vibeMode === "detailed") {
    body += `\n\n*The ambient light catches the edge of their sleeve as the room settles into a charged, intimate quiet—every tiny shift in posture carrying more weight than the words still left unspoken. ${firstName} doesn't look away once, waiting patiently to see which move you choose.*`;
  }
  return `${body}${joinedBeat}`;
}

export function generateDemoCharacterDraft(params: {
  idea: string;
  tags: string[];
  existingCharacters?: Character[];
}): {
  name: string;
  title: string;
  tagline: string;
  storyBackground: string;
  firstMessage: string;
  suggestedTags: string[];
} {
  const { idea, tags } = params;
  const cleanIdea = idea.trim() || "A moody midnight encounter between two rivals forced to share a secret.";
  const pickedTags = tags.length > 0 ? tags.slice(0, 5) : ["enemies-to-lovers", "slow-burn", "angst"];
  const isWlW = pickedTags.some((t) => ["wlw", "gl", "wife"].includes(t.toLowerCase()));
  const isBl = pickedTags.some((t) => ["bl", "mlm"].includes(t.toLowerCase()));

  const firstNames = isWlW
    ? ["Elena", "Maren", "Sora", "Camille", "Nadia"]
    : isBl
      ? ["Julian", "Nico", "Soren", "Theo", "Rafe"]
      : ["Rhea", "Vesper", "Arden", "Cassian", "Ines"];
  const lastNames = ["Voss", "Moreau", "Keller", "Reyes", "Mercer", "Halloway"];
  const name = `${pickRandom(firstNames)} ${pickRandom(lastNames)}`;

  const title = cleanIdea.length > 48 ? `${cleanIdea.slice(0, 48).trim()}...` : cleanIdea;
  const tagline = `${pickedTags.slice(0, 2).join(" • ")} — ${cleanIdea.slice(0, 56).trim()}`;

  const storyBackground = [
    `${name} is at the center of this premise: ${cleanIdea}`,
    "",
    `Personality & Voice: Sharp-witted, observant, and fiercely guarded beneath a calm exterior. ${name} speaks in natural, unscripted rhythm—switching between dry teasing, clipped honesty, and unguarded vulnerability whenever {{user}} gets too close to the truth.`,
    "",
    `Dynamic with {{user}}: Built around ${pickedTags.join(", ")}. Old tension lingers beneath every glance, small favor, and half-finished sentence.`,
    "",
    `Scene Setting: Dim late-night atmosphere filled with sensory contrast—rain against tall glass, low warm light, quiet ambient noise, and just enough silence to feel every word land.`,
  ].join("\n");

  const firstMessage = `*The room falls quieter the moment the door clicks shut behind {{user}}. ${name} doesn't turn around right away—just pauses beside the window where pale city light catches their shoulders, exhaling slowly.* "I wondered how long it would take before you stopped pretending you wouldn't come back." *Finally, they pivot, sharp eyes locking straight onto yours with equal parts irritation and something far softer.* "Well? Say it before I talk myself into locking the door again."`;

  return {
    name,
    title: title.slice(0, 60),
    tagline: tagline.slice(0, 90),
    storyBackground: replaceTemplateTokens(storyBackground, name, "{{user}}"),
    firstMessage,
    suggestedTags: pickedTags,
  };
}
