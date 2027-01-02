"use client";

import dynamic from "next/dynamic";
import { useState } from "react";
import { Brain, RotateCcw, Sparkles } from "lucide-react";
import type {
  ResponseLength,
  StyleLanguage,
  StylePronouns,
  UserStyleProfile,
} from "@/types";
import { getConfidenceLabel } from "@/lib/styleAnalyzer";
import { ResponseLengthToggle } from "@/components/ResponseLengthToggle";
import { cn } from "@/lib/utils";

const ResetStyleModal = dynamic(
  () => import("@/components/ResetStyleModal").then((m) => m.ResetStyleModal),
  { ssr: false }
);

interface StyleProfileCardProps {
  profile: UserStyleProfile;
  onToggleEnabled: (enabled: boolean) => void;
  onOverrideLanguage: (language: StyleLanguage) => void;
  onOverridePronouns: (pronouns: StylePronouns | "auto") => void;
  onChangeLength: (length: ResponseLength) => void;
  onReset: () => void;
}

const LANGUAGE_LABELS: Record<StyleLanguage, string> = {
  unknown: "Auto / Learning",
  english: "English",
  indonesian: "Indonesian",
  mixed: "Mixed EN/ID",
};

const PRONOUN_OPTIONS: Array<{ value: StylePronouns | "auto"; label: string }> = [
  { value: "auto", label: "Auto-detect" },
  { value: "I-you", label: "I - you" },
  { value: "aku-kamu", label: "aku - kamu" },
  { value: "gue-lo", label: "gue - lo" },
  { value: "saya-Anda", label: "saya - Anda" },
  { value: "mixed", label: "Mixed" },
];

