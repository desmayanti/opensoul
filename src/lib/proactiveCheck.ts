import type { Character, ChatThread, NotificationPreferences } from "@/types";
import { getActiveMessageText } from "@/lib/utils";

const PREFS_PREFIX = "opensoul_notif_prefs_v1:";
const COOLDOWN_HOURS = 48;

function normKey(accountKey?: string | null): string {
  return (accountKey ?? "").trim().toLowerCase() || "guest";
}

function isBrowser(): boolean {
  return typeof window !== "undefined" && typeof window.localStorage !== "undefined";
}

function detectTimezone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "Asia/Jakarta";
  } catch {
    return "Asia/Jakarta";
  }
}

export function createDefaultNotificationPrefs(): NotificationPreferences {
  return {
    enabled: false,
    inactivityThresholdHours: 48,
    quietHoursEnabled: true,
    quietStartHour: 22,
    quietEndHour: 7,
    timezone: detectTimezone(),
  };
}

export function loadNotificationPrefs(
  accountKey?: string | null
): NotificationPreferences {
  const base = createDefaultNotificationPrefs();
  if (!isBrowser()) return base;
  try {
    const raw = window.localStorage.getItem(`${PREFS_PREFIX}${normKey(accountKey)}`);
    if (!raw) return base;
    const obj = JSON.parse(raw) as Partial<NotificationPreferences>;
    const threshold =
      obj.inactivityThresholdHours === 24 ||
      obj.inactivityThresholdHours === 48 ||
      obj.inactivityThresholdHours === 72 ||
      obj.inactivityThresholdHours === 168
        ? obj.inactivityThresholdHours
        : 48;
    return {
      enabled: Boolean(obj.enabled),
      inactivityThresholdHours: threshold,
      quietHoursEnabled: obj.quietHoursEnabled !== false,
      quietStartHour:
        typeof obj.quietStartHour === "number" ? obj.quietStartHour : 22,
      quietEndHour: typeof obj.quietEndHour === "number" ? obj.quietEndHour : 7,
      timezone:
        typeof obj.timezone === "string" && obj.timezone.trim()
          ? obj.timezone
          : base.timezone,
      ...(typeof obj.lastCheckedAt === "string" ? { lastCheckedAt: obj.lastCheckedAt } : {}),
    };
  } catch {
    return base;
  }
}

export function saveNotificationPrefs(
  prefs: NotificationPreferences,
  accountKey?: string | null
): NotificationPreferences {
  if (isBrowser()) {
    try {
      window.localStorage.setItem(
        `${PREFS_PREFIX}${normKey(accountKey)}`,
        JSON.stringify(prefs)
      );
    } catch {
      // Ignore quota / privacy errors safely
    }
  }
  return prefs;
}

export function isInLocalQuietHours(
  prefs: NotificationPreferences,
  now = new Date()
): boolean {
  if (!prefs.quietHoursEnabled) return false;
  let currentHour = now.getHours();
  try {
    const formatted = new Intl.DateTimeFormat("en-US", {
      timeZone: prefs.timezone || "Asia/Jakarta",
      hour: "2-digit",
      hour12: false,
    }).format(now);
    const parsed = Number.parseInt(formatted, 10);
    if (Number.isFinite(parsed)) currentHour = parsed % 24;
  } catch {
    // keep local hour fallback
  }
  const s = ((prefs.quietStartHour % 24) + 24) % 24;
  const e = ((prefs.quietEndHour % 24) + 24) % 24;
  if (s === e) return false;
  if (s < e) return currentHour >= s && currentHour < e;
  return currentHour >= s || currentHour < e;
}

export interface EligibleProactiveCandidate {
  chat: ChatThread;
  character: Character;
  hoursInactive: number;
  recentSnippet: string;
}

/**
 * Picks at most 1 unmuted eligible chat idle >= inactivityThresholdHours
 * and outside the 48h cooldown window (most recently active first).
 */
