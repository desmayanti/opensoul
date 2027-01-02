"use client";

import type { ResponseLength } from "@/types";
import { RESPONSE_LENGTH_PRESETS } from "@/lib/promptBuilder";
import { cn } from "@/lib/utils";

const ORDER: ResponseLength[] = ["short", "balanced", "detailed"];

interface ResponseLengthToggleProps {
  value: ResponseLength;
  onChange: (next: ResponseLength) => void;
  compact?: boolean;
  showSummary?: boolean;
}

export function ResponseLengthToggle({
  value,
  onChange,
  compact = false,
  showSummary = true,
}: ResponseLengthToggleProps) {
  const activePreset = RESPONSE_LENGTH_PRESETS[value] ?? RESPONSE_LENGTH_PRESETS.balanced;

  return (
    <div className="space-y-1.5">
      <div
        role="group"
        aria-label="Response length"
        className="grid grid-cols-3 gap-1.5 rounded-2xl border border-white/10 bg-surface p-1"
      >
        {ORDER.map((id) => {
          const preset = RESPONSE_LENGTH_PRESETS[id];
          const active = value === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => onChange(id)}
              aria-pressed={active}
              className={cn(
                "flex flex-col items-center justify-center rounded-xl border transition",
                compact ? "px-1.5 py-1.5" : "px-2 py-2",
                active
                  ? "border-accent/65 bg-accent-burgundy/60 text-slate-50"
                  : "border-transparent bg-transparent text-zinc-400 hover:bg-white/5 hover:text-zinc-200"
              )}
            >
              <span className={cn("font-semibold", compact ? "text-xs" : "text-xs sm:text-[13px]")}>
                {preset.label}
              </span>
              <span
                className={cn(
                  "text-[10px] tabular-nums",
                  active ? "text-[#E2B8B8]" : "text-zinc-500"
                )}
              >
                {preset.shortWordHint}
              </span>
            </button>
          );
        })}
      </div>
      {showSummary && (
        <p className="text-[11px] leading-snug text-zinc-400">
          <span className="font-semibold text-zinc-200">
            {activePreset.label} ({activePreset.wordRange}):
          </span>{" "}
          {activePreset.summary}
        </p>
      )}
    </div>
  );
}
