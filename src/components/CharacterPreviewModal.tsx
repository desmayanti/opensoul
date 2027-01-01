"use client";

import { useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Lock,
  MessageCircle,
  MessageSquarePlus,
  Pencil,
  Sparkles,
  Users,
  X,
} from "lucide-react";
import type { Character } from "@/types";
import { useApp } from "@/context/AppContext";
import { useToast } from "@/context/ToastContext";
import { Avatar } from "@/components/Avatar";
import { RpMessageText } from "@/components/RpMessageText";
import { replaceTemplateTokens } from "@/lib/promptBuilder";
import { formatCount } from "@/lib/utils";

interface CharacterPreviewModalProps {
  character: Character | null;
  onClose: () => void;
}

export function CharacterPreviewModal({
  character,
  onClose,
}: CharacterPreviewModalProps) {
  const router = useRouter();
  const { showToast } = useToast();
  const {
    chats,
    getCharacterById,
    defaultPersona,
    profile,
    isAuthenticated,
    needsOnboarding,
  } = useApp();

  useEffect(() => {
    if (!character) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [character, onClose]);

  if (!character) return null;

  const existingCount = chats.filter((c) => c.characterId === character.id).length;

  const joined = character.joinedCharacterIds
    .map((id) => getCharacterById(id))
    .filter((c): c is Character => Boolean(c));

  const activeUserName =
    defaultPersona?.name?.trim() || profile.displayName?.trim() || "you";

  const previewGreeting = replaceTemplateTokens(
    character.firstMessage,
    character.name,
    activeUserName
  );
  const previewBackground = replaceTemplateTokens(
    character.storyBackground,
    character.name,
    activeUserName
  );

  // ALWAYS start a brand-new storyline draft from Home / Search / Profile
  const handleStartFresh = () => {
    const targetRoute = `/chat/new?characterId=${encodeURIComponent(character.id)}`;
    onClose();
    if (!isAuthenticated) {
      showToast(`Sign in to start chatting with ${character.name}`, "info");
      router.push(`/auth?next=${encodeURIComponent(targetRoute)}`);
      return;
    }
    if (needsOnboarding) {
      showToast("Complete your profile first", "info");
      router.push(`/onboarding?next=${encodeURIComponent(targetRoute)}`);
      return;
    }
    router.push(targetRoute);
  };

  return (
    <div
      className="fixed inset-0 z-60 flex items-end justify-center bg-black/75 p-0 backdrop-blur-sm sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={character.name}
        onClick={(e) => e.stopPropagation()}
        className="relative flex max-h-[90dvh] w-full max-w-xl flex-col overflow-hidden rounded-t-3xl border border-white/10 bg-surface shadow-2xl sm:rounded-3xl"
      >
        {/* Hero Header */}
        <div className="relative h-60 shrink-0 overflow-hidden sm:h-68">
          <Avatar
            src={character.avatarUrl}
            alt={character.name}
            className="h-full w-full"
            imgClassName="object-cover object-center"
            fallbackClassName="text-5xl"
          />
          <div className="absolute inset-0 bg-linear-to-t from-surface via-surface/45 to-black/25" />

          <button
            type="button"
            onClick={onClose}
            aria-label="Close preview"
            className="absolute right-3.5 top-3.5 flex h-9 w-9 items-center justify-center rounded-full border border-white/15 bg-black/50 text-white backdrop-blur-md transition hover:bg-black/80"
          >
            <X className="h-4.5 w-4.5" />
          </button>

          <div className="absolute inset-x-5 bottom-4">
            <div className="mb-2 flex flex-wrap items-center gap-2">
              {character.isFeatured && (
                <span className="inline-flex items-center gap-1 rounded-full border border-accent-hover/35 bg-accent/25 px-2.5 py-0.5 text-[11px] font-semibold text-[#EFE0E0] backdrop-blur-md">
                  <Sparkles className="h-3 w-3" />
                  Featured
                </span>
              )}
              {character.visibility !== "public" && (
                <span className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-black/50 px-2.5 py-0.5 text-[11px] font-medium text-zinc-200 backdrop-blur-md capitalize">
                  <Lock className="h-3 w-3 text-[#E2B8B8]" />
                  {character.visibility}
                </span>
              )}
              <span className="rounded-full border border-white/10 bg-black/45 px-2.5 py-0.5 text-[11px] font-semibold text-zinc-100 backdrop-blur-md">
                {formatCount(character.chatCount)} chats
              </span>
            </div>
            <h2 className="font-display text-2xl font-bold tracking-tight text-white">
              {character.name}
            </h2>
            <p className="mt-0.5 text-sm text-zinc-300">{character.title}</p>
          </div>
        </div>

        {/* Scrollable Details */}
        <div className="flex-1 space-y-5 overflow-y-auto px-5 pb-6 pt-3">
          {/* Tags */}
          {character.tags.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {character.tags.map((tag) => (
                <span
                  key={tag}
                  className="rounded-full border border-white/10 bg-white/6 px-2.5 py-1 text-[11px] font-medium lowercase text-zinc-200"
                >
                  #{tag}
                </span>
              ))}
            </div>
          )}

          {/* Joined Characters */}
          {joined.length > 0 && (
            <div className="rounded-2xl border border-white/8 bg-white/3 p-3.5">
              <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[#E2B8B8]">
                <Users className="h-3.5 w-3.5" />
                <span>Multi-Character Cast</span>
              </div>
              <div className="flex flex-wrap gap-2.5">
                {joined.map((jc) => (
                  <div
                    key={jc.id}
                    className="flex items-center gap-2 rounded-full border border-white/10 bg-black/30 py-1 pl-1 pr-3"
                  >
                    <Avatar
                      src={jc.avatarUrl}
                      alt={jc.name}
                      className="h-6 w-6 rounded-full"
                      fallbackClassName="text-[10px]"
                    />
                    <span className="text-xs font-medium text-zinc-100">{jc.name}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Opening Message Preview */}
          <div className="rounded-2xl border border-white/8 bg-surface-elevated/90 p-4">
            <div className="mb-2 flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
              <span>Opening Scene</span>
              <span className="text-zinc-500">by {character.creatorName}</span>
            </div>
            <div className="max-h-40 overflow-y-auto pr-1">
              <RpMessageText text={previewGreeting} />
            </div>
          </div>

          {/* Story Premise */}
          <div className="space-y-1.5">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
              Background
            </h4>
            <p className="whitespace-pre-line text-sm leading-relaxed text-zinc-300/90">
              {previewBackground.slice(0, 480)}
              {previewBackground.length > 480 ? "..." : ""}
            </p>
          </div>
        </div>

        {/* Sticky Actions */}
        <div className="flex flex-wrap items-center gap-2.5 border-t border-white/8 bg-surface/95 px-5 pt-4 pb-[calc(1rem+env(safe-area-inset-bottom))] backdrop-blur-xl sm:pb-4">
          <button
            type="button"
            onClick={handleStartFresh}
            className="flex flex-1 items-center justify-center gap-2 rounded-2xl bg-linear-to-r from-accent-primary to-accent px-5 py-3 text-sm font-semibold text-white shadow-lg shadow-accent-primary/25 transition hover:from-accent hover:to-accent-hover active:scale-[0.98]"
          >
            <MessageSquarePlus className="h-4.5 w-4.5" />
            <span>Start New Storyline</span>
          </button>

          {existingCount > 0 && (
            <Link
              href="/chats"
              onClick={onClose}
              className="flex items-center justify-center gap-1.5 rounded-2xl border border-accent-border/55 bg-accent-burgundy/45 px-4 py-3 text-sm font-medium text-[#EFE0E0] transition hover:bg-accent-border/55"
              title="Open saved conversations in Chats Inbox"
            >
              <MessageCircle className="h-4 w-4" />
              <span>Saved ({existingCount})</span>
            </Link>
          )}

          {!character.isSeeded && (
            <Link
              href={`/create?edit=${character.id}`}
              onClick={onClose}
              className="flex h-11.5 w-11.5 items-center justify-center rounded-2xl border border-white/12 bg-white/5 text-zinc-200 transition hover:bg-white/10"
              title="Edit character"
            >
              <Pencil className="h-4 w-4" />
            </Link>
          )}
        </div>
      </div>
    </div>
  );
}
