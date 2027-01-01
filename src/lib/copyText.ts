/**
 * Cleanly removes inline roleplay markdown emphasis markers (`*` and `**`)
 * while preserving punctuation, quotes, apostrophes, and line breaks so copied
 * text pastes cleanly into Google Translate or notes.
 */
export function stripRoleplayFormatting(text: string): string {
  if (!text) return "";
  return text
    .replace(/\*\*([^*\n]+?)\*\*/g, "$1")
    .replace(/\*([^*\n]+?)\*/g, "$1")
    .replace(/\*{1,2}/g, "")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/**
 * Copies text reliably on desktop browsers, Android Chrome PWAs, and older
 * WebViews using navigator.clipboard with a hidden textarea execCommand fallback.
 */
export async function copyToClipboard(text: string): Promise<boolean> {
  if (typeof window === "undefined") return false;

  if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fall through to execCommand fallback
    }
  }

  try {
    const textarea = document.createElement("textarea");
    textarea.value = text;
    textarea.setAttribute("readonly", "");
    textarea.style.position = "fixed";
    textarea.style.top = "-9999px";
    textarea.style.left = "-9999px";
    textarea.style.opacity = "0";
    document.body.appendChild(textarea);
    textarea.focus();
    textarea.select();
    textarea.setSelectionRange(0, text.length);
    const ok = document.execCommand("copy");
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

export function buildGoogleTranslateUrl(text: string, targetLang = "id"): string {
  const snippet = text.slice(0, 1500);
  return `https://translate.google.com/?sl=auto&tl=${encodeURIComponent(targetLang)}&text=${encodeURIComponent(snippet)}`;
}
