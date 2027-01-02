"use client";

import { useEffect, useRef } from "react";
import { useApp } from "@/context/AppContext";
import { buildAIHeaders } from "@/lib/aiHeaders";
import { loadUserStyleProfile } from "@/lib/styleStorage";
import { loadAutonomousState } from "@/lib/autonomyEngine";
import {
  findEligibleProactiveChat,
  loadNotificationPrefs,
  saveNotificationPrefs,
  showLocalCharacterNotification,
} from "@/lib/proactiveCheck";
import { uid } from "@/lib/utils";

/**
 * Lightweight once-on-load / visibilitychange proactive check (zero polling!).
 * Appends at most 1 proactive assistant message when an unmuted character has
 * been idle >= thresholdHours (default 48h) and wasn't pinged within cooldown.
 */
export function ProactiveCheckRunner() {
  const {
    isHydrated,
    isAuthenticated,
    authUser,
    chats,
    characters,
    settings,
    profile,
    setChatMessages,
    updateChatSettings,
  } = useApp();

  const runningRef = useRef(false);
  const lastRunKeyRef = useRef<string>("");

  const chatsRef = useRef(chats);
  chatsRef.current = chats;
  const charsRef = useRef(characters);
  charsRef.current = characters;
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const profileRef = useRef(profile);
  profileRef.current = profile;

  useEffect(() => {
    if (!isHydrated || !isAuthenticated) return;
    const accountKey = authUser?.id || authUser?.email || "guest";

    const runCheck = async (trigger: "mount" | "visibility") => {
      if (runningRef.current) return;
      const runKey = `${accountKey}:${trigger}:${Math.floor(Date.now() / 60_000)}`;
      if (lastRunKeyRef.current === runKey) return;

      const prefs = loadNotificationPrefs(accountKey);
      const candidate = findEligibleProactiveChat(
        chatsRef.current,
        charsRef.current,
        prefs
      );
      if (!candidate) return;

      runningRef.current = true;
      lastRunKeyRef.current = runKey;

      try {
        const styleProfile = loadUserStyleProfile(accountKey);
        const auto = loadAutonomousState(accountKey, candidate.character.id);
        const res = await fetch("/api/proactive-message", {
          method: "POST",
          headers: buildAIHeaders(settingsRef.current),
          body: JSON.stringify({
            character: {
              name: candidate.character.name,
              personality:
                candidate.character.personality ?? candidate.character.storyBackground,
              speakingStyle: candidate.character.speakingStyle,
              relationship: candidate.character.relationship,
              firstMessage: candidate.character.firstMessage,
              exampleDialogues: candidate.character.exampleDialogues,
            },
            userName: profileRef.current.displayName || "you",
            userStyleProfile: styleProfile,
            hoursInactive: candidate.hoursInactive,
            currentMood: auto.currentMood,
            currentActivity: auto.currentActivity,
            pendingPromises: auto.pendingPromises
              .filter((p) => p.status === "open")
              .map((p) => p.text),
            recentSnippet: candidate.recentSnippet,
          }),
        });
        if (!res.ok) return;
        const data = (await res.json()) as { ok?: boolean; message?: string };
        if (!data.ok || !data.message?.trim()) return;

        const nowIso = new Date().toISOString();
        setChatMessages(candidate.chat.id, (prev) => [
          ...prev,
          {
            id: uid("msg"),
            role: "assistant",
            variants: [data.message!.trim()],
            activeVariantIndex: 0,
            createdAt: nowIso,
            updatedAt: nowIso,
            isProactive: true,
          },
        ]);
        updateChatSettings(candidate.chat.id, {
          lastProactivePingAt: nowIso,
          hasUnreadProactive: true,
        });
        saveNotificationPrefs({ ...prefs, lastCheckedAt: nowIso }, accountKey);

        await showLocalCharacterNotification({
          title: candidate.character.name,
          body: data.message.trim(),
          icon: candidate.character.avatarUrl || "/icons/icon-192.png",
          url: `/chat/${candidate.chat.id}`,
          tag: `opensoul-proactive-${candidate.character.id}`,
        });
      } catch {
        // Silent failure so app boot never breaks
      } finally {
        runningRef.current = false;
      }
    };

    void runCheck("mount");

    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        void runCheck("visibility");
      }
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, [isHydrated, isAuthenticated, authUser?.id, authUser?.email, setChatMessages, updateChatSettings]);

  return null;
}