export function findEligibleProactiveChat(
  chats: ChatThread[],
  characters: Character[],
  prefs: NotificationPreferences,
  nowMs = Date.now()
): EligibleProactiveCandidate | null {
  if (!prefs.enabled) return null;
  if (isInLocalQuietHours(prefs, new Date(nowMs))) return null;

  const thresholdMs = prefs.inactivityThresholdHours * 3_600_000;
  const cooldownMs = COOLDOWN_HOURS * 3_600_000;
  const charMap = new Map(characters.map((c) => [c.id, c]));

  const sorted = [...chats].sort((a, b) => {
    const ta = Date.parse(a.lastUserMessageAt || a.updatedAt || "");
    const tb = Date.parse(b.lastUserMessageAt || b.updatedAt || "");
    return (Number.isFinite(tb) ? tb : 0) - (Number.isFinite(ta) ? ta : 0);
  });

  for (const chat of sorted) {
    if (chat.notificationsMuted) continue;
    const character = charMap.get(chat.characterId);
    if (!character) continue;

    const lastUserIso = chat.lastUserMessageAt || chat.updatedAt;
    const lastUserMs = Date.parse(lastUserIso);
    if (!Number.isFinite(lastUserMs)) continue;
    const elapsedMs = nowMs - lastUserMs;
    if (elapsedMs < thresholdMs) continue;

    if (chat.lastProactivePingAt) {
      const lastPingMs = Date.parse(chat.lastProactivePingAt);
      if (Number.isFinite(lastPingMs) && nowMs - lastPingMs < cooldownMs) continue;
    }

    const lastMsg = chat.messages[chat.messages.length - 1];
    return {
      chat,
      character,
      hoursInactive: Math.max(prefs.inactivityThresholdHours, Math.round(elapsedMs / 3_600_000)),
      recentSnippet: lastMsg ? getActiveMessageText(lastMsg).slice(0, 200) : "",
    };
  }

  return null;
}

/**
 * Displays a local browser notification via the active Service Worker when
 * permission is granted (falls back silently if unsupported/denied).
 */
export async function showLocalCharacterNotification(params: {
  title: string;
  body: string;
  icon?: string;
  url?: string;
  tag?: string;
}): Promise<boolean> {
  if (typeof window === "undefined" || !("Notification" in window)) return false;
  if (Notification.permission !== "granted") return false;

  const opts: NotificationOptions & { renotify?: boolean } = {
    body: params.body,
    icon: params.icon || "/icons/icon-192.png",
    badge: "/icons/icon-192.png",
    tag: params.tag || "opensoul-proactive",
    renotify: true,
    data: { url: params.url || "/chats" },
  };

  try {
    if ("serviceWorker" in navigator) {
      const reg = await navigator.serviceWorker.ready;
      await reg.showNotification(params.title, opts);
      return true;
    }
    new Notification(params.title, opts);
    return true;
  } catch {
    return false;
  }
}

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = window.atob(base64);
  const buffer = new ArrayBuffer(raw.length);
  const out = new Uint8Array(buffer);
  for (let i = 0; i < raw.length; i += 1) {
    out[i] = raw.charCodeAt(i);
  }
  return out;
}

export async function subscribeBrowserToPush(
  vapidPublicKey: string
): Promise<PushSubscriptionJSON | null> {
  if (
    typeof window === "undefined" ||
    !vapidPublicKey.trim() ||
    !("serviceWorker" in navigator) ||
    !("PushManager" in window)
  ) {
    return null;
  }
  try {
    const reg = await navigator.serviceWorker.ready;
    const existing = await reg.pushManager.getSubscription();
    if (existing) return existing.toJSON();
    const created = await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(vapidPublicKey.trim()),
    });
    return created.toJSON();
  } catch {
    return null;
  }
}

export async function unsubscribeBrowserFromPush(): Promise<string | null> {
  if (typeof window === "undefined" || !("serviceWorker" in navigator)) return null;
  try {
    const reg = await navigator.serviceWorker.ready;
    const existing = await reg.pushManager.getSubscription();
    if (!existing) return null;
    const endpoint = existing.endpoint;
    await existing.unsubscribe();
    return endpoint;
  } catch {
    return null;
  }
}
