"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import {
  Bell,
  BellOff,
  Brain,
  Cpu,
  Loader2,
  MessageSquarePlus,
  RefreshCw,
  RotateCcw,
  Settings,
  Sliders,
  Sparkles,
  Tag,
  UserCheck,
  X,
} from "lucide-react";
import type {
  ActiveSceneState,
  AIProvider,
  AutonomousCharacterState,
  ChatThread,
  RelationshipMemoryRecord,
  ResponseLength,
  StoryMemoryEvent,
  UserStyleProfile,
  VibeMode,
  WorldMemoryEntity,
} from "@/types";
import { MODEL_OPTIONS } from "@/data/seed";
import { VIBE_CONFIGS } from "@/lib/promptBuilder";
import { getConfidenceLabel } from "@/lib/styleAnalyzer";
import { useApp } from "@/context/AppContext";
import { Avatar } from "@/components/Avatar";
import { ResponseLengthToggle } from "@/components/ResponseLengthToggle";
import { cn } from "@/lib/utils";

const MemoryInspector = dynamic(
  () => import("@/components/MemoryInspector").then((m) => m.MemoryInspector),
  { ssr: false }
);

type ChatSettingsPatch = Partial<
  Pick<
    ChatThread,
    | "title"
    | "personaId"
    | "vibeMode"
    | "temperature"
    | "modelOverride"
    | "providerOverride"
    | "pinnedMemory"
    | "autoSummary"
    | "memoryUpdatedAt"
    | "lastSummaryUserCount"
    | "activeScene"
    | "lastConsolidationUserCount"
    | "lastUserMessageAt"
    | "lastProactivePingAt"
    | "notificationsMuted"
    | "hasUnreadProactive"
  >
>;

interface QuickSettingsDrawerProps {
  open: boolean;
  onClose: () => void;
  chat: ChatThread;
  isDraft?: boolean;
  lastModeLabel: "live" | "demo" | null;
  activeModelLabel: string;
  styleProfile?: UserStyleProfile | null;
  onChangeResponseLength?: (next: ResponseLength) => void;
  storyEvents?: StoryMemoryEvent[];
  worldEntities?: WorldMemoryEntity[];
  relationship?: RelationshipMemoryRecord;
  activeScene?: ActiveSceneState;
  autonomousState?: AutonomousCharacterState;
  onUpdateStory?: (next: StoryMemoryEvent[]) => void;
  onUpdateWorld?: (next: WorldMemoryEntity[]) => void;
  onUpdateRelationship?: (next: RelationshipMemoryRecord) => void;
  onUpdateScene?: (next: ActiveSceneState) => void;
  onUpdateAutonomy?: (next: AutonomousCharacterState) => void;
  isRefreshingMemory?: boolean;
  onRefreshMemory?: () => void;
  onUpdateSettings?: (patch: ChatSettingsPatch) => void;
  onStartNewStoryline: () => void;
  onResetChat: () => void;
}

