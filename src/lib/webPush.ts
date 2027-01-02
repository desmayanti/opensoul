import * as webpush from "web-push";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

export interface VapidConfigStatus {
  configured: boolean;
  publicKey: string;
  privateKey: string;
  subject: string;
}

export function getVapidConfig(): VapidConfigStatus {
  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim() ?? "";
  const privateKey = process.env.VAPID_PRIVATE_KEY?.trim() ?? "";
  const subject =
    process.env.VAPID_SUBJECT?.trim() || "mailto:admin@opensoul.app";
  return {
    configured: Boolean(publicKey && privateKey),
    publicKey,
    privateKey,
    subject,
  };
}

let vapidInitialized = false;

/**
 * Safely returns a configured `web-push` module when VAPID env vars exist,
 * or `null` when unconfigured (never throws during Next.js build).
 */
export function getWebPushClient(): typeof webpush | null {
  const cfg = getVapidConfig();
  if (!cfg.configured) return null;
  if (!vapidInitialized) {
    try {
      webpush.setVapidDetails(cfg.subject, cfg.publicKey, cfg.privateKey);
      vapidInitialized = true;
    } catch {
      return null;
    }
  }
  return webpush;
}

/**
 * Server-only Supabase admin client using `SUPABASE_SERVICE_ROLE_KEY`.
 * Returns `null` cleanly if Supabase admin env vars are not configured.
 */
export function getSupabaseAdminClient(): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() ?? "";
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ?? "";
  if (!url || !serviceKey) return null;
  return createClient(url, serviceKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
}

/**
 * Checks whether the given timestamp falls inside user quiet hours
 * (supports overnight spans such as 22:00 -> 07:00) in their timezone.
 */
export function isInQuietHours(
  date: Date,
  timezone = "Asia/Jakarta",
  startHour = 22,
  endHour = 7
): boolean {
  let currentHour = date.getHours();
  try {
    const formatted = new Intl.DateTimeFormat("en-US", {
      timeZone: timezone || "Asia/Jakarta",
      hour: "2-digit",
      hour12: false,
    }).format(date);
    const parsed = Number.parseInt(formatted, 10);
    if (Number.isFinite(parsed)) {
      currentHour = parsed % 24;
    }
  } catch {
    // Fallback to server UTC hour if invalid IANA timezone
    currentHour = date.getUTCHours();
  }

  const s = ((Math.floor(startHour) % 24) + 24) % 24;
  const e = ((Math.floor(endHour) % 24) + 24) % 24;
  if (s === e) return false;
  if (s < e) {
    return currentHour >= s && currentHour < e;
  }
  return currentHour >= s || currentHour < e;
}

/**
 * Cleans an AI proactive notification line for lockscreen display:
 * strips surrounding quotes, markdown `*` asterisks, backticks, and extra newlines.
 */
export function sanitizeNotificationText(raw: string): string {
  const cleaned = raw
    .replace(/\*+/g, "")
    .replace(/`+/g, "")
    .replace(/\r?\n+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^["“‘']+|["”’']+$/g, "")
    .trim();
  return cleaned.length > 180 ? `${cleaned.slice(0, 177).trimEnd()}...` : cleaned;
}
