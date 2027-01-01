"use client";

import { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Check, Loader2, Sparkles, Upload } from "lucide-react";
import { useApp } from "@/context/AppContext";
import { useToast } from "@/context/ToastContext";
import { AuthSplashScreen } from "@/components/AuthGate";
import { Avatar } from "@/components/Avatar";
import { OpenSoulLogo } from "@/components/OpenSoulLogo";
import {
  DEFAULT_AVATAR_PRESETS,
  PERSONALITY_TRAITS,
  sanitizeNextPath,
} from "@/lib/authUtils";
import { cn, compressImageFile } from "@/lib/utils";

const PRONOUN_PRESETS = ["she/her", "he/him", "they/them"];

function OnboardingInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const nextPath = sanitizeNextPath(searchParams.get("next"));

  const {
    isHydrated,
    authUser,
    isAuthenticated,
    needsOnboarding,
    profile,
    completeOnboarding,
  } = useApp();
  const { showToast } = useToast();

  const [avatarUrl, setAvatarUrl] = useState(DEFAULT_AVATAR_PRESETS[0].url);
  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [age, setAge] = useState("");
  const [pronouns, setPronouns] = useState("");
  const [personalityTraits, setPersonalityTraits] = useState<string[]>([]);
  const [personalityCustom, setPersonalityCustom] = useState("");
  const [bio, setBio] = useState("");
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (!isHydrated) return;
    if (!isAuthenticated) {
      const nextParam = nextPath !== "/" ? `?next=${encodeURIComponent(nextPath)}` : "";
      router.replace(`/auth${nextParam}`);
      return;
    }
    if (!needsOnboarding) {
      router.replace(nextPath);
      return;
    }
    setDisplayName((prev) => prev || authUser?.displayName || profile.displayName || "");
    setEmail((prev) => prev || authUser?.email || profile.email || "");
    setAvatarUrl((prev) =>
      authUser?.avatarUrl || profile.avatarUrl
        ? authUser?.avatarUrl || profile.avatarUrl
        : prev
    );
    if (profile.age) setAge((prev) => prev || String(profile.age));
    if (profile.pronouns) setPronouns((prev) => prev || profile.pronouns);
    if (profile.personalityTraits?.length) {
      setPersonalityTraits((prev) =>
        prev.length ? prev : profile.personalityTraits
      );
    }
    if (profile.personalityCustom) {
      setPersonalityCustom((prev) => prev || profile.personalityCustom);
    }
    if (profile.bio) setBio((prev) => prev || profile.bio);
  }, [isHydrated, isAuthenticated, needsOnboarding, authUser, profile, nextPath, router]);

  const toggleTrait = (trait: string) => {
    setPersonalityTraits((prev) =>
      prev.includes(trait) ? prev.filter((t) => t !== trait) : [...prev, trait]
    );
  };

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressImageFile(file, 512, 0.85);
      setAvatarUrl(compressed);
      showToast("Profile photo uploaded", "success");
    } catch {
      showToast("Could not load that image", "error");
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = displayName.trim();
    if (!cleanName) {
      showToast("Please enter your Display Name", "error");
      return;
    }
    const parsedAge = Number(age);
    if (!Number.isInteger(parsedAge) || parsedAge < 13 || parsedAge > 120) {
      showToast("Please enter a valid age (13–120)", "error");
      return;
    }
    if (personalityTraits.length === 0 && !personalityCustom.trim()) {
      showToast("Pick at least one personality trait or type your own", "error");
      return;
    }

    setIsSaving(true);
    try {
      await completeOnboarding({
        displayName: cleanName,
        email: email.trim() || authUser?.email || "",
        age: parsedAge,
        pronouns: pronouns.trim(),
        personalityTraits,
        personalityCustom: personalityCustom.trim(),
        bio: bio.trim(),
        avatarUrl,
      });
      showToast("Profile saved & synced to your active RP Persona!", "success");
      router.replace(nextPath);
    } finally {
      setIsSaving(false);
    }
  };

  if (!isHydrated || !isAuthenticated || !needsOnboarding) {
    return (
      <AuthSplashScreen
        label={
          !isHydrated
            ? "Checking your session..."
            : !isAuthenticated
              ? "Redirecting to login..."
              : "Entering OpenSoul..."
        }
      />
    );
  }

  return (
    <div className="relative flex min-h-dvh w-full items-center justify-center bg-background px-4 py-8">
      <div
        className="pointer-events-none fixed inset-0"
        style={{
          backgroundImage:
            "radial-gradient(600px circle at 50% 0%, rgba(139,0,0,0.22), transparent 64%), radial-gradient(460px circle at 85% 90%, rgba(69,10,10,0.25), transparent 62%)",
        }}
      />

      <form
        onSubmit={handleSubmit}
        className="relative w-full max-w-xl space-y-6 rounded-3xl border border-accent-border/50 bg-surface/94 p-6 shadow-2xl shadow-black/75 backdrop-blur-2xl sm:p-8"
      >
        {/* Header */}
        <div className="flex items-center gap-3.5">
          <OpenSoulLogo size={44} />
          <div>
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold uppercase tracking-widest text-[#E2B8B8]">
              <Sparkles className="h-3 w-3 text-accent-hover" />
              Final Step
            </span>
            <h1 className="font-display text-2xl font-bold tracking-tight text-slate-50">
              Complete Your Profile
            </h1>
            <p className="text-xs text-zinc-400">
              Automatically saved as your default RP Persona so every character knows you.
            </p>
          </div>
        </div>

        {/* Profile Photo + Default Presets */}
        <div className="space-y-3 rounded-2xl border border-white/7 bg-surface-elevated/80 p-4">
          <div className="flex flex-col items-center gap-4 sm:flex-row">
            <Avatar
              src={avatarUrl}
              alt={displayName || "Profile"}
              className="h-24 w-24 shrink-0 rounded-full border-2 border-accent-border shadow-lg shadow-accent-burgundy/50"
              fallbackClassName="text-2xl"
            />
            <div className="w-full space-y-3 text-center sm:text-left">
              <label className="inline-flex cursor-pointer items-center gap-2 rounded-full border border-accent-border/70 bg-accent-burgundy/55 px-4 py-2 text-xs font-semibold text-slate-50 transition hover:bg-accent-border/65">
                <Upload className="h-3.5 w-3.5 text-[#E2B8B8]" />
                <span>Upload Profile Photo</span>
                <input
                  type="file"
                  accept="image/*"
                  onChange={handleUpload}
                  className="hidden"
                />
              </label>
              <div>
                <p className="mb-1.5 text-[11px] text-zinc-500">Or pick a crimson preset:</p>
                <div className="flex items-center justify-center gap-2 sm:justify-start">
                  {DEFAULT_AVATAR_PRESETS.map((preset) => {
                    const selected = avatarUrl === preset.url;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => setAvatarUrl(preset.url)}
                        title={preset.label}
                        className={cn(
                          "relative h-10 w-10 overflow-hidden rounded-full border-2 transition",
                          selected
                            ? "scale-105 border-accent-hover"
                            : "border-white/10 opacity-75 hover:opacity-100"
                        )}
                      >
                        <img
                          src={preset.url}
                          alt={preset.label}
                          className="h-full w-full object-cover"
                        />
                        {selected && (
                          <span className="absolute inset-0 flex items-center justify-center bg-black/35">
                            <Check className="h-4 w-4 text-slate-50" />
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Name, Email, Age, Pronouns */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-zinc-300">
              Display Name *
            </label>
            <input
              type="text"
              required
              maxLength={40}
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="e.g. Zoe Natio"
              className="w-full rounded-xl border border-white/10 bg-surface-elevated px-3.5 py-2.5 text-sm text-slate-50 placeholder-zinc-500 outline-none focus:border-accent"
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-zinc-300">
              Email
            </label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              readOnly={authUser?.mode === "supabase"}
              placeholder="you@example.com"
              className="w-full rounded-xl border border-white/10 bg-surface-elevated/70 px-3.5 py-2.5 text-sm text-zinc-300 outline-none focus:border-accent read-only:opacity-75"
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-zinc-300">
              Age (Umur) *
            </label>
            <input
              type="number"
              required
              min={13}
              max={120}
              value={age}
              onChange={(e) => setAge(e.target.value)}
              placeholder="e.g. 22"
              className="w-full rounded-xl border border-white/10 bg-surface-elevated px-3.5 py-2.5 text-sm text-slate-50 placeholder-zinc-500 outline-none focus:border-accent"
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-zinc-300">
              Pronouns <span className="font-normal text-zinc-500">(optional)</span>
            </label>
            <div className="space-y-1.5">
              <input
                type="text"
                maxLength={24}
                value={pronouns}
                onChange={(e) => setPronouns(e.target.value)}
                placeholder="she/her, he/him, they/them..."
                className="w-full rounded-xl border border-white/10 bg-surface-elevated px-3.5 py-2.5 text-sm text-slate-50 placeholder-zinc-500 outline-none focus:border-accent"
              />
              <div className="flex gap-1.5">
                {PRONOUN_PRESETS.map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setPronouns(p)}
                    className={cn(
                      "rounded-full border px-2.5 py-0.5 text-[10.5px] font-medium transition",
                      pronouns === p
                        ? "border-accent bg-accent-burgundy/80 text-slate-50"
                        : "border-white/10 text-zinc-400 hover:text-zinc-200"
                    )}
                  >
                    {p}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* Personality Chips + Custom */}
        <div className="space-y-2.5">
          <div className="flex items-center justify-between">
            <label className="text-xs font-semibold text-zinc-300">
              Personality (Kepribadian) *
            </label>
            <span className="text-[11px] text-zinc-500">
              {personalityTraits.length} selected
            </span>
          </div>
          <div className="flex flex-wrap gap-2">
            {PERSONALITY_TRAITS.map((trait) => {
              const selected = personalityTraits.includes(trait);
              return (
                <button
                  key={trait}
                  type="button"
                  onClick={() => toggleTrait(trait)}
                  className={cn(
                    "rounded-full border px-3.5 py-1.5 text-xs font-medium transition",
                    selected
                      ? "border-accent bg-accent-burgundy/85 text-slate-50 shadow-sm shadow-accent-burgundy"
                      : "border-white/10 bg-surface-elevated text-zinc-400 hover:border-accent-border/55 hover:text-zinc-200"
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
            value={personalityCustom}
            onChange={(e) => setPersonalityCustom(e.target.value)}
            placeholder="Custom personality quirk (e.g. observant night owl, hates small talk)..."
            className="w-full rounded-xl border border-white/10 bg-surface-elevated px-3.5 py-2.5 text-sm text-slate-50 placeholder-zinc-500 outline-none focus:border-accent"
          />
        </div>

        {/* Bio */}
        <div>
          <label className="mb-1.5 block text-xs font-semibold text-zinc-300">
            Short Bio
          </label>
          <textarea
            rows={3}
            maxLength={400}
            value={bio}
            onChange={(e) => setBio(e.target.value)}
            placeholder="Tell AI characters a bit about your vibe, background, or look..."
            className="w-full resize-none rounded-xl border border-white/10 bg-surface-elevated px-3.5 py-2.5 text-sm text-slate-50 placeholder-zinc-500 outline-none focus:border-accent"
          />
        </div>

        {/* Submit */}
        <button
          type="submit"
          disabled={isSaving}
          className="flex w-full items-center justify-center gap-2 rounded-2xl border border-accent/60 bg-linear-to-r from-accent-primary to-accent py-3.5 text-sm font-semibold text-slate-50 shadow-xl shadow-accent-burgundy/65 transition hover:from-accent hover:to-accent-hover active:scale-[0.99] disabled:opacity-60"
        >
          {isSaving && <Loader2 className="h-4 w-4 animate-spin" />}
          <span>Save Profile & Start Chatting</span>
        </button>
      </form>
    </div>
  );
}

export default function OnboardingPage() {
  return (
    <Suspense fallback={<AuthSplashScreen label="Checking your session..." />}>
      <OnboardingInner />
    </Suspense>
  );
}
