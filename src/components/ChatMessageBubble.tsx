"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Pencil,
  RefreshCw,
  Trash2,
  X,
} from "lucide-react";
import type { ChatMessage } from "@/types";
import { Avatar } from "@/components/Avatar";
import { RpMessageText } from "@/components/RpMessageText";
import { stripRoleplayFormatting } from "@/lib/copyText";
import { cn } from "@/lib/utils";

const LONG_PRESS_MS = 400;
const SCROLL_CANCEL_PX = 8;

export interface ChatMessageBubbleProps {
  msg: ChatMessage;
  displayText: string;
  senderName: string;
  characterAvatarUrl: string;
  isUser: boolean;
  isStreaming: boolean;
  isThisStreaming: boolean;
  isEditing: boolean;
  editDraft: string;
  isLastAssistant: boolean;
  onEditDraftChange: (value: string) => void;
  onSaveEdit: (msgId: string) => void;
  onCancelEdit: () => void;
  onStartEdit: (msg: ChatMessage) => void;
  onSwipeVariant: (msgId: string, direction: -1 | 1) => void;
  onRegenerateById: (msgId: string) => void;
  onDelete: (msgId: string) => void;
  onCopyClean: (cleanText: string) => Promise<boolean>;
  onOpenActionMenu: (msg: ChatMessage) => void;
}

