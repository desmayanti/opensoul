import { NextRequest, NextResponse } from "next/server";
import {
  getSupabaseAdminClient,
  getWebPushClient,
  isInQuietHours,
} from "@/lib/webPush";
import { generateProactiveMessage } from "@/lib/proactiveGenerator";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface PrefRow {
  user_id: string;
  enabled: boolean;
  inactivity_threshold_hours: number;
  quiet_hours_enabled: boolean;
  quiet_start_hour: number;
  quiet_end_hour: number;
  timezone: string;
  muted_character_ids: string[] | null;
}

interface SessionRow {
  id: string;
  user_id: string;
  character_id: string;
  last_user_message_at: string | null;
  last_proactive_ping_at: string | null;
  notifications_muted: boolean | null;
}

interface SubscriptionRow {
  id: string;
  user_id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
}

interface CharacterRow {
  id: string;
  name: string;
  avatar_url: string | null;
  story_background: string | null;
  first_message: string | null;
  speaking_style?: string | null;
  personality?: string | null;
  relationship?: string | null;
  example_dialogues?: string | null;
}

export async function GET(req: NextRequest) {
  const cronSecret = process.env.CRON_SECRET?.trim() ?? "";
  if (cronSecret) {
    const authHeader = req.headers.get("authorization") ?? "";
    if (authHeader !== `Bearer ${cronSecret}`) {
      return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
    }
  }

  const admin = getSupabaseAdminClient();
  const webpush = getWebPushClient();
  if (!admin || !webpush) {
    return NextResponse.json({
      ok: true,
      skipped: true,
      reason: "Supabase or VAPID not configured",
    });
  }

  try {
    const now = new Date();
    const nowMs = now.getTime();
    let sent = 0;
    let cleanedDead = 0;

    const { data: prefs, error: prefErr } = await admin
      .from("notification_preferences")
      .select("*")
      .eq("enabled", true);

    if (prefErr || !prefs) {
      return NextResponse.json({ ok: true, sent: 0, reason: prefErr?.message ?? "No prefs" });
    }

    for (const pref of prefs as PrefRow[]) {
      if (
        pref.quiet_hours_enabled &&
        isInQuietHours(
          now,
          pref.timezone || "Asia/Jakarta",
          pref.quiet_start_hour ?? 22,
          pref.quiet_end_hour ?? 7
        )
      ) {
        continue;
      }

      const thresholdHours = Math.max(24, Number(pref.inactivity_threshold_hours || 48));
      const thresholdMs = thresholdHours * 3_600_000;
      const cooldownMs = 48 * 3_600_000;
      const mutedSet = new Set(pref.muted_character_ids ?? []);

      const { data: sessions } = await admin
        .from("chat_sessions")
        .select("id, user_id, character_id, last_user_message_at, last_proactive_ping_at, notifications_muted")
        .eq("user_id", pref.user_id)
        .order("last_user_message_at", { ascending: false });

      if (!sessions || sessions.length === 0) continue;

      // Anti-spam cap: pick at most 1 eligible character (most recently active first)
      const candidate = (sessions as SessionRow[]).find((s) => {
        if (s.notifications_muted || mutedSet.has(s.character_id)) return false;
        if (!s.last_user_message_at) return false;
        const lastUserMs = Date.parse(s.last_user_message_at);
        if (!Number.isFinite(lastUserMs) || nowMs - lastUserMs < thresholdMs) return false;
        if (s.last_proactive_ping_at) {
          const lastPingMs = Date.parse(s.last_proactive_ping_at);
          if (Number.isFinite(lastPingMs) && nowMs - lastPingMs < cooldownMs) return false;
        }
        return true;
      });
      if (!candidate) continue;

      const { data: subs } = await admin
        .from("push_subscriptions")
        .select("id, user_id, endpoint, p256dh, auth")
        .eq("user_id", pref.user_id);
      if (!subs || subs.length === 0) continue;

      const { data: charRow } = await admin
        .from("characters")
        .select("id, name, avatar_url, story_background, first_message")
        .eq("id", candidate.character_id)
        .maybeSingle();

      const char = charRow as CharacterRow | null;
      const charName = char?.name || "Your character";
      const hoursInactive = Math.round(
        (nowMs - Date.parse(candidate.last_user_message_at || now.toISOString())) / 3_600_000
      );

      const generated = await generateProactiveMessage({
        character: {
          name: charName,
          personality: char?.personality ?? char?.story_background ?? "",
          speakingStyle: char?.speaking_style ?? "",
          relationship: char?.relationship ?? "",
          firstMessage: char?.first_message ?? "",
          exampleDialogues: char?.example_dialogues ?? "",
        },
        hoursInactive,
      });

      // Persist the proactive message into chat_messages so opening the notification shows it immediately
      await admin.from("chat_messages").insert({
        session_id: candidate.id,
        role: "assistant",
        content: generated.message,
        metadata: { isProactive: true },
        created_at: now.toISOString(),
      });

      const payload = JSON.stringify({
        title: charName,
        body: generated.message,
        icon: char?.avatar_url || "/icons/icon-192.png",
        badge: "/icons/icon-192.png",
        url: `/chat/${candidate.id}`,
        tag: `opensoul-proactive-${candidate.character_id}`,
      });

      let deliveredAny = false;
      for (const sub of subs as SubscriptionRow[]) {
        try {
          await webpush.sendNotification(
            {
              endpoint: sub.endpoint,
              keys: { p256dh: sub.p256dh, auth: sub.auth },
            },
            payload
          );
          deliveredAny = true;
        } catch (err) {
          const statusCode = (err as { statusCode?: number })?.statusCode;
          if (statusCode === 404 || statusCode === 410) {
            await admin.from("push_subscriptions").delete().eq("id", sub.id);
            cleanedDead += 1;
          }
        }
      }

      if (deliveredAny) {
        await admin
          .from("chat_sessions")
          .update({ last_proactive_ping_at: now.toISOString() })
          .eq("id", candidate.id);
        sent += 1;
      }
    }

    return NextResponse.json({ ok: true, sent, cleanedDead });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Cron execution failed";
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
