"use client";

import { RotateCcw, X } from "lucide-react";

interface ResetStyleModalProps {
  onCancel: () => void;
  onConfirm: () => void;
}

export function ResetStyleModal({ onCancel, onConfirm }: ResetStyleModalProps) {
  return (
    <div
      className="fixed inset-0 z-60 flex items-center justify-center bg-black/70 p-4"
      onClick={onCancel}
      role="dialog"
      aria-modal="true"
      aria-labelledby="reset-style-title"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-sm space-y-4 rounded-3xl border border-white/10 bg-surface-elevated p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:pb-5"
      >
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-accent-burgundy/60 text-accent-hover">
              <RotateCcw className="h-4 w-4" />
            </span>
            <h3
              id="reset-style-title"
              className="font-display text-base font-bold text-slate-50"
            >
              Reset Style Profile?
            </h3>
          </div>
          <button
            type="button"
            onClick={onCancel}
            aria-label="Close modal"
            className="flex h-7 w-7 items-center justify-center rounded-full border border-white/10 bg-surface text-zinc-400 hover:text-slate-50"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>

        <p className="text-xs leading-relaxed text-zinc-300">
          This clears all learned language, pronoun, slang, rhythm, and expressive habit weights. Your chats, characters, and per-chat Story Memory will not be affected.
        </p>

        <div className="flex items-center justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onCancel}
            className="rounded-xl border border-white/12 bg-surface px-4 py-2 text-xs font-semibold text-zinc-200 transition hover:bg-white/8"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className="rounded-xl border border-accent/60 bg-accent-primary px-4 py-2 text-xs font-semibold text-slate-50 transition hover:bg-accent-hover"
          >
            Reset Profile
          </button>
        </div>
      </div>
    </div>
  );
}
