const OPEN_THINK_REGEX = /<think(?:\s[^>]*)?>/i;
const CLOSE_THINK_REGEX = /<\/think\s*>/i;
const COMPLETE_THINK_BLOCK_REGEX = /<think(?:\s[^>]*)?>[\s\S]*?<\/think\s*>/gi;
const UNCLOSED_THINK_BLOCK_REGEX = /<think(?:\s[^>]*)?>[\s\S]*$/i;

/**
 * Removes complete or trailing unclosed <think>...</think> reasoning blocks.
 * Safe to call on both completed strings and streaming partial text.
 */
export function stripThinkTags(input: string): string {
  if (!input) return "";
  if (!input.toLowerCase().includes("<think")) return input;

  const withoutComplete = input.replace(COMPLETE_THINK_BLOCK_REGEX, "");
  const withoutUnclosed = withoutComplete.replace(UNCLOSED_THINK_BLOCK_REGEX, "");

  // Trim blank lines introduced at the very beginning when a leading <think> block is stripped.
  return withoutUnclosed.replace(/^\s*\n+/, "").replace(/^\s+/, (lead) =>
    input.trimStart().toLowerCase().startsWith("<think") ? "" : lead
  );
}

function getPartialOpenTagIndex(text: string): number {
  const lastLt = text.lastIndexOf("<");
  if (lastLt === -1) return -1;

  const tail = text.slice(lastLt);
  const lower = tail.toLowerCase();
  const target = "<think";

  if (lower.length <= target.length && target.startsWith(lower)) {
    return lastLt;
  }
  if (
    lower.startsWith(target) &&
    !tail.includes(">") &&
    /^<think(?:\s[^>]*)?$/i.test(tail) &&
    tail.length < 64
  ) {
    return lastLt;
  }
  return -1;
}

function getPartialCloseTagIndex(text: string): number {
  const lastLt = text.lastIndexOf("<");
  if (lastLt === -1) return -1;

  const tail = text.slice(lastLt).toLowerCase();
  const target = "</think";

  if (lowerStartsWithPrefix(tail, target) || (tail.startsWith(target) && !tail.includes(">") && tail.length < 24)) {
    return lastLt;
  }
  return -1;
}

function lowerStartsWithPrefix(tail: string, target: string): boolean {
  return tail.length <= target.length && target.startsWith(tail);
}

/**
 * Stateful streaming filter that removes <think>...</think> blocks cleanly
 * even when tag delimiters are split across arbitrary SSE chunk boundaries.
 */
export class ThinkTagStreamFilter {
  private buffer = "";
  private inThink = false;
  private hasEmittedVisible = false;
  private trimLeadingAfterThink = false;

  push(chunk: string): string {
    if (!chunk) return "";
    this.buffer += chunk;
    let output = "";

    while (this.buffer.length > 0) {
      if (this.inThink) {
        const closeMatch = CLOSE_THINK_REGEX.exec(this.buffer);
        if (closeMatch && closeMatch.index !== undefined) {
          this.buffer = this.buffer.slice(closeMatch.index + closeMatch[0].length);
          this.inThink = false;
          this.trimLeadingAfterThink = true;
          continue;
        }
        const partialCloseIdx = getPartialCloseTagIndex(this.buffer);
        this.buffer = partialCloseIdx !== -1 ? this.buffer.slice(partialCloseIdx) : "";
        break;
      }

      const openMatch = OPEN_THINK_REGEX.exec(this.buffer);
      if (openMatch && openMatch.index !== undefined) {
        output += this.formatVisible(this.buffer.slice(0, openMatch.index));
        this.buffer = this.buffer.slice(openMatch.index + openMatch[0].length);
        this.inThink = true;
        continue;
      }

      const partialOpenIdx = getPartialOpenTagIndex(this.buffer);
      if (partialOpenIdx !== -1) {
        output += this.formatVisible(this.buffer.slice(0, partialOpenIdx));
        this.buffer = this.buffer.slice(partialOpenIdx);
        break;
      }

      output += this.formatVisible(this.buffer);
      this.buffer = "";
    }

    return output;
  }

  flush(): string {
    if (this.inThink) {
      this.buffer = "";
      return "";
    }
    const remaining = this.formatVisible(this.buffer);
    this.buffer = "";
    return remaining;
  }

  private formatVisible(text: string): string {
    if (!text) return "";
    let cleaned = text;
    if (this.trimLeadingAfterThink) {
      cleaned = this.hasEmittedVisible
        ? cleaned.replace(/^[ \t]*\n+/, "")
        : cleaned.trimStart();
      if (cleaned.length > 0) {
        this.trimLeadingAfterThink = false;
      }
    }
    if (cleaned.length > 0) {
      this.hasEmittedVisible = true;
    }
    return cleaned;
  }
}
