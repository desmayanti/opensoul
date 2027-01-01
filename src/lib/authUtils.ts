import type { UserProfile } from "@/types";

export const PERSONALITY_TRAITS: string[] = [
  "Sarcastic",
  "Calm",
  "Loyal",
  "Chaotic",
  "Dominant",
  "Soft",
  "Stubborn",
  "Flirty",
  "Cold",
  "Introvert",
  "Extrovert",
];

function makeAvatarSvgDataUri(bgTop: string, bgBottom: string, accent: string, symbol: string): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="${bgTop}"/><stop offset="100%" stop-color="${bgBottom}"/></linearGradient><radialGradient id="r" cx="50%" cy="35%" r="55%"><stop offset="0%" stop-color="${accent}" stop-opacity="0.45"/><stop offset="100%" stop-color="${accent}" stop-opacity="0"/></radialGradient></defs><rect width="256" height="256" rx="128" fill="url(#g)"/><rect width="256" height="256" rx="128" fill="url(#r)"/>${symbol}</svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

export const DEFAULT_AVATAR_PRESETS: Array<{ id: string; label: string; url: string }> = [
  {
    id: "crimson-moon",
    label: "Crimson Moon",
    url: makeAvatarSvgDataUri(
      "#2a0808",
      "#070709",
      "#991b1b",
      `<circle cx="128" cy="118" r="56" fill="#7f1d1d" fill-opacity="0.55"/><path d="M148 70a52 52 0 1 0 0 96 40 40 0 1 1 0-96z" fill="#e5d5d5"/>`
    ),
  },
  {
    id: "obsidian-rose",
    label: "Dark Velvet",
    url: makeAvatarSvgDataUri(
      "#1c0a0d",
      "#070709",
      "#8b0000",
      `<path d="M128 54c24 30 50 56 50 88a50 50 0 0 1-100 0c0-32 26-58 50-88z" fill="#991b1b" fill-opacity="0.85"/><path d="M128 92c13 18 25 32 25 50a25 25 0 0 1-50 0c0-18 12-32 25-50z" fill="#f1dfdf" fill-opacity="0.88"/>`
    ),
  },
  {
    id: "garnet-silhouette",
    label: "Garnet Dusk",
    url: makeAvatarSvgDataUri(
      "#360909",
      "#0a0708",
      "#b91c1c",
      `<circle cx="128" cy="100" r="34" fill="#d9c6c6" fill-opacity="0.9"/><path d="M62 214c8-40 34-62 66-62s58 22 66 62" fill="#7f1d1d" fill-opacity="0.92"/>`
    ),
  },
  {
    id: "night-crown",
    label: "Nocturne",
    url: makeAvatarSvgDataUri(
      "#180909",
      "#070709",
      "#7f1d1d",
      `<polygon points="128,58 148,108 196,90 168,148 184,186 128,164 72,186 88,148 60,90 108,108" fill="#991b1b" fill-opacity="0.85" stroke="#e2b8b8" stroke-width="4" stroke-linejoin="round"/>`
    ),
  },
];

export function sanitizeNextPath(next: string | null | undefined): string {
  if (!next) return "/";
  const trimmed = next.trim();
  if (
    !trimmed.startsWith("/") ||
    trimmed.startsWith("//") ||
    trimmed.includes("\\") ||
    /[\u0000-\u001f]/.test(trimmed) ||
    trimmed.startsWith("/auth") ||
    trimmed.startsWith("/onboarding")
  ) {
    return "/";
  }
  return trimmed;
}

export function buildHandleFromName(name: string, email: string): string {
  const source = name.trim() || email.split("@")[0] || "wanderer";
  const slug = source
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "")
    .slice(0, 22);
  return `@${slug || "wanderer"}`;
}

export function generatePasswordSalt(byteLength = 16): string {
  if (typeof crypto !== "undefined" && typeof crypto.getRandomValues === "function") {
    const bytes = new Uint8Array(byteLength);
    crypto.getRandomValues(bytes);
    return Array.from(bytes)
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
  }
  return `${Date.now().toString(16)}${Math.random().toString(16).slice(2, 18)}`;
}

async function sha256Hex(input: string): Promise<string> {
  if (typeof crypto !== "undefined" && crypto.subtle) {
    const encoded = new TextEncoder().encode(input);
    const buffer = await crypto.subtle.digest("SHA-256", encoded);
    return Array.from(new Uint8Array(buffer))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
  }
  // Deterministic fallback only if Web Crypto subtle digest is unavailable
  let h1 = 0xdeadbeef ^ input.length;
  let h2 = 0x41c6ce57 ^ input.length;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  return `${(h1 >>> 0).toString(16)}${(h2 >>> 0).toString(16)}`;
}

export async function hashPasswordLocal(password: string, salt: string): Promise<string> {
  return sha256Hex(`${salt}:${password}:opensoul_v1`);
}

export async function verifyPasswordLocal(
  password: string,
  expectedHash: string,
  salt: string,
  legacyEmailFallback?: string
): Promise<{ ok: boolean; needsRehash: boolean }> {
  if (!expectedHash) return { ok: false, needsRehash: false };
  if (salt) {
    const computed = await hashPasswordLocal(password, salt);
    return { ok: computed === expectedHash, needsRehash: false };
  }
  // Backward-compatible check for pre-salt local accounts (previously salted with normalized email)
  if (legacyEmailFallback) {
    const legacyComputed = await hashPasswordLocal(password, legacyEmailFallback.trim().toLowerCase());
    if (legacyComputed === expectedHash) {
      return { ok: true, needsRehash: true };
    }
  }
  return { ok: false, needsRehash: false };
}

export function isValidEmail(email: string): boolean {
  const clean = email.trim().toLowerCase();
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(clean);
}

/**
 * Formats onboarding / profile fields into a rich, concise roleplay persona summary
 * injected into every AI character's system prompt automatically.
 */
export function buildPersonaDescriptionFromProfile(
  profile: Pick<UserProfile, "age" | "pronouns" | "personalityTraits" | "personalityCustom" | "bio">
): string {
  const parts: string[] = [];
  if (profile.age) {
    parts.push(`Age: ${profile.age}.`);
  }
  if (profile.pronouns?.trim()) {
    parts.push(`Pronouns: ${profile.pronouns.trim()}.`);
  }
  const traits = [
    ...(profile.personalityTraits ?? []),
    ...(profile.personalityCustom?.trim() ? [profile.personalityCustom.trim()] : []),
  ];
  if (traits.length > 0) {
    parts.push(`Personality: ${traits.join(", ")}.`);
  }
  if (profile.bio?.trim()) {
    parts.push(profile.bio.trim());
  }
  return parts.join(" ");
}