function ChatMessageBubbleInner({
  msg,
  displayText,
  senderName,
  characterAvatarUrl,
  isUser,
  isStreaming,
  isThisStreaming,
  isEditing,
  editDraft,
  isLastAssistant,
  onEditDraftChange,
  onSaveEdit,
  onCancelEdit,
  onStartEdit,
  onSwipeVariant,
  onRegenerateById,
  onDelete,
  onCopyClean,
  onOpenActionMenu,
}: ChatMessageBubbleProps) {
  const [copiedRecently, setCopiedRecently] = useState(false);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const longPressTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);

  const hasMultipleVariants = msg.variants.length > 1;

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      if (longPressTimerRef.current) clearTimeout(longPressTimerRef.current);
    };
  }, []);

  const clearLongPress = () => {
    if (longPressTimerRef.current) {
      clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
    touchStartRef.current = null;
  };

  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (isEditing || isThisStreaming) return;
    const touch = e.touches[0];
    if (!touch) return;
    touchStartRef.current = { x: touch.clientX, y: touch.clientY };

    if (longPressTimerRef.current) clearTimeout(longPressTimerRef.current);
    longPressTimerRef.current = setTimeout(() => {
      longPressTimerRef.current = null;
      try {
        if (typeof navigator !== "undefined" && "vibrate" in navigator) {
          navigator.vibrate(15);
        }
      } catch {
        // Ignore unsupported vibration APIs
      }
      onOpenActionMenu(msg);
    }, LONG_PRESS_MS);
  };

  const handleTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    const start = touchStartRef.current;
    const touch = e.touches[0];
    if (!start || !touch) return;
    const dx = Math.abs(touch.clientX - start.x);
    const dy = Math.abs(touch.clientY - start.y);
    if (dx > SCROLL_CANCEL_PX || dy > SCROLL_CANCEL_PX) {
      clearLongPress();
    }
  };

  const handleContextMenu = (e: React.MouseEvent<HTMLDivElement>) => {
    if (isEditing || isThisStreaming) return;
    e.preventDefault();
    onOpenActionMenu(msg);
  };

  const handleInlineCopy = async () => {
    const clean = stripRoleplayFormatting(displayText);
    const ok = await onCopyClean(clean);
    if (!ok) return;
    setCopiedRecently(true);
    if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    copyTimerRef.current = setTimeout(() => {
      setCopiedRecently(false);
    }, 1500);
  };

  return (
    <div
      className={cn(
        "group flex gap-2.5",
        !isThisStreaming && "chat-bubble-cv",
        isUser ? "justify-end" : "justify-start"
      )}
    >
      {!isUser && (
        <Avatar
          src={characterAvatarUrl}
          alt={senderName}
          className="mt-1 h-8 w-8 shrink-0 rounded-full border border-white/15 sm:h-9 sm:w-9"
          fallbackClassName="text-[11px]"
        />
      )}

      <div
        className={cn(
          "flex max-w-[88%] flex-col sm:max-w-[80%]",
          isUser ? "items-end" : "items-start"
        )}
      >
        <span className="mb-1 max-w-48 truncate px-1 text-[11px] font-semibold tracking-wide text-zinc-300/85">
          {senderName}
        </span>

        <div
          onTouchStart={handleTouchStart}
          onTouchMove={handleTouchMove}
          onTouchEnd={clearLongPress}
          onTouchCancel={clearLongPress}
          onContextMenu={handleContextMenu}
          className={cn(
            "w-full rounded-2xl px-4 py-3",
            !isEditing && "select-none md:select-text",
            isUser
              ? "glass-bubble-user rounded-tr-sm text-slate-50"
              : "glass-bubble-ai rounded-tl-sm text-zinc-100"
          )}
        >
          {isEditing ? (
            <div className="space-y-2.5">
              <textarea
                rows={Math.max(3, Math.min(10, Math.ceil(editDraft.length / 60)))}
                value={editDraft}
                onChange={(e) => onEditDraftChange(e.target.value)}
                autoFocus
                className="w-full resize-y rounded-xl border border-white/20 bg-black/55 p-2.5 text-sm leading-relaxed text-slate-50 outline-none select-text focus:border-accent"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={onCancelEdit}
                  className="inline-flex items-center gap-1 rounded-lg bg-white/10 px-2.5 py-1 text-xs font-medium text-zinc-200 hover:bg-white/20"
                >
                  <X className="h-3 w-3" />
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => onSaveEdit(msg.id)}
                  className="inline-flex items-center gap-1 rounded-lg bg-accent-primary px-3 py-1 text-xs font-semibold text-slate-50 hover:bg-accent-hover"
                >
                  <Check className="h-3 w-3" />
                  Save
                </button>
              </div>
            </div>
          ) : isThisStreaming && !displayText ? (
            <div className="flex items-center gap-1.5 py-1.5">
              <span className="typing-dot h-2 w-2 rounded-full bg-accent-hover" />
              <span className="typing-dot h-2 w-2 rounded-full bg-accent-hover" />
              <span className="typing-dot h-2 w-2 rounded-full bg-accent-hover" />
            </div>
          ) : (
            <RpMessageText
              text={displayText}
              isUser={isUser}
              isStreaming={isThisStreaming}
            />
          )}
        </div>

        {!isEditing && !isThisStreaming && (
          <div
            className={cn(
              "mt-1.5 flex flex-wrap items-center gap-1 px-1",
              isLastAssistant || hasMultipleVariants
                ? "opacity-100"
                : "opacity-80 md:opacity-70 md:group-hover:opacity-100"
            )}
          >
            {!isUser && hasMultipleVariants && (
              <div className="mr-1 inline-flex items-center gap-0.5 rounded-full border border-white/10 bg-[#0B0B0E]/95 px-1 py-0.5 text-[11px] font-medium text-zinc-200">
                <button
                  type="button"
                  onClick={() => onSwipeVariant(msg.id, -1)}
                  disabled={msg.activeVariantIndex === 0}
                  aria-label="Previous reply"
                  className="rounded-full p-0.5 hover:bg-white/15 disabled:opacity-30"
                >
                  <ChevronLeft className="h-3 w-3" />
                </button>
                <span className="min-w-[2.1rem] text-center tabular-nums">
                  {msg.activeVariantIndex + 1} / {msg.variants.length}
                </span>
                <button
                  type="button"
                  onClick={() => onSwipeVariant(msg.id, 1)}
                  disabled={msg.activeVariantIndex === msg.variants.length - 1}
                  aria-label="Next reply"
                  className="rounded-full p-0.5 hover:bg-white/15 disabled:opacity-30"
                >
                  <ChevronRight className="h-3 w-3" />
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={() => void handleInlineCopy()}
              title="Copy clean text"
              aria-label="Copy clean text"
              className={cn(
                "inline-flex items-center gap-1 rounded-full border border-white/10 bg-[#0B0B0E]/95 px-2 py-1 text-[11px] font-medium transition",
                copiedRecently
                  ? "border-emerald-500/40 text-emerald-400"
                  : "text-zinc-300 hover:border-white/25 hover:text-white"
              )}
            >
              {copiedRecently ? (
                <Check className="h-3 w-3" />
              ) : (
                <Copy className="h-3 w-3" />
              )}
              <span className="hidden sm:inline">
                {copiedRecently ? "Copied" : "Copy"}
              </span>
            </button>

            {!isUser && (
              <button
                type="button"
                onClick={() => onRegenerateById(msg.id)}
                disabled={isStreaming}
                title="Reroll / Regenerate reply"
                className="inline-flex items-center gap-1 rounded-full border border-white/10 bg-[#0B0B0E]/95 px-2.5 py-1 text-[11px] font-medium text-zinc-300 transition hover:border-accent-border/70 hover:text-[#EFE0E0] disabled:opacity-40"
              >
                <RefreshCw className="h-3 w-3" />
                <span>Reroll</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => onStartEdit(msg)}
              title="Edit message"
              className="inline-flex items-center gap-1 rounded-full border border-white/10 bg-[#0B0B0E]/95 px-2 py-1 text-[11px] font-medium text-zinc-300 transition hover:border-white/25 hover:text-white"
            >
              <Pencil className="h-3 w-3" />
              <span className="hidden sm:inline">Edit</span>
            </button>

            <button
              type="button"
              onClick={() => onDelete(msg.id)}
              title="Delete message"
              aria-label="Delete message"
              className="inline-flex items-center gap-1 rounded-full border border-white/10 bg-[#0B0B0E]/95 px-2 py-1 text-[11px] font-medium text-zinc-400 transition hover:border-accent-border/60 hover:text-[#E2B8B8]"
            >
              <Trash2 className="h-3 w-3" />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

export const ChatMessageBubble = React.memo(ChatMessageBubbleInner);
