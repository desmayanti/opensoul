"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { Sparkles } from "lucide-react";
import { AuthGate } from "@/components/AuthGate";
import { CharacterStudioForm } from "@/components/CharacterStudioForm";

function CreatePageInner() {
  const searchParams = useSearchParams();
  const editId = searchParams.get("edit");

  return (
    <div className="mx-auto w-full max-w-6xl px-4 pb-10 pt-4 sm:px-6 sm:pt-6">
      <header className="mb-6 flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-accent-hover">
            <Sparkles className="h-3.5 w-3.5" />
            Creator Studio
          </span>
          <h1 className="mt-1 font-display text-2xl font-bold tracking-tight text-white sm:text-3xl">
            {editId ? "Edit AI Character" : "Create AI Character"}
          </h1>
          <p className="mt-0.5 text-sm text-zinc-400">
            Craft solo legends or multi-character cast stories. Stored locally & free forever.
          </p>
        </div>
      </header>

      <CharacterStudioForm key={editId ?? "new"} editCharacterId={editId} />
    </div>
  );
}

export default function CreatePage() {
  return (
    <AuthGate>
      <Suspense
        fallback={
          <div className="mx-auto max-w-6xl px-4 py-12 text-center text-sm text-zinc-400">
            Loading studio...
          </div>
        }
      >
        <CreatePageInner />
      </Suspense>
    </AuthGate>
  );
}
