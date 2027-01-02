"use client";

import { useEffect, useState } from "react";
import { Bell, BellOff, Loader2, Moon, Send } from "lucide-react";
import type { NotificationPreferences } from "@/types";
import { useApp } from "@/context/AppContext";
import { useToast } from "@/context/ToastContext";
import { buildAIHeaders } from "@/lib/aiHeaders";
import { loadUserStyleProfile } from "@/lib/styleStorage";
import { loadAutonomousState } from "@/lib/autonomyEngine";
import {
  createDefaultNotificationPrefs,
  loadNotificationPrefs,
  saveNotificationPrefs,
  showLocalCharacterNotification,
  subscribeBrowserToPush,
  unsubscribeBrowserFromPush,
} from "@/lib/proactiveCheck";
import { getActiveMessageText, cn } from "@/lib/utils";

const THRESHOLD_OPTIONS: Array<{ value: 24 | 48 | 72 | 168; label: string }> = [
  { value: 24, label: "1 Day" },
  { value: 48, label: "2 Days" },
  { value: 72, label: "3 Days" },
  { value: 168, label: "1 Week" },
];

export function NotificationsCard() {
  const { authUser, chats, characters, settings, profile, serverStatus } = useApp();
  const { showToast } = useToast();

  const accountKey = authUser?.id || authUser?.email || "guest";
  const [prefs, setPrefs] = useState<NotificationPreferences>(() =>
    createDefaultNotificationPrefs()
  );
  const [permState, setPermState] = useState<string>("default");
  const [isTesting, setIsTesting] = useState(false);
  const [previewMsg, setPreviewMsg] = useState<{
    charName: string;
    message: string;
    source: string;
  } | null>(null);

  useEffect(() => {
    setPrefs(loadNotificationPrefs(accountKey));
    if (typeof window !== "undefined" && "Notification" in window) {
      setPermState(Notification.permission);
    }
  }, [accountKey]);

  const syncSubscriptionToServer = async (
    nextPrefs: NotificationPreferences,
    subscription?: PushSubscriptionJSON | null
  ) => {
    try {
      const mutedIds = chats
        .filter((c) => c.notificationsMuted)
        .map((c) => c.characterId);
      await fetch("/api/push/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userId: authUser?.id,
          subscription: subscription ?? undefined,
          enabled: nextPrefs.enabled,
          timezone: nextPrefs.timezone,
          inactivityThresholdHours: nextPrefs.inactivityThresholdHours,
          quietHoursEnabled: nextPrefs.quietHoursEnabled,
          quietStartHour: nextPrefs.quietStartHour,
          quietEndHour: nextPrefs.quietEndHour,
          mutedCharacterIds: mutedIds,
        }),
      });
    } catch {
      // Safe local fallback
    }
  };

  const handleToggleEnabled = async () => {
    if (!prefs.enabled) {
      if (typeof window !== "undefined" && "Notification" in window) {
        try {
          const perm = await Notification.requestPermission();
          setPermState(perm);
        } catch {
          // ignore
        }
      }
      const next: NotificationPreferences = { ...prefs, enabled: true };
      saveNotificationPrefs(next, accountKey);
      setPrefs(next);

      const vapidPub = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim() ?? "";
      if (vapidPub && serverStatus.hasCloudPush) {
        const sub = await subscribeBrowserToPush(vapidPub);
        if (sub) {
          await syncSubscriptionToServer(next, sub);
          showToast("Cloud Web Push enabled", "success");
          return;
        }
      }
      showToast("Proactive check-ins enabled (Local/Reopen Mode)", "success");
      return;
    }

    const next: NotificationPreferences = { ...prefs, enabled: false };
    saveNotificationPrefs(next, accountKey);
    setPrefs(next);
    const removedEndpoint = await unsubscribeBrowserFromPush();
    if (removedEndpoint) {
      void fetch("/api/push/subscribe", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ endpoint: removedEndpoint, userId: authUser?.id }),
      }).catch(() => undefined);
    }
    showToast("Character notifications paused", "info");
  };

  const updatePrefs = (patch: Partial<NotificationPreferences>) => {
    const next: NotificationPreferences = { ...prefs, ...patch };
    saveNotificationPrefs(next, accountKey);
    setPrefs(next);
    if (next.enabled && serverStatus.hasCloudPush) {
      void syncSubscriptionToServer(next);
    }
  };

  const handleTestNotification = async () => {
    const sortedChats = [...chats].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    const latestChat = sortedChats[0];
    const targetChar =
      (latestChat ? characters.find((c) => c.id === latestChat.characterId) : null) ??
      characters[0];

    if (!targetChar) {
      showToast("Create or chat with a character first", "info");
      return;
    }

    setIsTesting(true);
    try {
      const styleProfile = loadUserStyleProfile(accountKey);
      const auto = loadAutonomousState(accountKey, targetChar.id);
      const lastMsg = latestChat?.messages[latestChat.messages.length - 1];
      const res = await fetch("/api/proactive-message", {
        method: "POST",
        headers: buildAIHeaders(settings),
        body: JSON.stringify({
          character: {
            name: targetChar.name,
            personality: targetChar.personality ?? targetChar.storyBackground,
            speakingStyle: targetChar.speakingStyle,
            relationship: targetChar.relationship,
            firstMessage: targetChar.firstMessage,
            exampleDialogues: targetChar.exampleDialogues,
          },
          userName: profile.displayName || "you",
          userStyleProfile: styleProfile,
          hoursInactive: prefs.inactivityThresholdHours,
          currentMood: auto.currentMood,
          currentActivity: auto.currentActivity,
          pendingPromises: auto.pendingPromises
            .filter((p) => p.status === "open")
            .map((p) => p.text),
          recentSnippet: lastMsg ? getActiveMessageText(lastMsg).slice(0, 200) : "",
          isTest: true,
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        message?: string;
        source?: string;
      };
      if (!data.ok || !data.message) {
        showToast("Could not generate test notification", "error");
        return;
      }

      setPreviewMsg({
        charName: targetChar.name,
        message: data.message,
        source: data.source || "live",
      });

      const showedBrowser = await showLocalCharacterNotification({
        title: targetChar.name,
        body: data.message,
        icon: targetChar.avatarUrl || "/icons/icon-192.png",
        url: latestChat ? `/chat/${latestChat.id}` : "/chats",
        tag: `opensoul-test-${targetChar.id}`,
      });
      if (showedBrowser) {
        showToast(`Test notification sent from ${targetChar.name}`, "success");
      } else {
        showToast(`${targetChar.name}: "${data.message}"`, "info");
      }
    } catch {
      showToast("Error testing notification", "error");
    } finally {
      setIsTesting(false);
    }
  };

  return (
    <section
      id="notifications"
      className="space-y-4 rounded-3xl border border-white/10 bg-surface-elevated p-5 sm:p-6"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-0.5">
          <h2 className="flex items-center gap-2 font-display text-base font-bold text-slate-50">
            <Bell className="h-4.5 w-4.5 text-accent-hover" />
            Character Notifications
          </h2>
          <p className="text-xs leading-relaxed text-zinc-400">
            Let unmuted characters send one short &ldquo;miss you&rdquo; check-in after quiet inactivity (anti-spam: max 1 ping per cooldown).
          </p>
        </div>

        <span
          className={cn(
            "shrink-0 rounded-full border px-2.5 py-1 text-[10.5px] font-semibold",
            serverStatus.hasCloudPush
              ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
              : "border-accent-border/55 bg-accent-burgundy/40 text-[#EFE0E0]"
          )}
        >
          {serverStatus.hasCloudPush ? "Cloud Push Active" : "Local/Reopen Mode"}
        </span>
      </div>

      {/* Master Toggle */}
      <div className="flex items-center justify-between gap-3 rounded-2xl border border-white/8 bg-surface px-4 py-3">
        <div>
          <p className="text-xs font-semibold text-slate-50">
            Enable Proactive Notifications
          </p>
          <p className="text-[11px] text-zinc-400">
            Browser permission: <span className="capitalize text-zinc-200">{permState}</span>
            {!serverStatus.hasCloudPush && " · fires on app load / reopen until VAPID + Supabase are set"}
          </p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={prefs.enabled}
          onClick={() => void handleToggleEnabled()}
          className={cn(
            "inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-[11px] font-semibold transition",
            prefs.enabled
              ? "border-emerald-500/45 bg-emerald-500/15 text-emerald-300"
              : "border-white/15 bg-surface-elevated text-zinc-400 hover:text-slate-50"
          )}
        >
          {prefs.enabled ? <Bell className="h-3.5 w-3.5" /> : <BellOff className="h-3.5 w-3.5" />}
          {prefs.enabled ? "On" : "Off"}
        </button>
      </div>

      {/* Inactivity Delay Selector */}
      <div className="space-y-1.5">
        <label className="block text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
          Inactivity Delay (Default: 2 Days)
        </label>
        <div className="grid grid-cols-4 gap-1.5">
          {THRESHOLD_OPTIONS.map((opt) => {
            const active = prefs.inactivityThresholdHours === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                onClick={() => updatePrefs({ inactivityThresholdHours: opt.value })}
                className={cn(
                  "rounded-xl border py-2 text-xs font-semibold transition",
                  active
                    ? "border-accent/65 bg-accent-burgundy/60 text-slate-50"
                    : "border-white/10 bg-surface text-zinc-400 hover:text-slate-50"
                )}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Quiet Hours Toggle */}
      <div className="flex items-center justify-between gap-3 rounded-2xl border border-white/8 bg-surface px-4 py-2.5">
        <div className="flex items-center gap-2 text-xs">
          <Moon className="h-4 w-4 text-accent-hover" />
          <div>
            <p className="font-semibold text-zinc-200">Quiet Hours (22:00 – 07:00)</p>
            <p className="text-[10.5px] text-zinc-500">No late-night pings ({prefs.timezone})</p>
          </div>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={prefs.quietHoursEnabled}
          onClick={() => updatePrefs({ quietHoursEnabled: !prefs.quietHoursEnabled })}
          className={cn(
            "rounded-full border px-3 py-1 text-[11px] font-semibold transition",
            prefs.quietHoursEnabled
              ? "border-accent/55 bg-accent-burgundy/50 text-[#EFE0E0]"
              : "border-white/12 bg-surface-elevated text-zinc-400"
          )}
        >
          {prefs.quietHoursEnabled ? "On" : "Off"}
        </button>
      </div>

      {/* Test 2-Day Notification */}
      <div className="space-y-2.5 border-t border-white/8 pt-3">
        <button
          type="button"
          disabled={isTesting}
          onClick={() => void handleTestNotification()}
          className="inline-flex w-full items-center justify-center gap-2 rounded-2xl border border-accent/60 bg-linear-to-r from-accent-primary to-accent px-4 py-2.5 text-xs font-semibold text-slate-50 transition hover:brightness-110 disabled:opacity-60 sm:w-auto"
        >
          {isTesting ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <Send className="h-3.5 w-3.5" />
          )}
          <span>Test 2-Day Notification</span>
        </button>

        {previewMsg && (
          <div className="rounded-2xl border border-white/10 bg-surface px-3.5 py-2.5 text-xs">
            <div className="flex items-center justify-between gap-2 text-[10.5px] text-zinc-400">
              <span className="font-semibold text-[#EFE0E0]">
                {previewMsg.charName}
              </span>
              <span className="uppercase">{previewMsg.source}</span>
            </div>
            <p className="mt-1 leading-relaxed text-zinc-100">
              {previewMsg.message}
            </p>
          </div>
        )}
      </div>
    </section>
  );
}
