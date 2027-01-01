"use client";

import dynamic from "next/dynamic";
import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Check,
  Lock,
  LogOut,
  Pencil,
  Plus,
  Settings,
  Star,
  Trash2,
  Upload,
  UserCheck,
  X,
} from "lucide-react";
import type { Character, UserPersona } from "@/types";
import { useApp } from "@/context/AppContext";
import { useToast } from "@/context/ToastContext";
import { Avatar } from "@/components/Avatar";
import { AuthGate } from "@/components/AuthGate";
import { CharacterCard } from "@/components/CharacterCard";
import { DEFAULT_AVATAR_PRESETS, PERSONALITY_TRAITS } from "@/lib/authUtils";
import { cn, compressImageFile } from "@/lib/utils";

const CharacterPreviewModal = dynamic(
  () => import("@/components/CharacterPreviewModal").then((m) => m.CharacterPreviewModal),
  { ssr: false }
);
const PersonaModal = dynamic(
  () => import("@/components/PersonaModal").then((m) => m.PersonaModal),
  { ssr: false }
);

type BotFilter = "all" | "public" | "private";

function ProfilePageInner() {
  const router = useRouter();
  const {
    authUser,
    profile,
    personas,
    characters,
    chats,
    updateProfile,
    signOut,
    savePersona,
    deletePersona,
    setDefaultPersona,
    deleteCharacter,
  } = useApp();
  const { showToast } = useToast();

  const [editingProfile, setEditingProfile] = useState(false);
  const [draftName, setDraftName] = useState(profile.displayName);
  const [draftEmail, setDraftEmail] = useState(profile.email);
  const [draftAge, setDraftAge] = useState(profile.age ? String(profile.age) : "");
  const [draftPronouns, setDraftPronouns] = useState(profile.pronouns);
  const [draftTraits, setDraftTraits] = useState<string[]>(profile.personalityTraits ?? []);
  const [draftCustomPersonality, setDraftCustomPersonality] = useState(
    profile.personalityCustom ?? ""
  );
  const [draftBio, setDraftBio] = useState(profile.bio);
  const [draftAvatar, setDraftAvatar] = useState(profile.avatarUrl);

  const [personaModalOpen, setPersonaModalOpen] = useState(false);
  const [editingPersona, setEditingPersona] = useState<UserPersona | null>(null);

  const [botFilter, setBotFilter] = useState<BotFilter>("all");
  const [previewCharacter, setPreviewCharacter] = useState<Character | null>(null);

  const myBots = useMemo(() => {
    const userCreated = characters.filter((c) => !c.isSeeded);
    if (botFilter === "public") return userCreated.filter((c) => c.visibility === "public");
    if (botFilter === "private") {
      return userCreated.filter((c) => c.visibility === "private" || c.visibility === "draft");
    }
    return userCreated;
  }, [characters, botFilter]);

  const openProfileEdit = () => {
    setDraftName(profile.displayName);
    setDraftEmail(profile.email || authUser?.email || "");
    setDraftAge(profile.age ? String(profile.age) : "");
    setDraftPronouns(profile.pronouns);
    setDraftTraits(profile.personalityTraits ?? []);
    setDraftCustomPersonality(profile.personalityCustom ?? "");
    setDraftBio(profile.bio);
    setDraftAvatar(profile.avatarUrl);
    setEditingProfile(true);
  };

  const toggleDraftTrait = (trait: string) => {
    setDraftTraits((prev) =>
      prev.includes(trait) ? prev.filter((t) => t !== trait) : [...prev, trait]
    );
  };

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressImageFile(file, 256, 0.7);
      setDraftAvatar(compressed);
      showToast("Profile photo ready", "success");
    } catch {
      showToast("Could not read image", "error");
    }
  };

  const handleSaveProfile = (e: React.FormEvent) => {
    e.preventDefault();
    if (!draftName.trim()) {
      showToast("Display name is required", "error");
      return;
    }
    let parsedAge: number | null = null;
    if (draftAge.trim()) {
      const n = Number(draftAge);
      if (!Number.isInteger(n) || n < 13 || n > 120) {
        showToast("Age must be a number between 13 and 120", "error");
        return;
      }
      parsedAge = n;
    }
    updateProfile({
      displayName: draftName.trim(),
      email: draftEmail.trim(),
      age: parsedAge,
      pronouns: draftPronouns.trim(),
      personalityTraits: draftTraits,
      personalityCustom: draftCustomPersonality.trim(),
      bio: draftBio.trim(),
      avatarUrl: draftAvatar.trim(),
    });
    setEditingProfile(false);
    showToast("Profile & synced RP Persona updated", "success");
  };

  const handleDeleteBot = (e: React.MouseEvent, char: Character) => {
    e.stopPropagation();
    deleteCharacter(char.id);
    showToast(`Deleted "${char.name}"`, "info");
  };

  const allUserBotsCount = characters.filter((c) => !c.isSeeded).length;

  return (
    <div className="mx-auto w-full max-w-5xl space-y-7 px-4 pb-10 pt-4 sm:px-6 sm:pt-6">
      {/* Profile Hero Card */}
      <section className="relative overflow-hidden rounded-3xl border border-white/8 bg-linear-to-br from-[#1A090B] via-surface to-[#0D0D12] p-5 sm:p-6">
        <div className="pointer-events-none absolute -right-12 -top-12 h-44 w-44 rounded-full bg-accent/12 blur-3xl" />

        <div className="relative flex flex-col gap-5 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex items-start gap-4">
            <Avatar
              src={profile.avatarUrl}
              alt={profile.displayName}
              className="h-20 w-20 shrink-0 rounded-3xl border-2 border-accent/35 shadow-xl sm:h-22 sm:w-22"
              fallbackClassName="text-2xl"
            />
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="truncate font-display text-2xl font-bold tracking-tight text-slate-50">
                  {profile.displayName}
                </h1>
                {profile.age && (
                  <span className="rounded-full border border-accent-border/55 bg-accent-burgundy/55 px-2.5 py-0.5 text-[11px] font-semibold text-[#E2B8B8]">
                    {profile.age} yrs
                  </span>
                )}
                {profile.pronouns && (
                  <span className="rounded-full border border-white/10 bg-white/6 px-2.5 py-0.5 text-[11px] font-medium text-zinc-300">
                    {profile.pronouns}
                  </span>
                )}
              </div>
              <p className="text-xs font-medium text-[#E2B8B8]/90">
                {profile.handle}
                {(profile.email || authUser?.email) && (
                  <span className="text-zinc-500"> · {profile.email || authUser?.email}</span>
                )}
              </p>
              <p className="max-w-lg pt-1 text-sm leading-relaxed text-zinc-300">
                {profile.bio || "Add a short bio to customize your OpenSoul profile."}
              </p>
              {((profile.personalityTraits?.length ?? 0) > 0 || profile.personalityCustom) && (
                <div className="flex flex-wrap gap-1.5 pt-2">
                  {(profile.personalityTraits ?? []).map((trait) => (
                    <span
                      key={trait}
                      className="rounded-full border border-accent-border/50 bg-accent-burgundy/45 px-2.5 py-0.5 text-[11px] font-medium text-[#EFE0E0]"
                    >
                      {trait}
                    </span>
                  ))}
                  {profile.personalityCustom && (
                    <span className="rounded-full border border-white/10 bg-white/5 px-2.5 py-0.5 text-[11px] text-zinc-300">
                      {profile.personalityCustom}
                    </span>
                  )}
                </div>
              )}
            </div>
          </div>

          <div className="flex shrink-0 flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={openProfileEdit}
              className="inline-flex items-center gap-1.5 rounded-full border border-white/12 bg-white/6 px-4 py-2 text-xs font-semibold text-white transition hover:bg-white/12"
            >
              <Pencil className="h-3.5 w-3.5" />
              Edit Profile
            </button>
            <button
              type="button"
              onClick={async () => {
                await signOut();
                showToast("Signed out of OpenSoul", "info");
                router.replace("/auth");
              }}
              className="inline-flex items-center gap-1.5 rounded-full border border-accent-border/65 bg-accent-burgundy/55 px-3.5 py-2 text-xs font-semibold text-slate-50 transition hover:bg-accent-primary"
            >
              <LogOut className="h-3.5 w-3.5" />
              Log Out
            </button>
            <Link
              href="/settings"
              className="flex h-9 w-9 items-center justify-center rounded-full border border-white/12 bg-white/6 text-zinc-200 transition hover:bg-white/12"
              aria-label="Settings"
            >
              <Settings className="h-4 w-4" />
            </Link>
          </div>
        </div>

        {/* Stats Strip */}
        <div className="relative mt-5 grid grid-cols-4 gap-2 border-t border-white/7 pt-4 text-center sm:max-w-md sm:text-left">
          <div>
            <p className="font-display text-lg font-bold text-white">{allUserBotsCount}</p>
            <p className="text-[11px] text-zinc-400">My Bots</p>
          </div>
          <div>
            <p className="font-display text-lg font-bold text-white">{personas.length}</p>
            <p className="text-[11px] text-zinc-400">Personas</p>
          </div>
          <div>
            <p className="font-display text-lg font-bold text-white">{chats.length}</p>
            <p className="text-[11px] text-zinc-400">Chats</p>
          </div>
          <div>
            <p className="font-display text-lg font-bold text-white">
              {profile.followersCount}
            </p>
            <p className="text-[11px] text-zinc-400">Followers</p>
          </div>
        </div>
      </section>

      {/* Inline Profile Editor Modal */}
      {editingProfile && (
        <div
          className="fixed inset-0 z-60 flex items-center justify-center bg-black/75 p-4"
          onClick={() => setEditingProfile(false)}
        >
          <form
            onSubmit={handleSaveProfile}
            onClick={(e) => e.stopPropagation()}
            className="max-h-[90dvh] w-full max-w-lg space-y-4 overflow-y-auto rounded-3xl border border-accent-border/50 bg-surface p-5 pb-[calc(1rem+env(safe-area-inset-bottom))] sm:p-6"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-bold text-slate-50">Edit Profile</h2>
              <button
                type="button"
                onClick={() => setEditingProfile(false)}
                className="flex h-8 w-8 items-center justify-center rounded-full bg-white/6 text-zinc-300"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-3">
              <div className="flex items-center gap-3.5">
                <Avatar
                  src={draftAvatar}
                  alt={draftName || "User"}
                  className="h-16 w-16 shrink-0 rounded-full border-2 border-accent-border"
                  fallbackClassName="text-lg"
                />
                <div className="flex-1 space-y-2">
                  <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-accent-border/60 bg-accent-burgundy/45 px-3 py-1.5 text-xs font-medium text-slate-50 hover:bg-accent-border/60">
                    <Upload className="h-3.5 w-3.5 text-[#E2B8B8]" />
                    <span>Upload Photo</span>
                    <input type="file" accept="image/*" className="hidden" onChange={handleAvatarUpload} />
                  </label>
                  <input
                    type="url"
                    placeholder="Or paste avatar URL"
                    value={draftAvatar.startsWith("data:") ? "" : draftAvatar}
                    onChange={(e) => setDraftAvatar(e.target.value)}
                    className="w-full rounded-xl border border-white/10 bg-surface-elevated px-3 py-1.5 text-xs text-white outline-none focus:border-accent"
                  />
                </div>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-[11px] text-zinc-500">Presets:</span>
                {DEFAULT_AVATAR_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => setDraftAvatar(preset.url)}
                    title={preset.label}
                    className={cn(
                      "h-8 w-8 overflow-hidden rounded-full border-2 transition",
                      draftAvatar === preset.url
                        ? "border-accent-hover"
                        : "border-white/10 opacity-75 hover:opacity-100"
                    )}
                  >
                    <img src={preset.url} alt={preset.label} className="h-full w-full object-cover" />
                  </button>
                ))}
              </div>
            </div>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <input
                type="text"
                value={draftName}
                onChange={(e) => setDraftName(e.target.value)}
                placeholder="Display name"
                className="rounded-xl border border-white/10 bg-surface-elevated px-3.5 py-2.5 text-sm text-white outline-none focus:border-accent"
              />
              <input
                type="email"
                value={draftEmail}
                onChange={(e) => setDraftEmail(e.target.value)}
                readOnly={authUser?.mode === "supabase"}
                placeholder="Email"
                className="rounded-xl border border-white/10 bg-surface-elevated px-3.5 py-2.5 text-sm text-zinc-300 outline-none focus:border-accent read-only:opacity-70"
              />
              <input
                type="number"
                min={13}
                max={120}
                value={draftAge}
                onChange={(e) => setDraftAge(e.target.value)}
                placeholder="Age (Umur)"
                className="rounded-xl border border-white/10 bg-surface-elevated px-3.5 py-2.5 text-sm text-white outline-none focus:border-accent"
              />
              <input
                type="text"
                value={draftPronouns}
                onChange={(e) => setDraftPronouns(e.target.value)}
                placeholder="Pronouns (optional)"
                className="rounded-xl border border-white/10 bg-surface-elevated px-3.5 py-2.5 text-sm text-white outline-none focus:border-accent"
              />
            </div>
            <div className="space-y-2">
              <label className="block text-xs font-semibold text-zinc-300">
                Personality Traits (auto-synced to RP Persona)
              </label>
              <div className="flex flex-wrap gap-1.5">
                {PERSONALITY_TRAITS.map((trait) => {
                  const selected = draftTraits.includes(trait);
                  return (
                    <button
                      key={trait}
                      type="button"
                      onClick={() => toggleDraftTrait(trait)}
                      className={cn(
                        "rounded-full border px-2.5 py-1 text-[11px] font-medium transition",
                        selected
                          ? "border-accent bg-accent-burgundy/85 text-slate-50"
                          : "border-white/10 bg-surface-elevated text-zinc-400 hover:text-zinc-200"
                      )}
                    >
                      {trait}
                    </button>
                  );
                })}
              </div>
              <input
                type="text"
                maxLength={120}
                value={draftCustomPersonality}
                onChange={(e) => setDraftCustomPersonality(e.target.value)}
                placeholder="Custom personality trait..."
                className="w-full rounded-xl border border-white/10 bg-surface-elevated px-3.5 py-2 text-xs text-white outline-none focus:border-accent"
              />
            </div>
            <textarea
              rows={3}
              value={draftBio}
              onChange={(e) => setDraftBio(e.target.value)}
              placeholder="Write a short bio..."
              className="w-full resize-none rounded-xl border border-white/10 bg-surface-elevated px-3.5 py-2.5 text-sm text-white outline-none focus:border-accent"
            />
            <div className="flex gap-2.5">
              <button
                type="button"
                onClick={() => setEditingProfile(false)}
                className="flex-1 rounded-2xl border border-white/10 py-2.5 text-sm font-medium text-zinc-300"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="flex-1 rounded-2xl border border-accent/60 bg-linear-to-r from-accent-primary to-accent py-2.5 text-sm font-semibold text-white hover:from-accent hover:to-accent-hover"
              >
                Save & Sync Persona
              </button>
            </div>
          </form>
        </div>
      )}

      {/* User Personas Manager */}
      <section className="space-y-3.5">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="flex items-center gap-2 font-display text-lg font-bold text-white">
              <UserCheck className="h-5 w-5 text-accent-hover" />
              User Personas
            </h2>
            <p className="text-xs text-zinc-400">
              Create personas like &ldquo;Zoe Natio&rdquo; so every AI character remembers who you are playing.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setEditingPersona(null);
              setPersonaModalOpen(true);
            }}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-accent-primary/90 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-accent"
          >
            <Plus className="h-3.5 w-3.5" />
            New Persona
          </button>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {personas.map((persona) => (
            <div
              key={persona.id}
              className={cn(
                "flex flex-col justify-between gap-3 rounded-2xl border p-4 transition",
                persona.isDefault
                  ? "border-accent/45 bg-accent/7"
                  : "border-white/8 bg-surface"
              )}
            >
              <div className="flex items-start gap-3">
                <Avatar
                  src={persona.avatarUrl}
                  alt={persona.name}
                  className="h-12 w-12 shrink-0 rounded-2xl border border-white/10"
                  fallbackClassName="text-sm"
                />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="truncate font-display text-sm font-bold text-white">
                      {persona.name}
                    </h3>
                    {persona.pronouns && (
                      <span className="text-[11px] text-zinc-400">{persona.pronouns}</span>
                    )}
                    {persona.isDefault && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-accent/20 px-2 py-0.5 text-[10px] font-semibold text-[#EFE0E0]">
                        <Star className="h-2.5 w-2.5 fill-current" />
                        Default
                      </span>
                    )}
                  </div>
                  <p className="mt-1 line-clamp-3 text-xs leading-relaxed text-zinc-400">
                    {persona.description || "No description yet."}
                  </p>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 border-t border-white/6 pt-2.5">
                {!persona.isDefault && (
                  <button
                    type="button"
                    onClick={() => {
                      setDefaultPersona(persona.id);
                      showToast(`${persona.name} set as default persona`, "success");
                    }}
                    className="inline-flex items-center gap-1 rounded-full border border-white/10 px-2.5 py-1 text-[11px] font-medium text-zinc-300 hover:border-accent-hover/40 hover:text-[#EFE0E0]"
                  >
                    <Check className="h-3 w-3" />
                    Set Default
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setEditingPersona(persona);
                    setPersonaModalOpen(true);
                  }}
                  className="inline-flex items-center gap-1 rounded-full border border-white/10 px-2.5 py-1 text-[11px] font-medium text-zinc-300 hover:bg-white/8"
                >
                  <Pencil className="h-3 w-3" />
                  Edit
                </button>
                {personas.length > 1 && (
                  <button
                    type="button"
                    onClick={() => {
                      deletePersona(persona.id);
                      showToast(`Removed persona "${persona.name}"`, "info");
                    }}
                    className="inline-flex items-center gap-1 rounded-full border border-white/10 px-2.5 py-1 text-[11px] font-medium text-zinc-400 hover:border-accent/40 hover:text-[#E2B8B8]"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* My AI Bots */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-display text-lg font-bold text-white">My AI Bots</h2>
          <div className="flex items-center gap-1 rounded-full border border-white/8 bg-surface p-1">
            {(["all", "public", "private"] as BotFilter[]).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setBotFilter(tab)}
                className={cn(
                  "rounded-full px-3.5 py-1 text-xs font-semibold capitalize transition",
                  botFilter === tab
                    ? "bg-accent/20 text-[#EFE0E0]"
                    : "text-zinc-400 hover:text-white"
                )}
              >
                {tab === "private" && <Lock className="mr-1 inline h-3 w-3" />}
                {tab}
              </button>
            ))}
          </div>
        </div>

        {myBots.length === 0 ? (
          <div className="rounded-3xl border border-dashed border-white/12 bg-surface/70 px-6 py-12 text-center">
            <p className="font-display text-base font-bold text-white">
              No {botFilter === "all" ? "" : `${botFilter} `}characters created yet
            </p>
            <p className="mt-1 text-xs text-zinc-400">
              Use the Creator Studio to draft original bots or multi-character stories in seconds.
            </p>
            <Link
              href="/create"
              className="mt-4 inline-flex items-center gap-1.5 rounded-full bg-accent-primary px-5 py-2.5 text-xs font-semibold text-white hover:bg-accent"
            >
              <Plus className="h-3.5 w-3.5" />
              Create First Character
            </Link>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 lg:grid-cols-4">
            {myBots.map((char) => (
              <div key={char.id} className="group relative">
                <CharacterCard
                  character={char}
                  onClick={() => setPreviewCharacter(char)}
                />
                <div className="absolute left-2.5 bottom-auto top-10 z-10 flex gap-1.5 opacity-100 sm:opacity-0 sm:transition-opacity sm:group-hover:opacity-100">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      router.push(`/create?edit=${char.id}`);
                    }}
                    aria-label={`Edit ${char.name}`}
                    className="flex h-7 w-7 items-center justify-center rounded-full border border-white/15 bg-black/80 text-white hover:bg-accent"
                  >
                    <Pencil className="h-3 w-3" />
                  </button>
                  <button
                    type="button"
                    onClick={(e) => handleDeleteBot(e, char)}
                    aria-label={`Delete ${char.name}`}
                    className="flex h-7 w-7 items-center justify-center rounded-full border border-white/15 bg-black/80 text-[#EFE0E0] hover:bg-accent-primary"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <PersonaModal
        open={personaModalOpen}
        editingPersona={editingPersona}
        onClose={() => setPersonaModalOpen(false)}
        onSave={(data) => {
          savePersona(data);
          showToast(
            data.id ? `Updated "${data.name}"` : `Created persona "${data.name}"`,
            "success"
          );
        }}
      />

      <CharacterPreviewModal
        character={previewCharacter}
        onClose={() => setPreviewCharacter(null)}
      />
    </div>
  );
}

export default function ProfilePage() {
  return (
    <AuthGate>
      <ProfilePageInner />
    </AuthGate>
  );
}