export function QuickSettingsDrawer({
  open,
  onClose,
  chat,
  isDraft = false,
  lastModeLabel,
  activeModelLabel,
  styleProfile,
  onChangeResponseLength,
  storyEvents,
  worldEntities,
  relationship,
  activeScene,
  autonomousState,
  onUpdateStory,
  onUpdateWorld,
  onUpdateRelationship,
  onUpdateScene,
  onUpdateAutonomy,
  isRefreshingMemory = false,
  onRefreshMemory,
  onUpdateSettings,
  onStartNewStoryline,
  onResetChat,
}: QuickSettingsDrawerProps) {
  const { personas, settings, updateChatSettings } = useApp();

  if (!open) return null;

  const applySetting = (patch: ChatSettingsPatch) => {
    if (onUpdateSettings) {
      onUpdateSettings(patch);
    } else {
      updateChatSettings(chat.id, patch);
    }
  };

  const selectedModel = chat.modelOverride ?? settings.model;
  const selectedProvider: AIProvider = chat.providerOverride ?? settings.provider;

  return (
    <div
      className="fixed inset-0 z-60 flex justify-end bg-black/70"
      onClick={onClose}
    >
      <aside
        onClick={(e) => e.stopPropagation()}
        className="flex h-full w-full max-w-sm flex-col border-l border-white/10 bg-[#0B0B0E]/95"
      >
        <div className="flex items-center justify-between border-b border-white/8 px-5 py-4">
          <div className="flex items-center gap-2">
            <Sliders className="h-4.5 w-4.5 text-accent-hover" />
            <h2 className="font-display text-base font-bold text-slate-50">
              Scene Settings
            </h2>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() =>
                applySetting({ notificationsMuted: !chat.notificationsMuted })
              }
              aria-label={
                chat.notificationsMuted
                  ? "Unmute proactive notifications"
                  : "Mute proactive notifications"
              }
              title={
                chat.notificationsMuted
                  ? "Proactive pings muted — tap to enable"
                  : "Mute proactive pings for this character"
              }
              className={cn(
                "flex h-8 w-8 items-center justify-center rounded-full border transition",
                chat.notificationsMuted
                  ? "border-accent-border/60 bg-accent-burgundy/45 text-[#E2B8B8]"
                  : "border-white/10 bg-white/5 text-zinc-300 hover:bg-white/12 hover:text-white"
              )}
            >
              {chat.notificationsMuted ? (
                <BellOff className="h-3.5 w-3.5" />
              ) : (
                <Bell className="h-3.5 w-3.5" />
              )}
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close drawer"
              className="flex h-8 w-8 items-center justify-center rounded-full border border-white/10 bg-white/5 text-zinc-300 transition hover:bg-white/12 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 space-y-6 overflow-y-auto px-5 py-5">
          {/* Session Label */}
          <div className="space-y-2">
            <label className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-zinc-400">
              <Tag className="h-3.5 w-3.5 text-accent-hover" />
              <span>Storyline Label {isDraft ? "(Unsaved Draft)" : ""}</span>
            </label>
            <input
              type="text"
              maxLength={48}
              value={chat.title ?? ""}
              onChange={(e) => applySetting({ title: e.target.value })}
              placeholder='e.g. "Route 1" or "Amnesia Ending"'
              className="w-full rounded-xl border border-white/10 bg-surface-elevated px-3.5 py-2 text-xs text-slate-50 placeholder-zinc-500 outline-none focus:border-accent"
            />
          </div>

          {/* Engine status */}
          <div className="rounded-2xl border border-white/8 bg-white/3 p-3.5">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1.5 text-xs font-semibold text-zinc-200">
                <Sparkles
                  className={cn(
                    "h-3.5 w-3.5",
                    lastModeLabel === "live" ? "text-emerald-400" : "text-accent-hover"
                  )}
                />
                {lastModeLabel === "live" ? "Live AI Active" : "API Key Required"}
              </span>
              <Link
                href="/settings"
                onClick={onClose}
                className="inline-flex items-center gap-1 text-[11px] font-medium text-[#E2B8B8] hover:text-slate-50"
              >
                <Settings className="h-3 w-3" />
                API Keys
              </Link>
            </div>
            <p className="mt-1 truncate text-[11px] text-zinc-400">
              {activeModelLabel || `${selectedProvider} · ${selectedModel}`}
            </p>
            {autonomousState && (
              <p className="mt-1.5 truncate rounded-lg border border-white/8 bg-surface px-2.5 py-1 text-[10.5px] text-zinc-300">
                Mood: <strong className="text-[#EFE0E0]">{autonomousState.currentMood}</strong> · {autonomousState.currentActivity}
              </p>
            )}
          </div>

          {/* 3-Tier Response Length Selector */}
          {onChangeResponseLength && (
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <label className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                  Response Length
                </label>
                <span className="text-[10.5px] text-zinc-500">Global default</span>
              </div>
              <ResponseLengthToggle
                value={styleProfile?.preferredResponseLength ?? "balanced"}
                onChange={onChangeResponseLength}
                compact
              />
            </div>
          )}

          {/* Adaptive Style Memory Quick Preview */}
          {styleProfile && (
            <Link
              href="/settings#style-memory"
              onClick={onClose}
              className="flex items-center justify-between gap-2 rounded-2xl border border-white/10 bg-surface-elevated px-3.5 py-2.5 text-left transition hover:border-accent/50"
            >
              <div className="min-w-0">
                <span className="block text-[11px] font-semibold text-slate-50">
                  Adaptive Style Memory
                </span>
                <span className="block truncate text-[10.5px] text-zinc-400">
                  {styleProfile.userEnabled
                    ? `${styleProfile.language === "unknown" ? "Auto" : styleProfile.language} · ${styleProfile.pronouns} · ${getConfidenceLabel(styleProfile.adaptationConfidence)} (${styleProfile.sampleCount})`
                    : "Paused · tap to manage in Settings"}
                </span>
              </div>
              <span className="shrink-0 rounded-full border border-white/10 bg-surface px-2 py-0.5 text-[10px] font-semibold text-[#E2B8B8]">
                Manage
              </span>
            </Link>
          )}

          {/* 1-Tap Vibe Switcher */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                Reply Vibe (1-Tap)
              </label>
              <span className="text-[11px] font-medium text-[#E2B8B8]">
                {(VIBE_CONFIGS[chat.vibeMode] ?? VIBE_CONFIGS.chai).wordRange}
              </span>
            </div>
            <div className="grid grid-cols-4 gap-1.5">
              {(Object.keys(VIBE_CONFIGS) as VibeMode[]).map((mode) => {
                const cfg = VIBE_CONFIGS[mode];
                const active = chat.vibeMode === mode;
                return (
                  <button
                    key={mode}
                    type="button"
                    onClick={() =>
                      applySetting({
                        vibeMode: mode,
                        temperature: cfg.defaultTemperature,
                      })
                    }
                    className={cn(
                      "rounded-xl border px-1.5 py-2 text-center text-xs font-semibold transition",
                      active
                        ? "border-accent/65 bg-accent-burgundy/60 text-slate-50"
                        : "border-white/8 bg-white/3 text-zinc-300 hover:bg-white/8 hover:text-white"
                    )}
                  >
                    {cfg.shortLabel}
                  </button>
                );
              })}
            </div>
            <p className="text-[11px] leading-snug text-zinc-400">
              <span className="font-semibold text-zinc-200">
                {(VIBE_CONFIGS[chat.vibeMode] ?? VIBE_CONFIGS.chai).label}:
              </span>{" "}
              {(VIBE_CONFIGS[chat.vibeMode] ?? VIBE_CONFIGS.chai).summary}
            </p>
          </div>

          {/* Story Memory (Anti-Lupa System) */}
          <div className="space-y-3 rounded-2xl border border-accent-border/45 bg-surface-elevated p-3.5">
            <div className="flex items-center justify-between gap-2">
              <label className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-zinc-200">
                <Brain className="h-3.5 w-3.5 text-accent-hover" />
                <span>Story Memory</span>
              </label>
              {onRefreshMemory && (
                <button
                  type="button"
                  disabled={isRefreshingMemory}
                  onClick={onRefreshMemory}
                  className="inline-flex items-center gap-1 rounded-full border border-white/12 bg-surface px-2.5 py-1 text-[10.5px] font-semibold text-zinc-200 transition hover:border-accent/60 hover:text-slate-50 disabled:opacity-50"
                >
                  {isRefreshingMemory ? (
                    <Loader2 className="h-3 w-3 animate-spin" />
                  ) : (
                    <RefreshCw className="h-3 w-3" />
                  )}
                  <span>Refresh Memory</span>
                </button>
              )}
            </div>

            <div className="space-y-1.5">
              <label className="block text-[11px] font-medium text-zinc-400">
                Pinned Facts (never forgotten or contradicted)
              </label>
              <textarea
                rows={3}
                maxLength={800}
                value={chat.pinnedMemory ?? ""}
                onChange={(e) => applySetting({ pinnedMemory: e.target.value })}
                placeholder="e.g. Elise = rival/ex; Lana = 5yo daughter; lost 8 years of memory; married to Anya"
                className="w-full resize-y rounded-xl border border-white/10 bg-surface px-3 py-2 text-xs leading-relaxed text-slate-50 placeholder-zinc-500 outline-none focus:border-accent"
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="text-[11px] font-medium text-zinc-400">
                  Auto Summary (updates every 6 user turns)
                </label>
                {chat.memoryUpdatedAt && (
                  <span className="text-[10px] text-zinc-500">Saved</span>
                )}
              </div>
              <textarea
                rows={2}
                maxLength={1200}
                value={chat.autoSummary ?? ""}
                onChange={(e) => applySetting({ autoSummary: e.target.value })}
                placeholder="Key fights, names, secrets, promises, and location log here automatically..."
                className="w-full resize-y rounded-xl border border-white/10 bg-surface px-3 py-2 text-xs leading-relaxed text-zinc-200 placeholder-zinc-500 outline-none focus:border-accent"
              />
            </div>

            {storyEvents &&
              worldEntities &&
              relationship &&
              activeScene &&
              autonomousState &&
              onUpdateStory &&
              onUpdateWorld &&
              onUpdateRelationship &&
              onUpdateScene &&
              onUpdateAutonomy && (
                <MemoryInspector
                  storyEvents={storyEvents}
                  worldEntities={worldEntities}
                  relationship={relationship}
                  scene={activeScene}
                  autonomy={autonomousState}
                  onUpdateStory={onUpdateStory}
                  onUpdateWorld={onUpdateWorld}
                  onUpdateRelationship={onUpdateRelationship}
                  onUpdateScene={onUpdateScene}
                  onUpdateAutonomy={onUpdateAutonomy}
                />
              )}
          </div>

          {/* User Persona Switcher */}
          <div className="space-y-2.5">
            <label className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-zinc-400">
              <UserCheck className="h-3.5 w-3.5 text-accent-hover" />
              <span>Playing As (Persona)</span>
            </label>
            <div className="space-y-2">
              {personas.map((persona) => {
                const active = persona.id === chat.personaId;
                return (
                  <button
                    key={persona.id}
                    type="button"
                    onClick={() => applySetting({ personaId: persona.id })}
                    className={cn(
                      "flex w-full items-center gap-3 rounded-2xl border p-2.5 text-left transition",
                      active
                        ? "border-accent-border/70 bg-accent-burgundy/45"
                        : "border-white/8 bg-white/2 hover:bg-white/5"
                    )}
                  >
                    <Avatar
                      src={persona.avatarUrl}
                      alt={persona.name}
                      className="h-9 w-9 shrink-0 rounded-full"
                      fallbackClassName="text-xs"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span className="truncate text-sm font-semibold text-white">
                          {persona.name}
                        </span>
                        {persona.pronouns && (
                          <span className="text-[11px] text-zinc-400">
                            ({persona.pronouns})
                          </span>
                        )}
                      </div>
                      <p className="truncate text-[11px] text-zinc-400">
                        {persona.description || "Custom persona"}
                      </p>
                    </div>
                  </button>
                );
              })}
              <Link
                href="/profile"
                onClick={onClose}
                className="block rounded-xl border border-dashed border-white/15 py-2 text-center text-xs font-medium text-zinc-400 transition hover:border-accent-border/70 hover:text-[#E2B8B8]"
              >
                + Manage Personas
              </Link>
            </div>
          </div>

          {/* Temperature Slider */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                Creativity (Temperature)
              </label>
              <span className="rounded-md bg-white/6 px-2 py-0.5 font-mono text-xs text-[#E2B8B8]">
                {chat.temperature.toFixed(2)}
              </span>
            </div>
            <input
              type="range"
              min={0.2}
              max={1.4}
              step={0.05}
              value={chat.temperature}
              onChange={(e) =>
                applySetting({ temperature: parseFloat(e.target.value) })
              }
              className="w-full accent-accent"
            />
            <div className="flex justify-between text-[10px] text-zinc-500">
              <span>Calm</span>
              <span>Chai Raw (1.00)</span>
              <span>Wild</span>
            </div>
          </div>

          {/* Model Override */}
          <div className="space-y-2.5">
            <label className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-zinc-400">
              <Cpu className="h-3.5 w-3.5 text-accent-hover" />
              <span>AI Model (Switch On The Fly)</span>
            </label>
            <div className="space-y-1.5">
              {MODEL_OPTIONS.map((opt) => {
                const active = selectedModel === opt.id && selectedProvider === opt.provider;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() =>
                      applySetting({
                        modelOverride: opt.id,
                        providerOverride: opt.provider,
                      })
                    }
                    className={cn(
                      "w-full rounded-xl border px-3 py-2 text-left transition",
                      active
                        ? "border-accent-border/70 bg-accent-burgundy/45"
                        : "border-white/7 bg-white/2 hover:bg-white/5"
                    )}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-xs font-semibold text-white">
                        {opt.label}
                      </span>
                      <span className="shrink-0 rounded-full bg-white/8 px-1.5 py-0.5 text-[9.5px] font-semibold text-[#E2B8B8]">
                        {opt.badge}
                      </span>
                    </div>
                    <p className="mt-0.5 truncate text-[10.5px] text-zinc-400">
                      {opt.description}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Footer Actions: Start New Storyline + Reset */}
        <div className="space-y-2 border-t border-white/8 p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] sm:pb-4">
          <button
            type="button"
            onClick={() => {
              onClose();
              onStartNewStoryline();
            }}
            className="flex w-full items-center justify-center gap-2 rounded-2xl border border-accent/60 bg-linear-to-r from-accent-primary to-accent py-2.5 text-sm font-semibold text-slate-50 transition hover:from-accent hover:to-accent-hover"
          >
            <MessageSquarePlus className="h-4 w-4" />
            <span>Start New Storyline</span>
          </button>

          <button
            type="button"
            onClick={() => {
              onResetChat();
              onClose();
            }}
            className="flex w-full items-center justify-center gap-2 rounded-2xl border border-accent-border/40 bg-accent-burgundy/30 py-2.5 text-xs font-semibold text-[#E2B8B8] transition hover:bg-accent-burgundy/60"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>Reset This Chat to Opening</span>
          </button>
        </div>
      </aside>
    </div>
  );
}
