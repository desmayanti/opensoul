"use client";

import { Lock, MessageSquare } from "lucide-react";
import type { Character } from "@/types";
import { Avatar } from "@/components/Avatar";
import { cn, formatCount } from "@/lib/utils";

interface CharacterCardProps {
  character: Character;
  onClick?: () => void;
  className?: string;
}

export function CharacterCard({
  character,
  onClick,
  className,
}: CharacterCardProps) {
  const isPrivate = character.visibility === "private" || character.visibility === "draft";

  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "group relative aspect-3/4 w-full overflow-hidden rounded-2xl border border-white/8 bg-surface text-left shadow-lg transition-all duration-300 hover:-translate-y-0.5 hover:border-accent/40 hover:shadow-accent-burgundy/40 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent",
        className
      )}
    >
      <Avatar
        src={character.avatarUrl}
        alt={character.name}
        className="h-full w-full"
        imgClassName="transition-transform duration-500 ease-out group-hover:scale-[1.04]"
        fallbackClassName="text-3xl"
      />

      {/* Top vignette for badge legibility */}
      <div className="pointer-events-none absolute inset-x-0 top-0 h-20 bg-linear-to-b from-black/55 to-transparent" />

      {/* Bottom dark gradient overlay (SeaSoul style) */}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-[58%] bg-linear-to-t from-background via-background/75 to-transparent" />

      {/* Top-left featured / draft pill */}
      <div className="absolute left-2.5 top-2.5 flex items-center gap-1.5">
        {character.visibility === "draft" && (
          <span className="rounded-full border border-amber-400/30 bg-amber-500/20 px-2 py-0.5 text-[10px] font-semibold text-amber-200 backdrop-blur-md">
            Draft
          </span>
        )}
        {character.joinedCharacterIds.length > 0 && (
          <span className="rounded-full border border-accent-hover/30 bg-accent/20 px-2 py-0.5 text-[10px] font-semibold text-[#EFE0E0] backdrop-blur-md">
            +{character.joinedCharacterIds.length} Cast
          </span>
        )}
      </div>

      {/* Top-right chat count badge */}
      <div className="absolute right-2.5 top-2.5 flex items-center gap-1 rounded-full border border-white/10 bg-black/55 px-2 py-0.5 text-[11px] font-semibold text-zinc-100 backdrop-blur-md">
        <MessageSquare className="h-2.5 w-2.5 text-accent-hover" />
        <span>{formatCount(character.chatCount)}</span>
      </div>

      {/* Bottom metadata */}
      <div className="absolute inset-x-0 bottom-0 p-3 sm:p-3.5">
        <div className="flex items-center gap-1.5">
          <h3 className="truncate font-display text-[15px] font-bold leading-tight text-white sm:text-base">
            {character.name}
          </h3>
          {isPrivate && (
            <Lock
              className="h-3.5 w-3.5 shrink-0 text-[#E2B8B8]/90"
              aria-label="Private character"
            />
          )}
        </div>
        <p className="mt-1 line-clamp-2 text-[11.5px] leading-snug text-zinc-300/90 sm:text-xs">
          {character.tagline || character.title}
        </p>
        {character.tags.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-1">
            {character.tags.slice(0, 2).map((tag) => (
              <span
                key={tag}
                className="rounded-full border border-white/10 bg-white/7 px-2 py-0.5 text-[9.5px] font-medium lowercase tracking-wide text-zinc-200 backdrop-blur-sm"
              >
                {tag}
              </span>
            ))}
          </div>
        )}
      </div>
    </button>
  );
}
