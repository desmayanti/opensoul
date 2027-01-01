"use client";

import Link from "next/link";
import {
  Cpu,
  MessageSquarePlus,
  RotateCcw,
  Settings,
  Sliders,
  Sparkles,
  Tag,
  UserCheck,
  X,
} from "lucide-react";
import type { AIProvider, ChatThread, VibeMode } from "@/types";
import { MODEL_OPTIONS } from "@/data/seed";
import { VIBE_CONFIGS } from "@/lib/promptBuilder";
import { useApp } from "@/context/AppContext";
import { Avatar } from "@/components/Avatar";
import { cn } from "@/lib/utils";

interface QuickSettingsDrawerProps {
  open: boolean;
  onClose: () => void;
  chat: ChatThread;
  isDraft?: boolean;
  lastModeLabel: "live" | "demo" | null;
  activeModelLabel: string;
  onUpdateSettings?: (
    patch: Partial<
      Pick<
        ChatThread,
        "title" | "personaId" | "vibeMode" | "temperature" | "modelOverride" | "providerOverride"
      >
    >
  ) => void;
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
  onUpdateSettings,
  onStartNewStoryline,
  onResetChat,
}: QuickSettingsDrawerProps) {
  const { personas, settings, updateChatSettings } = useApp();

  if (!open) return null;

  const applySetting = (
    patch: Partial<
      Pick<
        ChatThread,
        "title" | "personaId" | "vibeMode" | "temperature" | "modelOverride" | "providerOverride"
      >
    >
  ) => {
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
      className="fixed inset-0 z-60 flex justify-end bg-black/65 backdrop-blur-sm"
      onClick={onClose}
    >
      <aside
        onClick={(e) => e.stopPropagation()}
        className="flex h-full w-full max-w-sm flex-col border-l border-white/10 bg-surface/95 shadow-2xl backdrop-blur-2xl"
      >
        <div className="flex items-center justify-between border-b border-white/8 px-5 py-4">
          <div className="flex items-center gap-2">
            <Sliders className="h-4.5 w-4.5 text-accent-hover" />
            <h2 className="font-display text-base font-bold text-slate-50">
              Scene Settings
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close drawer"
            className="flex h-8 w-8 items-center justify-center rounded-full border border-white/10 bg-white/5 text-zinc-300 transition hover:bg-white/12 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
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
                {lastModeLabel === "live" ? "Live AI Active" : "Ready · Free / Demo"}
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

          {/* Vibe / Response Length */}
          <div className="space-y-2.5">
            <label className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
              Response Length & Vibe
            </label>
            <div className="grid grid-cols-1 gap-2">
              {(Object.keys(VIBE_CONFIGS) as VibeMode[]).map((mode) => {
                const cfg = VIBE_CONFIGS[mode];
                const active = chat.vibeMode === mode;
                return (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => applySetting({ vibeMode: mode })}
                    className={cn(
                      "rounded-2xl border px-3.5 py-2.5 text-left transition",
                      active
                        ? "border-accent-border/70 bg-accent-burgundy/45 text-white"
                        : "border-white/8 bg-white/2 text-zinc-300 hover:bg-white/5"
                    )}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-semibold">{cfg.label}</span>
                      <span className="text-[11px] text-zinc-400">{cfg.wordRange}</span>
                    </div>
                    <p className="mt-0.5 text-[11px] text-zinc-400">{cfg.summary}</p>
                  </button>
                );
              })}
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
              max={1.3}
              step={0.05}
              value={chat.temperature}
              onChange={(e) =>
                applySetting({ temperature: parseFloat(e.target.value) })
              }
              className="w-full accent-accent"
            />
            <div className="flex justify-between text-[10px] text-zinc-500">
              <span>Grounded</span>
              <span>Sharp (0.70)</span>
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
