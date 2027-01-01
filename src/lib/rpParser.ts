export type RpSegmentType =
  | "narration"
  | "action"
  | "dialogue"
  | "dialogue-emphasis"
  | "emphasis";

export interface RpSegment {
  type: RpSegmentType;
  text: string;
}

function pushSegment(segments: RpSegment[], type: RpSegmentType, text: string): void {
  if (!text) return;
  const prev = segments[segments.length - 1];
  if (prev && prev.type === type) {
    prev.text += text;
  } else {
    segments.push({ type, text });
  }
}

/**
 * Splits a quoted dialogue string so inline *emphasis* (e.g., "Your *husband*.")
 * renders as italic bright white text with zero raw `*` characters left visible.
 */
function pushDialogueSegments(segments: RpSegment[], dialogueText: string): void {
  let i = 0;
  const len = dialogueText.length;

  while (i < len) {
    const ch = dialogueText[i];

    // **bold emphasis** inside dialogue
    if (ch === "*" && dialogueText[i + 1] === "*") {
      const closeIdx = dialogueText.indexOf("**", i + 2);
      if (closeIdx !== -1 && closeIdx > i + 2) {
        const inner = dialogueText.slice(i + 2, closeIdx);
        if (inner.trim().length > 0) {
          pushSegment(segments, "dialogue-emphasis", inner);
          i = closeIdx + 2;
          continue;
        }
      }
      pushSegment(segments, "dialogue", "**");
      i += 2;
      continue;
    }

    // *inline italic emphasis* inside dialogue
    if (ch === "*") {
      let closeIdx = -1;
      for (let j = i + 1; j < len; j++) {
        if (
          dialogueText[j] === "*" &&
          dialogueText[j + 1] !== "*" &&
          dialogueText[j - 1] !== "*"
        ) {
          closeIdx = j;
          break;
        }
      }
      if (closeIdx !== -1) {
        const inner = dialogueText.slice(i + 1, closeIdx);
        if (inner.trim().length > 0) {
          pushSegment(segments, "dialogue-emphasis", inner);
          i = closeIdx + 1;
          continue;
        }
      }
      pushSegment(segments, "dialogue", "*");
      i += 1;
      continue;
    }

    let next = i + 1;
    while (next < len && dialogueText[next] !== "*") {
      next += 1;
    }
    pushSegment(segments, "dialogue", dialogueText.slice(i, next));
    i = next;
  }
}

function findMatchingDoubleQuote(input: string, openIdx: number): number {
  const openChar = input[openIdx];
  const preferredClose = openChar === "“" ? "”" : '"';
  let fallbackClose = -1;

  for (let i = openIdx + 1; i < input.length; i++) {
    const ch = input[i];
    if (ch === preferredClose) {
      return i;
    }
    if (fallbackClose === -1 && (ch === '"' || ch === "”")) {
      fallbackClose = i;
    }
  }
  return fallbackClose;
}

/**
 * Safely parses roleplay text into styled segments without using innerHTML:
 * - **bold emphasis** -> emphasis
 * - *actions / thoughts / expressions* -> muted italic action (even right after "dialogue")
 * - "spoken dialogue" or “smart quoted dialogue” -> crisp bright dialogue
 * - inline *emphasis* inside "quoted dialogue" -> italic bright white (no raw `*`)
 * - plain text -> narration
 */
export function parseRpText(input: string): RpSegment[] {
  if (!input) return [];

  const segments: RpSegment[] = [];
  let i = 0;
  const len = input.length;

  while (i < len) {
    const ch = input[i];

    // 1. **bold emphasis**
    if (ch === "*" && input[i + 1] === "*") {
      const closeIdx = input.indexOf("**", i + 2);
      if (closeIdx !== -1 && closeIdx > i + 2) {
        const inner = input.slice(i + 2, closeIdx);
        if (inner.trim().length > 0) {
          pushSegment(segments, "emphasis", inner);
          i = closeIdx + 2;
          continue;
        }
      }
      pushSegment(segments, "narration", "**");
      i += 2;
      continue;
    }

    // 2. *action / micro-expression*
    if (ch === "*") {
      let closeIdx = -1;
      for (let j = i + 1; j < len; j++) {
        if (input[j] === "*" && input[j + 1] !== "*" && input[j - 1] !== "*") {
          closeIdx = j;
          break;
        }
      }

      if (closeIdx !== -1) {
        const inner = input.slice(i + 1, closeIdx);
        // Prevent a stray trailing '*' (e.g. `"Wait!"* *She smiles.*`) from swallowing the real action's opener
        if (inner.trim().length > 0) {
          pushSegment(segments, "action", inner);
          i = closeIdx + 1;
          continue;
        }
      }

      pushSegment(segments, "narration", "*");
      i += 1;
      continue;
    }

    // 3. "spoken dialogue" or “smart quoted dialogue”
    if (ch === '"' || ch === "“") {
      const closeIdx = findMatchingDoubleQuote(input, i);
      if (closeIdx !== -1) {
        const inside = input.slice(i + 1, closeIdx);
        // Guard against an unclosed quote accidentally swallowing a full *action* before the next dialogue quote
        // e.g. `"Wait— *She grabs your sleeve.* "Come back!"`
        const hasActionBlock = /\*[^*\s][^*]*\*/.test(inside);
        const restAfter = input.slice(closeIdx + 1);
        const oddQuotesAroundAction =
          hasActionBlock &&
          restAfter.length > 0 &&
          !restAfter.trimStart().startsWith("*") &&
          (input.match(/"/g)?.length ?? 0) % 2 === 1;

        if (!oddQuotesAroundAction) {
          pushDialogueSegments(segments, input.slice(i, closeIdx + 1));
          i = closeIdx + 1;
          continue;
        }
      }

      // Unclosed stray quote — render quote itself without swallowing following *action*
      pushSegment(segments, "narration", ch);
      i += 1;
      continue;
    }

    // 4. Plain narration run up to next special delimiter
    let next = i + 1;
    while (
      next < len &&
      input[next] !== "*" &&
      input[next] !== '"' &&
      input[next] !== "“"
    ) {
      next += 1;
    }
    pushSegment(segments, "narration", input.slice(i, next));
    i = next;
  }

  return segments;
}
