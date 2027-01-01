"use client";

import { useEffect } from "react";
import {
  Copy,
  FileText,
  Languages,
  Pencil,
  RefreshCw,
  TextSelect,
  Trash2,
  X,
} from "lucide-react";
import type { ChatMessage } from "@/types";
import { buildGoogleTranslateUrl, stripRoleplayFormatting } from "@/lib/copyText";

export interface MessageActionMenuProps {
  message: ChatMessage | null;
  displayText: string;
  rawText: string;
  isStreaming: boolean;
  onClose: () => void;
  onCopyClean: (text: string) => void;
  onCopyRaw: (text: string) => void;
  onSelectText: (cleanText: string) => void;
  onEdit: (message: ChatMessage) => void;
  onReroll: (messageId: string) => void;
  onDelete: (messageId: string) => void;
}

export function MessageActionMenu({
  message,
  displayText,
  rawText,
  isStreaming,
  onClose,
  onCopyClean,
  onCopyRaw,
  onSelectText,
  onEdit,
  onReroll,
  onDelete,
}: MessageActionMenuProps) {
  useEffect(() => {
    if (!message) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [message, onClose]);

  if (!message) return null;

  const isAssistant = message.role === "assistant";
  const cleanText = stripRoleplayFormatting(displayText);
  const translateUrl = buildGoogleTranslateUrl(cleanText, "id");

  return (
    <div
      className="fixed inset-0 z-60 flex items-end justify-center bg-black/60 p-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        role="menu"
        aria-label="Message actions"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-xs overflow-hidden rounded-2xl border border-white/10 bg-surface-elevated"
      >
        <div className="flex items-center justify-between border-b border-white/8 px-4 py-2.5">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
            {isAssistant ? "Character Message" : "Your Message"}
          </span>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close message menu"
            className="flex h-7 w-7 items-center justify-center rounded-full text-zinc-400 hover:bg-white/8 hover:text-slate-50"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="divide-y divide-white/6">
          <div className="p-1.5">
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                onCopyClean(cleanText);
                onClose();
              }}
              className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm font-medium text-slate-50 transition hover:bg-white/8"
            >
              <Copy className="h-4 w-4 shrink-0 text-accent-hover" />
              <span>Copy Text (Clean)</span>
            </button>

            <button
              type="button"
              role="menuitem"
              onClick={() => {
                onCopyRaw(rawText);
                onClose();
              }}
              className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm font-medium text-zinc-200 transition hover:bg-white/8"
            >
              <FileText className="h-4 w-4 shrink-0 text-zinc-400" />
              <span>Copy Raw</span>
            </button>

            <a
              href={translateUrl}
              target="_blank"
              rel="noopener noreferrer"
              role="menuitem"
              onClick={onClose}
              className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm font-medium text-zinc-200 transition hover:bg-white/8"
            >
              <Languages className="h-4 w-4 shrink-0 text-zinc-400" />
              <span>Translate (ID)</span>
            </a>

            <button
              type="button"
              role="menuitem"
              onClick={() => {
                onClose();
                onSelectText(cleanText);
              }}
              className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm font-medium text-zinc-200 transition hover:bg-white/8"
            >
              <TextSelect className="h-4 w-4 shrink-0 text-zinc-400" />
              <span>Select Text</span>
            </button>
          </div>

          <div className="p-1.5">
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                onClose();
                onEdit(message);
              }}
              className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm font-medium text-zinc-200 transition hover:bg-white/8"
            >
              <Pencil className="h-4 w-4 shrink-0 text-zinc-400" />
              <span>Edit</span>
            </button>

            {isAssistant && (
              <button
                type="button"
                role="menuitem"
                disabled={isStreaming}
                onClick={() => {
                  onClose();
                  onReroll(message.id);
                }}
                className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm font-medium text-zinc-200 transition hover:bg-white/8 disabled:opacity-40"
              >
                <RefreshCw className="h-4 w-4 shrink-0 text-zinc-400" />
                <span>Reroll</span>
              </button>
            )}

            <button
              type="button"
              role="menuitem"
              onClick={() => {
                onClose();
                onDelete(message.id);
              }}
              className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm font-medium text-[#E2B8B8] transition hover:bg-accent-burgundy/55"
            >
              <Trash2 className="h-4 w-4 shrink-0 text-accent-hover" />
              <span>Delete</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

interface SelectTextModalProps {
  text: string | null;
  onClose: () => void;
  onCopy: (text: string) => void;
}

export function SelectTextModal({ text, onClose, onCopy }: SelectTextModalProps) {
  useEffect(() => {
    if (text === null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [text, onClose]);

  if (text === null) return null;

  return (
    <div
      className="fixed inset-0 z-60 flex items-center justify-center bg-black/70 p-4 pb-[calc(1rem+env(safe-area-inset-bottom))]"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Select message text"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md space-y-3 rounded-2xl border border-white/10 bg-surface p-4"
      >
        <div className="flex items-center justify-between">
          <h2 className="font-display text-sm font-bold text-slate-50">
            Select Text
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close select text dialog"
            className="flex h-7 w-7 items-center justify-center rounded-full text-zinc-400 hover:bg-white/8 hover:text-slate-50"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <textarea
          readOnly
          value={text}
          rows={7}
          autoFocus
          className="w-full resize-none rounded-xl border border-white/10 bg-surface-elevated p-3 text-sm leading-relaxed text-slate-50 outline-none select-text focus:border-accent"
        />

        <div className="flex gap-2">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 rounded-xl border border-white/10 bg-white/4 py-2 text-xs font-semibold text-zinc-300 hover:bg-white/8"
          >
            Close
          </button>
          <button
            type="button"
            onClick={() => onCopy(text)}
            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-accent/60 bg-accent-primary py-2 text-xs font-semibold text-slate-50 hover:bg-accent-hover"
          >
            <Copy className="h-3.5 w-3.5" />
            Copy All
          </button>
        </div>
      </div>
    </div>
  );
}
