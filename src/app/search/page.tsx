"use client";

import dynamic from "next/dynamic";
import { useMemo, useState } from "react";
import { Clock, Search, Trash2, TrendingUp, X } from "lucide-react";
import type { Character } from "@/types";
import { RECOMMENDED_TAGS } from "@/data/seed";
import { useApp } from "@/context/AppContext";
import { CharacterCard } from "@/components/CharacterCard";
import { cn } from "@/lib/utils";

const CharacterPreviewModal = dynamic(
  () => import("@/components/CharacterPreviewModal").then((m) => m.CharacterPreviewModal),
  { ssr: false }
);

export default function SearchPage() {
  const {
    characters,
    searchHistory,
    addSearchHistory,
    removeSearchHistory,
    clearSearchHistory,
  } = useApp();

  const [query, setQuery] = useState("");
  const [previewCharacter, setPreviewCharacter] = useState<Character | null>(null);

  const searchableCharacters = useMemo(() => {
    return characters.filter((c) => c.visibility === "public");
  }, [characters]);

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    return searchableCharacters.filter((c) => {
      const hay = [
        c.name,
        c.title,
        c.tagline,
        c.storyBackground,
        c.creatorName,
        ...c.tags,
      ]
        .join(" ")
        .toLowerCase();
      return hay.includes(q);
    });
  }, [query, searchableCharacters]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (query.trim()) {
      addSearchHistory(query.trim());
    }
  };

  const applyChip = (term: string) => {
    setQuery(term);
    addSearchHistory(term);
  };

  return (
    <div className="mx-auto w-full max-w-6xl px-4 pb-8 pt-4 sm:px-6 sm:pt-6">
      <div className="mb-5">
        <h1 className="font-display text-2xl font-bold tracking-tight text-white">
          Discover
        </h1>
        <p className="mt-0.5 text-sm text-zinc-400">
          Search characters by name, premise, lore, or trope tag.
        </p>
      </div>

      {/* Live Search Form */}
      <form onSubmit={handleSubmit} className="relative mb-6">
        <Search className="pointer-events-none absolute left-4 top-1/2 h-4.5 w-4.5 -translate-y-1/2 text-zinc-400" />
        <input
          type="text"
          inputMode="search"
          enterKeyHint="search"
          autoFocus
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search Anya, vampire, roommate, enemies-to-lovers..."
          className="h-12 w-full rounded-full border border-white/10 bg-surface pl-11 pr-11 text-sm text-white placeholder-zinc-500 outline-none transition focus:border-accent/60 focus:ring-2 focus:ring-accent/15"
        />
        {query && (
          <button
            type="button"
            onClick={() => setQuery("")}
            aria-label="Clear search"
            className="absolute right-3 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-full bg-white/8 text-zinc-300 hover:bg-white/15"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}
      </form>

      {/* Search History & Recommended Tags */}
      {!query.trim() && (
        <div className="mb-8 space-y-6">
          {searchHistory.length > 0 && (
            <section className="space-y-2.5">
              <div className="flex items-center justify-between">
                <h2 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-zinc-400">
                  <Clock className="h-3.5 w-3.5 text-zinc-400" />
                  Search History
                </h2>
                <button
                  type="button"
                  onClick={clearSearchHistory}
                  className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium text-zinc-400 transition hover:bg-white/6 hover:text-[#E2B8B8]"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Clear All
                </button>
              </div>
              <div className="flex flex-wrap gap-2">
                {searchHistory.map((term) => (
                  <div
                    key={term}
                    className="inline-flex items-center gap-1 rounded-full border border-white/10 bg-surface py-1.5 pl-3.5 pr-2 text-xs text-zinc-200 transition hover:border-accent/40"
                  >
                    <button
                      type="button"
                      onClick={() => setQuery(term)}
                      className="font-medium hover:text-white"
                    >
                      {term}
                    </button>
                    <button
                      type="button"
                      onClick={() => removeSearchHistory(term)}
                      aria-label={`Remove ${term}`}
                      className="rounded-full p-0.5 text-zinc-500 hover:bg-white/10 hover:text-zinc-200"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </div>
                ))}
              </div>
            </section>
          )}

          <section className="space-y-3">
            <h2 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-zinc-400">
              <TrendingUp className="h-3.5 w-3.5 text-accent-hover" />
              Recommended Tags
            </h2>
            <div className="flex flex-wrap gap-2">
              {RECOMMENDED_TAGS.map((tag) => (
                <button
                  key={tag}
                  type="button"
                  onClick={() => applyChip(tag)}
                  className={cn(
                    "rounded-full border border-white/9 bg-surface-elevated px-3.5 py-1.5 text-xs font-medium lowercase text-zinc-200 transition hover:border-accent/50 hover:bg-accent/15 hover:text-[#EFE0E0]"
                  )}
                >
                  #{tag}
                </button>
              ))}
            </div>
          </section>

          <section className="space-y-3 pt-2">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
              Popular Right Now
            </h2>
            <div className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 lg:grid-cols-4">
              {[...searchableCharacters]
                .sort((a, b) => b.chatCount - a.chatCount)
                .slice(0, 8)
                .map((ch) => (
                  <CharacterCard
                    key={ch.id}
                    character={ch}
                    onClick={() => setPreviewCharacter(ch)}
                  />
                ))}
            </div>
          </section>
        </div>
      )}

      {/* Filtered Live Results */}
      {query.trim() && (
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-zinc-400">
              {results.length} {results.length === 1 ? "result" : "results"} for{" "}
              <span className="font-semibold text-white">&ldquo;{query.trim()}&rdquo;</span>
            </p>
            <button
              type="button"
              onClick={() => addSearchHistory(query.trim())}
              className="text-xs font-medium text-accent-hover hover:text-[#E2B8B8]"
            >
              Save to history
            </button>
          </div>

          {results.length === 0 ? (
            <div className="rounded-3xl border border-white/8 bg-surface px-6 py-16 text-center">
              <p className="font-display text-lg font-bold text-white">No matches found</p>
              <p className="mt-1 text-sm text-zinc-400">
                Try another trope tag like{" "}
                <button
                  type="button"
                  onClick={() => applyChip("wlw")}
                  className="text-accent-hover underline-offset-2 hover:underline"
                >
                  wlw
                </button>
                ,{" "}
                <button
                  type="button"
                  onClick={() => applyChip("mafia")}
                  className="text-accent-hover underline-offset-2 hover:underline"
                >
                  mafia
                </button>
                , or{" "}
                <button
                  type="button"
                  onClick={() => applyChip("vampire")}
                  className="text-accent-hover underline-offset-2 hover:underline"
                >
                  vampire
                </button>
                .
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 lg:grid-cols-4">
              {results.map((ch) => (
                <CharacterCard
                  key={ch.id}
                  character={ch}
                  onClick={() => setPreviewCharacter(ch)}
                />
              ))}
            </div>
          )}
        </section>
      )}

      <CharacterPreviewModal
        character={previewCharacter}
        onClose={() => setPreviewCharacter(null)}
      />
    </div>
  );
}
