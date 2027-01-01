"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  MessageCircle,
  Search,
  Settings2,
  SlidersHorizontal,
  Sparkles,
} from "lucide-react";
import type { Character, FeedTab } from "@/types";
import { RECOMMENDED_TAGS } from "@/data/seed";
import { useApp } from "@/context/AppContext";
import { useToast } from "@/context/ToastContext";
import { Avatar } from "@/components/Avatar";
import { OpenSoulLogo } from "@/components/OpenSoulLogo";
import { CharacterCard } from "@/components/CharacterCard";
import { CharacterPreviewModal } from "@/components/CharacterPreviewModal";
import { SkeletonGrid } from "@/components/SkeletonGrid";
import { cn, formatCount } from "@/lib/utils";

const FEED_TABS: Array<{ id: FeedTab; label: string }> = [
  { id: "for-you", label: "For You" },
  { id: "new", label: "NEW" },
  { id: "trending", label: "Trending" },
];

export default function HomePage() {
  const router = useRouter();
  const {
    isHydrated,
    characters,
    isAuthenticated,
    needsOnboarding,
  } = useApp();
  const { showToast } = useToast();
  const [activeTab, setActiveTab] = useState<FeedTab>("for-you");
  const [showFilters, setShowFilters] = useState(false);
  const [selectedTag, setSelectedTag] = useState<string | null>(null);
  const [previewCharacter, setPreviewCharacter] = useState<Character | null>(null);

  const publicCharacters = useMemo(() => {
    return characters.filter((c) => c.visibility === "public");
  }, [characters]);

  const featuredSpotlight = useMemo(() => {
    return (
      publicCharacters.find((c) => c.id === "anya-natio") ??
      publicCharacters.find((c) => c.isFeatured) ??
      publicCharacters[0] ??
      null
    );
  }, [publicCharacters]);

  const displayedCharacters = useMemo(() => {
    let list = [...publicCharacters];
    if (selectedTag) {
      const q = selectedTag.toLowerCase();
      list = list.filter((c) => c.tags.some((t) => t.toLowerCase() === q));
    }

    if (activeTab === "new") {
      list.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    } else if (activeTab === "trending") {
      list.sort((a, b) => b.chatCount - a.chatCount);
    } else {
      // For You: prioritize featured & fresh user creations alongside high engagement
      list.sort((a, b) => {
        const scoreA = (a.isFeatured ? 50000 : 0) + (!a.isSeeded ? 60000 : 0) + a.chatCount;
        const scoreB = (b.isFeatured ? 50000 : 0) + (!b.isSeeded ? 60000 : 0) + b.chatCount;
        return scoreB - scoreA;
      });
    }
    return list;
  }, [publicCharacters, activeTab, selectedTag]);

  const handleQuickSpotlightChat = (character: Character) => {
    const targetRoute = `/chat/new?characterId=${encodeURIComponent(character.id)}`;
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
    <div className="mx-auto w-full max-w-360 px-3.5 pb-6 pt-3 sm:px-6 sm:pt-5">
      {/* Top Bar: Mobile Wordmark + Search Bar + Filter Icon */}
      <header className="sticky top-0 z-30 -mx-3.5 mb-4 border-b border-white/5 bg-background/82 px-3.5 pb-3 pt-2 backdrop-blur-xl sm:-mx-6 sm:px-6 md:static md:mx-0 md:border-none md:bg-transparent md:p-0 md:backdrop-blur-none">
        <div className="flex items-center gap-2.5">
          {/* Mobile Brand Mark */}
          <Link
            href="/"
            className="shrink-0 md:hidden"
            aria-label="OpenSoul Home"
          >
            <OpenSoulLogo size={40} className="shadow-lg shadow-accent-burgundy/50" />
          </Link>

          {/* Search trigger bar */}
          <button
            type="button"
            onClick={() => router.push("/search")}
            className="flex h-10 min-w-0 flex-1 items-center gap-2.5 rounded-full border border-white/9 bg-surface/90 px-3.5 text-left text-sm text-zinc-400 transition hover:border-accent/35 hover:text-zinc-200 sm:h-11 sm:px-4"
          >
            <Search className="h-4 w-4 shrink-0 text-zinc-400" />
            <span className="min-w-0 flex-1 truncate">Search characters, tropes, mafia, wlw...</span>
          </button>

          {/* Quick filter toggle */}
          <button
            type="button"
            onClick={() => setShowFilters((v) => !v)}
            aria-label="Toggle quick tag filters"
            className={cn(
              "flex h-10 w-10 shrink-0 items-center justify-center rounded-full border transition sm:h-11 sm:w-11",
              showFilters || selectedTag
                ? "border-accent/50 bg-accent/15 text-[#E2B8B8]"
                : "border-white/9 bg-surface/90 text-zinc-300 hover:border-white/20 hover:text-white"
            )}
          >
            <SlidersHorizontal className="h-4.5 w-4.5" />
          </button>

          {/* Mobile quick Settings button */}
          <Link
            href="/settings"
            aria-label="Settings"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-white/9 bg-surface/90 text-zinc-300 transition hover:border-white/20 hover:text-white md:hidden"
          >
            <Settings2 className="h-4.5 w-4.5" />
          </Link>
        </div>

        {/* Category Tabs */}
        <div className="mt-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-5">
            {FEED_TABS.map((tab) => {
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={cn(
                    "relative pb-1.5 font-display text-[15px] font-bold tracking-tight transition sm:text-base",
                    active ? "text-white" : "text-zinc-500 hover:text-zinc-300"
                  )}
                >
                  {tab.label}
                  {active && (
                    <span className="absolute inset-x-0 bottom-0 h-[2.5px] rounded-full bg-linear-to-r from-accent to-accent-hover" />
                  )}
                </button>
              );
            })}
          </div>
          <span className="hidden text-xs font-medium text-zinc-500 sm:inline">
            {displayedCharacters.length} characters · 100% free & unlimited
          </span>
        </div>

        {/* Quick Tag Filter Strip */}
        {(showFilters || selectedTag) && (
          <div className="no-scrollbar mt-3 flex items-center gap-1.5 overflow-x-auto pb-1">
            <button
              type="button"
              onClick={() => setSelectedTag(null)}
              className={cn(
                "shrink-0 rounded-full border px-3 py-1 text-xs font-medium transition",
                !selectedTag
                  ? "border-accent/60 bg-accent/20 text-[#EFE0E0]"
                  : "border-white/10 bg-surface text-zinc-400 hover:text-white"
              )}
            >
              All
            </button>
            {RECOMMENDED_TAGS.map((tag) => {
              const active = selectedTag === tag;
              return (
                <button
                  key={tag}
                  type="button"
                  onClick={() => setSelectedTag(active ? null : tag)}
                  className={cn(
                    "shrink-0 rounded-full border px-3 py-1 text-xs font-medium lowercase transition",
                    active
                      ? "border-accent/60 bg-accent/20 text-[#EFE0E0]"
                      : "border-white/10 bg-surface text-zinc-400 hover:border-white/20 hover:text-white"
                  )}
                >
                  {tag}
                </button>
              );
            })}
          </div>
        )}
      </header>

      {/* Featured Spotlight Hero (Anya Natio) */}
      {isHydrated && featuredSpotlight && activeTab === "for-you" && !selectedTag && (
        <section className="relative mb-5 overflow-hidden rounded-3xl border border-white/9 bg-surface shadow-2xl">
          <div className="absolute inset-0">
            <Avatar
              src={featuredSpotlight.avatarUrl}
              alt={featuredSpotlight.name}
              className="h-full w-full"
              imgClassName="object-cover object-[center_20%] opacity-60 blur-[2px] scale-105"
            />
            <div className="absolute inset-0 bg-linear-to-r from-background via-background/88 to-transparent" />
            <div className="absolute inset-0 bg-linear-to-t from-background/95 via-transparent to-black/25" />
          </div>

          <div className="relative flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between sm:p-7">
            <div className="max-w-xl space-y-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1 rounded-full border border-accent/40 bg-accent/20 px-2.5 py-0.5 text-[11px] font-semibold text-[#EFE0E0] backdrop-blur-md">
                  <Sparkles className="h-3 w-3" />
                  Featured Spotlight
                </span>
                <span className="rounded-full border border-white/10 bg-black/45 px-2.5 py-0.5 text-[11px] font-medium text-zinc-200 backdrop-blur-md">
                  {formatCount(featuredSpotlight.chatCount)} chats
                </span>
              </div>

              <h1 className="font-display text-2xl font-bold tracking-tight text-white sm:text-3xl">
                {featuredSpotlight.name}
              </h1>
              <p className="text-sm leading-relaxed text-zinc-300 sm:text-[15px]">
                {featuredSpotlight.title} — {featuredSpotlight.tagline}
              </p>

              <div className="flex flex-wrap items-center gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => handleQuickSpotlightChat(featuredSpotlight)}
                  className="inline-flex items-center gap-2 rounded-full bg-linear-to-r from-accent-primary to-accent px-5 py-2.5 text-sm font-semibold text-white shadow-lg shadow-accent-primary/30 transition hover:brightness-110 active:scale-[0.98]"
                >
                  <MessageCircle className="h-4 w-4" />
                  Start Scene
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewCharacter(featuredSpotlight)}
                  className="rounded-full border border-white/15 bg-white/6 px-4 py-2.5 text-sm font-medium text-zinc-100 backdrop-blur-md transition hover:bg-white/12"
                >
                  Read Intro
                </button>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setPreviewCharacter(featuredSpotlight)}
              className="hidden h-44 w-32 shrink-0 overflow-hidden rounded-2xl border border-white/15 shadow-2xl transition hover:scale-[1.03] sm:block lg:h-48 lg:w-36"
            >
              <Avatar
                src={featuredSpotlight.avatarUrl}
                alt={featuredSpotlight.name}
                className="h-full w-full"
              />
            </button>
          </div>
        </section>
      )}

      {/* Character Card Grid */}
      {!isHydrated ? (
        <SkeletonGrid count={10} />
      ) : displayedCharacters.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-3xl border border-white/8 bg-surface px-6 py-16 text-center">
          <p className="font-display text-lg font-bold text-white">No characters match that filter</p>
          <p className="mt-1 text-sm text-zinc-400">
            Clear your tag filter or create your own custom AI character.
          </p>
          <div className="mt-5 flex gap-3">
            <button
              type="button"
              onClick={() => setSelectedTag(null)}
              className="rounded-full border border-white/15 bg-white/6 px-5 py-2 text-sm font-medium text-white hover:bg-white/10"
            >
              Clear Filter
            </button>
            <Link
              href="/create"
              className="rounded-full bg-accent-primary px-5 py-2 text-sm font-semibold text-white hover:bg-accent"
            >
              Create One
            </Link>
          </div>
        </div>
      ) : (
        <section className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
          {displayedCharacters.map((character) => (
            <CharacterCard
              key={character.id}
              character={character}
              onClick={() => setPreviewCharacter(character)}
            />
          ))}
        </section>
      )}

      <CharacterPreviewModal
        character={previewCharacter}
        onClose={() => setPreviewCharacter(null)}
      />
    </div>
  );
}
