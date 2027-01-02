"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Check,
  MessageCircle,
  MessageSquare,
  Pencil,
  Plus,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import { useApp } from "@/context/AppContext";
import { useToast } from "@/context/ToastContext";
import { Avatar } from "@/components/Avatar";
import { AuthGate } from "@/components/AuthGate";
import {
  formatRelativeTime,
  getActiveMessageText,
  stripRpMarkers,
} from "@/lib/utils";

function ChatsPageInner() {
  const router = useRouter();
  const {
    isHydrated,
    chats,
    characters,
    personas,
    getCharacterById,
    renameChat,
    deleteChat,
  } = useApp();
  const { showToast } = useToast();

  const [editingSessionId, setEditingSessionId] = useState<string | null>(null);
  const [titleDraft, setTitleDraft] = useState("");

  // Display every saved ConversationSession independently, newest first,
  // with auto-numbering for parallel unlabeled timelines of the same character.
  const sortedChats = useMemo(() => {
    const valid = [...chats]
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      .map((chat) => ({
        chat,
        character: getCharacterById(chat.characterId),
        persona: personas.find((p) => p.id === chat.personaId) ?? null,
      }))
      .filter((item) => Boolean(item.character));

    // Count total sessions per character & assign oldest->newest timeline index
    const totalByChar = new Map<string, number>();
    const orderedAsc = [...valid].sort((a, b) =>
      a.chat.createdAt.localeCompare(b.chat.createdAt)
    );
    const indexBySession = new Map<string, number>();
    for (const item of orderedAsc) {
      const next = (totalByChar.get(item.chat.characterId) ?? 0) + 1;
      totalByChar.set(item.chat.characterId, next);
      indexBySession.set(item.chat.id, next);
    }

    return valid.map((item) => ({
      ...item,
      charSessionCount: totalByChar.get(item.chat.characterId) ?? 1,
      timelineNumber: indexBySession.get(item.chat.id) ?? 1,
    }));
  }, [chats, getCharacterById, personas]);

  const suggestions = useMemo(() => {
    return characters.filter((c) => c.visibility === "public").slice(0, 4);
  }, [characters]);

  const handleStartRename = (
    e: React.MouseEvent,
    sessionId: string,
    currentTitle?: string
  ) => {
    e.preventDefault();
    e.stopPropagation();
    setEditingSessionId(sessionId);
    setTitleDraft(currentTitle ?? "");
  };

  const handleSaveRename = (e: React.FormEvent | React.MouseEvent, sessionId: string) => {
    e.preventDefault();
    e.stopPropagation();
    renameChat(sessionId, titleDraft);
    setEditingSessionId(null);
    setTitleDraft("");
    showToast("Storyline label updated", "success");
  };

  const handleDelete = (
    e: React.MouseEvent,
    sessionId: string,
    label: string
  ) => {
    e.preventDefault();
    e.stopPropagation();
    deleteChat(sessionId);
    showToast(`Deleted "${label}"`, "info");
  };

  return (
    <div className="mx-auto w-full max-w-4xl px-4 pb-8 pt-4 sm:px-6 sm:pt-6">
      <header className="mb-6 flex items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-50">
            Chats
          </h1>
          <p className="mt-0.5 text-sm text-zinc-400">
            {sortedChats.length} saved {sortedChats.length === 1 ? "storyline" : "storylines"} · parallel routes supported
          </p>
        </div>
        <Link
          href="/create"
          className="inline-flex items-center gap-1.5 rounded-full border border-accent-border/60 bg-accent-primary/90 px-4 py-2 text-xs font-semibold text-slate-50 shadow-md shadow-accent-burgundy/40 transition hover:bg-accent-hover"
        >
          <Plus className="h-3.5 w-3.5" />
          New Bot
        </Link>
      </header>

      {!isHydrated ? (
        <div className="space-y-3">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-22 rounded-2xl border border-white/6 skeleton-shimmer" />
          ))}
        </div>
      ) : sortedChats.length === 0 ? (
        <div className="space-y-6">
          <div className="rounded-3xl border border-white/8 bg-surface px-6 py-12 text-center">
            <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-accent-burgundy/65 text-accent-hover">
              <MessageCircle className="h-6 w-6" />
            </div>
            <h2 className="font-display text-lg font-bold text-slate-50">
              Your inbox is quiet
            </h2>
            <p className="mx-auto mt-1 max-w-sm text-sm text-zinc-400">
              Start a storyline from Explore. Every new chat saves as its own separate timeline once you send your first message.
            </p>
          </div>

          <section className="space-y-3">
            <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-zinc-400">
              <Sparkles className="h-3.5 w-3.5 text-accent-hover" />
              Start a fresh storyline
            </h3>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {suggestions.map((ch) => (
                <button
                  key={ch.id}
                  type="button"
                  onClick={() =>
                    router.push(`/chat/new?characterId=${encodeURIComponent(ch.id)}`)
                  }
                  className="flex items-center gap-3.5 rounded-2xl border border-white/8 bg-surface p-3 text-left transition hover:border-accent-border/65 hover:bg-surface-elevated"
                >
                  <Avatar
                    src={ch.avatarUrl}
                    alt={ch.name}
                    className="h-14 w-14 shrink-0 rounded-xl"
                    fallbackClassName="text-base"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-display text-sm font-bold text-slate-50">
                      {ch.name}
                    </p>
                    <p className="mt-0.5 line-clamp-2 text-xs text-zinc-400">
                      {ch.title}
                    </p>
                  </div>
                </button>
              ))}
            </div>
          </section>
        </div>
      ) : (
        <div className="space-y-2.5">
          {sortedChats.map(
            ({ chat, character, persona, charSessionCount, timelineNumber }) => {
              if (!character) return null;
              const lastMsg = chat.messages[chat.messages.length - 1];
              const preview = lastMsg
                ? stripRpMarkers(getActiveMessageText(lastMsg))
                : "Start the conversation...";
              const isRenaming = editingSessionId === chat.id;
              const displayLabel =
                chat.title?.trim() ||
                (charSessionCount > 1 ? `Timeline #${timelineNumber}` : "");

              return (
                <div
                  key={chat.id}
                  className="group relative flex items-center gap-3.5 rounded-2xl border border-white/7 bg-surface/95 p-3.5 transition hover:border-accent-border/60 hover:bg-surface-elevated"
                >
                  <Link
                    href={`/chat/${chat.id}`}
                    className="flex min-w-0 flex-1 items-center gap-3.5"
                  >
                    <div className="relative shrink-0">
                      <Avatar
                        src={character.avatarUrl}
                        alt={character.name}
                        className="h-14 w-14 rounded-2xl border border-white/10"
                        fallbackClassName="text-base"
                      />
                      {character.joinedCharacterIds.length > 0 && (
                        <span className="absolute -bottom-1 -right-1 flex h-5 min-w-5 items-center justify-center rounded-full border border-surface bg-accent-primary px-1 text-[9.5px] font-bold text-slate-50">
                          +{character.joinedCharacterIds.length}
                        </span>
                      )}
                      {chat.hasUnreadProactive && (
                        <span
                          aria-label="Unread proactive message"
                          className="absolute -top-1 -right-1 h-3 w-3 rounded-full border-2 border-surface bg-accent-hover"
                        />
                      )}
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                          <h2 className="truncate font-display text-[15px] font-bold text-slate-50">
                            {character.name}
                          </h2>
                          {chat.hasUnreadProactive && !isRenaming && (
                            <span className="shrink-0 rounded-full border border-accent/60 bg-accent-primary/80 px-2 py-0.5 text-[9.5px] font-bold uppercase tracking-wide text-slate-50">
                              Missed you
                            </span>
                          )}
                          {displayLabel && !isRenaming && (
                            <span className="shrink-0 rounded-full border border-accent-border/55 bg-accent-burgundy/60 px-2 py-0.5 text-[10px] font-semibold text-[#EFE0E0]">
                              {displayLabel}
                            </span>
                          )}
                          {persona && (
                            <span className="hidden shrink-0 rounded-full bg-white/7 px-2 py-0.5 text-[10px] font-medium text-zinc-300 sm:inline">
                              as {persona.name}
                            </span>
                          )}
                        </div>
                        <span className="shrink-0 text-[11px] font-medium text-zinc-500">
                          {formatRelativeTime(chat.updatedAt)}
                        </span>
                      </div>

                      {!isRenaming && (
                        <div className="mt-1 flex items-center gap-2">
                          <p className="min-w-0 flex-1 line-clamp-1 text-xs text-zinc-400">
                            {lastMsg?.role === "user" && (
                              <span className="mr-1 font-semibold text-[#E2B8B8]">
                                You:
                              </span>
                            )}
                            {preview}
                          </p>
                          <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-white/8 bg-white/4 px-2 py-0.5 text-[10px] font-medium text-zinc-300">
                            <MessageSquare className="h-2.5 w-2.5 text-accent-hover" />
                            {chat.messages.length}
                          </span>
                        </div>
                      )}
                    </div>
                  </Link>

                  {isRenaming ? (
                    <form
                      onSubmit={(e) => handleSaveRename(e, chat.id)}
                      onClick={(e) => e.stopPropagation()}
                      className="flex items-center gap-1.5"
                    >
                      <input
                        type="text"
                        autoFocus
                        maxLength={48}
                        value={titleDraft}
                        onChange={(e) => setTitleDraft(e.target.value)}
                        placeholder="Label e.g. Route 1"
                        className="w-36 rounded-lg border border-accent-border bg-background px-2.5 py-1.5 text-xs text-slate-50 outline-none sm:w-44"
                      />
                      <button
                        type="submit"
                        aria-label="Save storyline label"
                        className="flex h-7 w-7 items-center justify-center rounded-lg bg-accent-primary text-slate-50 hover:bg-accent-hover"
                      >
                        <Check className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingSessionId(null)}
                        aria-label="Cancel rename"
                        className="flex h-7 w-7 items-center justify-center rounded-lg bg-white/8 text-zinc-300 hover:bg-white/15"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </form>
                  ) : (
                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        onClick={(e) =>
                          handleStartRename(e, chat.id, chat.title)
                        }
                        title="Rename storyline"
                        aria-label={`Rename storyline with ${character.name}`}
                        className="flex h-8 w-8 items-center justify-center rounded-xl text-zinc-500 transition hover:bg-white/8 hover:text-slate-50"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={(e) =>
                          handleDelete(
                            e,
                            chat.id,
                            displayLabel
                              ? `${character.name} (${displayLabel})`
                              : character.name
                          )
                        }
                        title="Delete this storyline only"
                        aria-label={`Delete storyline with ${character.name}`}
                        className="flex h-8 w-8 items-center justify-center rounded-xl text-zinc-500 transition hover:bg-accent-burgundy/70 hover:text-[#E2B8B8]"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  )}
                </div>
              );
            }
          )}
        </div>
      )}
    </div>
  );
}

export default function ChatsPage() {
  return (
    <AuthGate>
      <ChatsPageInner />
    </AuthGate>
  );
}