export function StyleProfileCard({
  profile,
  onToggleEnabled,
  onOverrideLanguage,
  onOverridePronouns,
  onChangeLength,
  onReset,
}: StyleProfileCardProps) {
  const [confirmOpen, setConfirmOpen] = useState(false);

  const confidencePct = Math.round(profile.adaptationConfidence * 100);
  const confidenceLabel = getConfidenceLabel(profile.adaptationConfidence);

  const typingChips = [
    `Punct: ${profile.typingStyle.punctuationStyle.replace(/_/g, " ")}`,
    profile.typingStyle.usesAbbreviations ? "Abbreviations" : null,
    profile.typingStyle.hasCasualTypos ? "Casual Typos / Stretch" : null,
  ].filter((h): h is string => Boolean(h));

  return (
    <section
      id="style-memory"
      className="space-y-4 rounded-3xl border border-white/10 bg-surface-elevated p-5 sm:p-6"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-0.5">
          <h2 className="flex items-center gap-2 font-display text-base font-bold text-slate-50">
            <Brain className="h-4.5 w-4.5 text-accent-hover" />
            Adaptive Style Memory v2
          </h2>
          <p className="text-xs leading-relaxed text-zinc-400">
            Global across all characters — separate from per-chat Story Memory. Observes 7 style dimensions invisibly without storing chat transcripts.
          </p>
        </div>

        <button
          type="button"
          role="switch"
          aria-checked={profile.userEnabled}
          onClick={() => onToggleEnabled(!profile.userEnabled)}
          className={cn(
            "inline-flex shrink-0 items-center gap-2 rounded-full border px-3 py-1.5 text-[11px] font-semibold transition",
            profile.userEnabled
              ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
              : "border-white/15 bg-surface text-zinc-400 hover:text-zinc-200"
          )}
        >
          <span
            className={cn(
              "h-2 w-2 rounded-full",
              profile.userEnabled ? "bg-emerald-400" : "bg-zinc-500"
            )}
          />
          {profile.userEnabled ? "Adapting On" : "Paused"}
        </button>
      </div>

      {/* Confidence Bar */}
      <div className="space-y-1.5 rounded-2xl border border-white/8 bg-surface p-3.5">
        <div className="flex items-center justify-between gap-2 text-xs">
          <span className="inline-flex items-center gap-1.5 font-semibold text-zinc-200">
            <Sparkles className="h-3.5 w-3.5 text-accent-hover" />
            Confidence: {confidenceLabel}
          </span>
          <span className="text-[11px] tabular-nums text-zinc-400">
            {confidencePct}% · {profile.sampleCount}{" "}
            {profile.sampleCount === 1 ? "msg" : "msgs"}
          </span>
        </div>
        <div className="h-2 w-full overflow-hidden rounded-full bg-white/8">
          <div
            className="h-full rounded-full bg-linear-to-r from-accent-primary to-accent-hover transition-all duration-300"
            style={{ width: `${confidencePct}%` }}
          />
        </div>
      </div>

      {/* 7 Observation Dimensions Grid */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        <div className="rounded-2xl border border-white/8 bg-surface px-3 py-2.5">
          <span className="block text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
            Language
          </span>
          <span className="mt-0.5 block truncate text-xs font-semibold text-slate-50">
            {LANGUAGE_LABELS[profile.language]}
          </span>
        </div>
        <div className="rounded-2xl border border-white/8 bg-surface px-3 py-2.5">
          <span className="block text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
            Pronouns
          </span>
          <span className="mt-0.5 block truncate text-xs font-semibold text-slate-50">
            {profile.pronouns}
          </span>
        </div>
        <div className="rounded-2xl border border-white/8 bg-surface px-3 py-2.5">
          <span className="block text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
            Vocabulary
          </span>
          <span className="mt-0.5 block truncate text-xs font-semibold capitalize text-slate-50">
            {profile.vocabulary}
          </span>
        </div>
        <div className="rounded-2xl border border-white/8 bg-surface px-3 py-2.5">
          <span className="block text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
            Message Length
          </span>
          <span className="mt-0.5 block truncate text-xs font-semibold capitalize text-slate-50">
            {profile.avgMessageLength}
            {profile.avgWords > 0 ? ` (~${Math.round(profile.avgWords)}w)` : ""}
          </span>
        </div>
        <div className="rounded-2xl border border-white/8 bg-surface px-3 py-2.5">
          <span className="block text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
            Conversation
          </span>
          <span className="mt-0.5 block truncate text-xs font-semibold capitalize text-slate-50">
            {profile.conversationStyle}
          </span>
        </div>
        <div className="rounded-2xl border border-white/8 bg-surface px-3 py-2.5">
          <span className="block text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
            RP Style
          </span>
          <span className="mt-0.5 block truncate text-xs font-semibold capitalize text-slate-50">
            {profile.roleplayStyle.replace(/_/g, " ")}
          </span>
        </div>
      </div>

      {/* Typing Style & Abbreviations */}
      <div className="space-y-1.5">
        <span className="block text-[10.5px] font-semibold uppercase tracking-wider text-zinc-400">
          Typing Style &amp; Abbreviations
        </span>
        <div className="flex flex-wrap gap-1.5">
          {typingChips.map((chip) => (
            <span
              key={chip}
              className="rounded-full border border-accent-border/60 bg-accent-burgundy/40 px-2.5 py-0.5 text-[11px] font-medium capitalize text-[#EFE0E0]"
            >
              {chip}
            </span>
          ))}
          {profile.typingStyle.commonAbbreviations.map((tok) => (
            <span
              key={tok}
              className="rounded-full border border-white/10 bg-surface px-2.5 py-0.5 font-mono text-[10.5px] text-zinc-300"
            >
              {tok}
            </span>
          ))}
        </div>
      </div>

      {/* Quick Overrides */}
      <div className="space-y-3 border-t border-white/8 pt-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="space-y-1">
            <label
              htmlFor="style-lang-select"
              className="block text-[11px] font-semibold text-zinc-300"
            >
              Language Override
            </label>
            <select
              id="style-lang-select"
              value={profile.language}
              onChange={(e) => onOverrideLanguage(e.target.value as StyleLanguage)}
              className="w-full rounded-xl border border-white/10 bg-surface px-3 py-2 text-xs text-slate-50 outline-none focus:border-accent"
            >
              <option value="unknown">Auto-detect</option>
              <option value="indonesian">Indonesian</option>
              <option value="english">English</option>
              <option value="mixed">Mixed EN/ID</option>
            </select>
          </div>

          <div className="space-y-1">
            <label
              htmlFor="style-pronoun-select"
              className="block text-[11px] font-semibold text-zinc-300"
            >
              Pronoun Override
            </label>
            <select
              id="style-pronoun-select"
              value={
                PRONOUN_OPTIONS.some((o) => o.value === profile.pronouns)
                  ? profile.pronouns
                  : "auto"
              }
              onChange={(e) =>
                onOverridePronouns(e.target.value as StylePronouns | "auto")
              }
              className="w-full rounded-xl border border-white/10 bg-surface px-3 py-2 text-xs text-slate-50 outline-none focus:border-accent"
            >
              {PRONOUN_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="space-y-1.5">
          <label className="block text-[11px] font-semibold text-zinc-300">
            Default Response Length
          </label>
          <ResponseLengthToggle
            value={profile.preferredResponseLength}
            onChange={onChangeLength}
            compact
            showSummary={false}
          />
        </div>
      </div>

      {/* Reset Control */}
      <div className="flex justify-end border-t border-white/8 pt-3">
        <button
          type="button"
          onClick={() => setConfirmOpen(true)}
          className="inline-flex items-center gap-1.5 rounded-xl border border-accent-border/50 bg-accent-burgundy/30 px-3.5 py-2 text-xs font-semibold text-[#E2B8B8] transition hover:bg-accent-burgundy/60"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          Reset Style Profile
        </button>
      </div>

      {confirmOpen && (
        <ResetStyleModal
          onCancel={() => setConfirmOpen(false)}
          onConfirm={() => {
            onReset();
            setConfirmOpen(false);
          }}
        />
      )}
    </section>
  );
}
