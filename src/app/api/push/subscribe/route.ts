import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdminClient } from "@/lib/webPush";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface SubscribeBody {
  userId?: string;
  subscription?: {
    endpoint?: string;
    keys?: {
      p256dh?: string;
      auth?: string;
    };
  };
  timezone?: string;
  inactivityThresholdHours?: number;
  quietHoursEnabled?: boolean;
  quietStartHour?: number;
  quietEndHour?: number;
  mutedCharacterIds?: string[];
  enabled?: boolean;
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as SubscribeBody;
    const userId = body.userId?.trim() || "";
    const endpoint = body.subscription?.endpoint?.trim() || "";
    const p256dh = body.subscription?.keys?.p256dh?.trim() || "";
    const auth = body.subscription?.keys?.auth?.trim() || "";

    const admin = getSupabaseAdminClient();
    if (!admin || !userId || !endpoint || !p256dh || !auth) {
      return NextResponse.json({
        ok: true,
        saved: "local_only",
      });
    }

    const now = new Date().toISOString();
    const { error: subError } = await admin.from("push_subscriptions").upsert(
      {
        user_id: userId,
        endpoint,
        p256dh,
        auth,
        updated_at: now,
      },
      { onConflict: "endpoint" }
    );
    if (subError) {
      return NextResponse.json({ ok: false, error: subError.message }, { status: 500 });
    }

    const threshold =
      body.inactivityThresholdHours === 24 ||
      body.inactivityThresholdHours === 48 ||
      body.inactivityThresholdHours === 72 ||
      body.inactivityThresholdHours === 168
        ? body.inactivityThresholdHours
        : 48;

    await admin.from("notification_preferences").upsert(
      {
        user_id: userId,
        enabled: body.enabled !== false,
        inactivity_threshold_hours: threshold,
        quiet_hours_enabled: body.quietHoursEnabled !== false,
        quiet_start_hour:
          typeof body.quietStartHour === "number" ? body.quietStartHour : 22,
        quiet_end_hour:
          typeof body.quietEndHour === "number" ? body.quietEndHour : 7,
        timezone: body.timezone?.trim() || "Asia/Jakarta",
        muted_character_ids: Array.isArray(body.mutedCharacterIds)
          ? body.mutedCharacterIds.filter((s): s is string => typeof s === "string")
          : [],
        updated_at: now,
      },
      { onConflict: "user_id" }
    );

    return NextResponse.json({ ok: true, saved: "cloud" });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to save subscription";
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const body = (await req.json().catch(() => ({}))) as {
      endpoint?: string;
      userId?: string;
    };
    const admin = getSupabaseAdminClient();
    if (!admin) {
      return NextResponse.json({ ok: true, saved: "local_only" });
    }

    if (body.endpoint?.trim()) {
      await admin
        .from("push_subscriptions")
        .delete()
        .eq("endpoint", body.endpoint.trim());
    } else if (body.userId?.trim()) {
      await admin
        .from("push_subscriptions")
        .delete()
        .eq("user_id", body.userId.trim());
    }

    return NextResponse.json({ ok: true, saved: "cloud" });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to remove subscription";
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
