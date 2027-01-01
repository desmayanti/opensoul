"use client";

import { useState, useEffect } from "react";
import { cn, getInitials } from "@/lib/utils";

interface AvatarProps {
  src?: string;
  alt: string;
  className?: string;
  imgClassName?: string;
  fallbackClassName?: string;
  loading?: "eager" | "lazy";
}

const GRADIENT_PALETTES = [
  "from-accent-primary/80 via-accent-burgundy/90 to-zinc-950",
  "from-accent-burgundy/70 via-zinc-900 to-zinc-950",
  "from-amber-700/60 via-accent-burgundy/90 to-zinc-950",
  "from-indigo-700/65 via-slate-900 to-zinc-950",
  "from-accent-border/75 via-zinc-900 to-black",
];

function pickGradient(name: string): string {
  let hash = 0;
  for (let i = 0; i < name.length; i++) {
    hash = (hash * 31 + name.charCodeAt(i)) % GRADIENT_PALETTES.length;
  }
  return GRADIENT_PALETTES[Math.abs(hash)] ?? GRADIENT_PALETTES[0];
}

export function Avatar({
  src,
  alt,
  className,
  imgClassName,
  fallbackClassName,
  loading = "eager",
}: AvatarProps) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  const showImage = Boolean(src && src.trim() && !failed);

  return (
    <div
      className={cn(
        "relative overflow-hidden bg-zinc-900",
        className
      )}
    >
      {showImage ? (
        <img
          src={src}
          alt={alt}
          loading={loading}
          decoding="async"
          onError={() => setFailed(true)}
          className={cn("h-full w-full object-cover object-top", imgClassName)}
        />
      ) : (
        <div
          className={cn(
            "flex h-full w-full items-center justify-center bg-linear-to-br text-white/90 font-display font-bold tracking-tight select-none",
            pickGradient(alt),
            fallbackClassName
          )}
          style={{
            backgroundImage:
              "linear-gradient(145deg, rgba(139,0,0,0.45) 0%, rgba(24,24,31,0.95) 60%, #070709 100%)",
          }}
        >
          <span>{getInitials(alt)}</span>
        </div>
      )}
    </div>
  );
}
