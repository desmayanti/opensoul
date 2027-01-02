"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Check,
  Globe,
  Image as ImageIcon,
  Link2,
  Loader2,
  Lock,
  Plus,
  Save,
  Send,
  Sparkles,
  Upload,
  Users,
  Wand2,
  X,
} from "lucide-react";
import type { CharacterVisibility } from "@/types";
import { RECOMMENDED_TAGS } from "@/data/seed";
import { useApp } from "@/context/AppContext";
import { useToast } from "@/context/ToastContext";
import { Avatar } from "@/components/Avatar";
import { buildAIHeaders } from "@/lib/aiHeaders";
import { buildPollinationsUrl, cn, compressImageFile } from "@/lib/utils";

interface CharacterStudioFormProps {
  editCharacterId?: string | null;
}

export function CharacterStudioForm({ editCharacterId }: CharacterStudioFormProps) {
  const router = useRouter();
  const { characters, settings, saveCharacter, getCharacterById } = useApp();
  const { showToast } = useToast();

  const existing = editCharacterId ? getCharacterById(editCharacterId) : undefined;

  const [avatarUrl, setAvatarUrl] = useState("");
  const [avatarTab, setAvatarTab] = useState<"upload" | "url" | "pollinations">("pollinations");
  const [pollinationsPrompt, setPollinationsPrompt] = useState("");
  const [name, setName] = useState("");
  const [title, setTitle] = useState("");
  const [tagline, setTagline] = useState("");
  const [storyBackground, setStoryBackground] = useState("");
  const [personality, setPersonality] = useState("");
  const [speakingStyle, setSpeakingStyle] = useState("");
  const [relationship, setRelationship] = useState("");
  const [scenario, setScenario] = useState("");
  const [exampleDialogues, setExampleDialogues] = useState("");
  const [firstMessage, setFirstMessage] = useState("");
  const [tags, setTags] = useState<string[]>(["slow-burn"]);
  const [customTag, setCustomTag] = useState("");
  const [joinedIds, setJoinedIds] = useState<string[]>([]);
  const [visibility, setVisibility] = useState<Exclude<CharacterVisibility, "draft">>("public");

  // AI auto-generate controls
  const [idea, setIdea] = useState("");
  const [isGenerating, setIsGenerating] = useState(false);
  const [showJoinPicker, setShowJoinPicker] = useState(false);

  useEffect(() => {
    if (!existing) return;
    setAvatarUrl(existing.avatarUrl);
    setName(existing.name);
    setTitle(existing.title);
    setTagline(existing.tagline);
    setStoryBackground(existing.storyBackground);
    setPersonality(existing.personality ?? "");
    setSpeakingStyle(existing.speakingStyle ?? "");
    setRelationship(existing.relationship ?? "");
    setScenario(existing.scenario ?? "");
    setExampleDialogues(existing.exampleDialogues ?? "");
    setFirstMessage(existing.firstMessage);
    setTags(existing.tags);
    setJoinedIds(existing.joinedCharacterIds);
    setVisibility(existing.visibility === "private" ? "private" : "public");
  }, [existing]);

  const toggleTag = (tag: string) => {
    const clean = tag.trim().toLowerCase();
    setTags((prev) =>
      prev.includes(clean)
        ? prev.filter((t) => t !== clean)
        : prev.length < 8
          ? [...prev, clean]
          : prev
    );
  };

  const handleAddCustomTag = () => {
    const clean = customTag.trim().toLowerCase();
    if (!clean) return;
    if (!tags.includes(clean) && tags.length < 8) {
      setTags((prev) => [...prev, clean]);
    }
    setCustomTag("");
  };

  const toggleJoined = (id: string) => {
    setJoinedIds((prev) => {
      if (prev.includes(id)) return prev.filter((item) => item !== id);
      if (prev.length >= 2) {
        showToast("You can join up to 2 additional characters", "info");
        return prev;
      }
      return [...prev, id];
    });
  };

  const handleUploadAvatar = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressImageFile(file, 320, 0.7);
      setAvatarUrl(compressed);
      showToast("Avatar uploaded and optimized", "success");
    } catch {
      showToast("Could not process that image file", "error");
    }
  };

  const handleGeneratePollinations = () => {
    const base =
      pollinationsPrompt.trim() ||
      `${name || "mysterious character"}, ${title || tags.join(" ")}`;
    const url = buildPollinationsUrl(base, Math.floor(Math.random() * 999999));
    setAvatarUrl(url);
    showToast("Generated free portrait via Pollinations!", "success");
  };

  const handleAutoGenerateCharacter = async () => {
    if (!idea.trim()) {
      showToast("Type a 1-sentence story idea first!", "error");
      return;
    }
    setIsGenerating(true);
    try {
      const res = await fetch("/api/generate-character", {
        method: "POST",
        headers: buildAIHeaders(settings),
        body: JSON.stringify({ idea: idea.trim(), tags }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data?.error || "Could not generate character", "error");
        return;
      }

      if (data.name) setName(String(data.name).slice(0, 60));
      if (data.title) setTitle(String(data.title).slice(0, 60));
      if (data.tagline) setTagline(String(data.tagline).slice(0, 100));
      if (data.storyBackground) setStoryBackground(String(data.storyBackground).slice(0, 5000));
      if (data.personality) setPersonality(String(data.personality).slice(0, 2000));
      if (data.speakingStyle) setSpeakingStyle(String(data.speakingStyle).slice(0, 1500));
      if (data.relationship) setRelationship(String(data.relationship).slice(0, 1000));
      if (data.scenario) setScenario(String(data.scenario).slice(0, 1500));
      if (data.exampleDialogues) setExampleDialogues(String(data.exampleDialogues).slice(0, 2500));
      if (data.firstMessage) setFirstMessage(String(data.firstMessage).slice(0, 5000));
      if (Array.isArray(data.suggestedTags) && data.suggestedTags.length > 0) {
        setTags(data.suggestedTags.slice(0, 8));
      }
      if (!avatarUrl) {
        const promptHint = `${data.name ?? idea}, ${tags.join(" ")}`;
        setPollinationsPrompt(promptHint);
        setAvatarUrl(buildPollinationsUrl(promptHint, Math.floor(Math.random() * 999999)));
      }

      if (data.mode === "demo") {
        showToast(
          data.warning || "Drafted locally! Add a free API key in Settings for live AI.",
          "info"
        );
      } else {
        showToast(`Drafted with ${data.provider === "groq" ? "Groq" : "OpenRouter"}!`, "success");
      }
    } catch {
      showToast("Network error while generating character", "error");
    } finally {
      setIsGenerating(false);
    }
  };

  const handleSave = (targetVisibility: CharacterVisibility) => {
    if (!name.trim()) {
      showToast("Story Name is required", "error");
      return;
    }
    if (!storyBackground.trim()) {
      showToast("Story Background is required", "error");
      return;
    }
    if (!firstMessage.trim()) {
      showToast("First Message is required", "error");
      return;
    }

    const saved = saveCharacter({
      id: existing?.id,
      name: name.trim().slice(0, 60),
      title: (title.trim() || `${name.trim()} Roleplay`).slice(0, 60),
      tagline:
        tagline.trim() ||
        `${tags.slice(0, 2).join(" • ") || "original"} • ${title.trim().slice(0, 48)}`,
      avatarUrl:
        avatarUrl.trim() ||
        buildPollinationsUrl(`${name.trim()} ${tags.join(" ")}`, 42),
      storyBackground: storyBackground.trim().slice(0, 5000),
      ...(personality.trim() ? { personality: personality.trim().slice(0, 2000) } : {}),
      ...(speakingStyle.trim() ? { speakingStyle: speakingStyle.trim().slice(0, 1500) } : {}),
      ...(relationship.trim() ? { relationship: relationship.trim().slice(0, 1000) } : {}),
      ...(scenario.trim() ? { scenario: scenario.trim().slice(0, 1500) } : {}),
      ...(exampleDialogues.trim()
        ? { exampleDialogues: exampleDialogues.trim().slice(0, 2500) }
        : {}),
      firstMessage: firstMessage.trim().slice(0, 5000),
      tags: tags.length > 0 ? tags : ["drama"],
      joinedCharacterIds: joinedIds,
      visibility: targetVisibility,
      isFeatured: existing?.isFeatured ?? false,
    });

    if (targetVisibility === "draft") {
      showToast(`Saved "${saved.name}" as draft`, "success");
      router.push("/profile");
    } else {
      showToast(
        existing
          ? `Updated "${saved.name}"!`
          : `Published "${saved.name}" (${targetVisibility})!`,
        "success"
      );
      router.push(targetVisibility === "public" ? "/" : "/profile");
    }
  };

  const joinableCatalog = characters.filter((c) => c.id !== existing?.id);

  return (
    <div className="space-y-6">
      {/* Magic AI Auto-Generate Card */}
      <section className="relative overflow-hidden rounded-3xl border border-accent/25 bg-surface p-4 sm:p-5">
        <div className="relative space-y-3">
          <div className="flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-accent/20 text-[#E2B8B8]">
              <Wand2 className="h-4 w-4" />
            </span>
            <div>
              <h2 className="font-display text-sm font-bold text-white sm:text-base">
                AI Auto-Generate Character
              </h2>
              <p className="text-xs text-zinc-400">
                Enter a 1-sentence premise, pick tags below, and draft everything in one click.
              </p>
            </div>
          </div>

          <div className="flex flex-col gap-2.5 sm:flex-row">
            <input
              type="text"
              value={idea}
              onChange={(e) => setIdea(e.target.value)}
              placeholder='e.g. "My cold billionaire ex-wife shows up soaking wet at my flower shop after 3 years"'
              className="flex-1 rounded-2xl border border-white/12 bg-black/40 px-4 py-3 text-sm text-white placeholder-zinc-500 outline-none focus:border-accent/60"
            />
            <button
              type="button"
              onClick={handleAutoGenerateCharacter}
              disabled={isGenerating}
              className="inline-flex shrink-0 items-center justify-center gap-2 rounded-2xl bg-linear-to-r from-accent-primary to-accent px-5 py-3 text-sm font-semibold text-white shadow-lg shadow-accent-primary/25 transition hover:brightness-110 disabled:opacity-60"
            >
              {isGenerating ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Drafting...</span>
                </>
              ) : (
                <>
                  <Sparkles className="h-4 w-4" />
                  <span>Magic Draft</span>
                </>
              )}
            </button>
          </div>
        </div>
      </section>

      {/* Main Studio Grid */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left Column: Avatar Preview & Controls */}
        <section className="space-y-4 lg:col-span-4">
          <div className="rounded-3xl border border-white/8 bg-surface p-4">
            <h3 className="mb-3 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-zinc-400">
              <ImageIcon className="h-3.5 w-3.5 text-accent-hover" />
              AI Avatar
            </h3>

            {/* Live Portrait Preview */}
            <div className="relative mx-auto mb-4 aspect-3/4 max-w-60 overflow-hidden rounded-2xl border border-white/10 bg-surface shadow-xl">
              <Avatar
                src={avatarUrl}
                alt={name || "New Character"}
                className="h-full w-full"
                fallbackClassName="text-4xl"
              />
              <div className="pointer-events-none absolute inset-x-0 bottom-0 h-24 bg-linear-to-t from-black/90 to-transparent" />
              <div className="pointer-events-none absolute inset-x-3 bottom-2.5">
                <p className="truncate font-display text-sm font-bold text-white">
                  {name || "Character Name"}
                </p>
                <p className="truncate text-[11px] text-zinc-300">
                  {tagline || title || "Your hook tagline"}
                </p>
              </div>
            </div>

            {/* Source Switcher */}
            <div className="mb-3 grid grid-cols-3 gap-1 rounded-xl bg-black/40 p-1">
              {[
                { id: "pollinations" as const, label: "Free AI" },
                { id: "upload" as const, label: "Upload" },
                { id: "url" as const, label: "URL" },
              ].map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setAvatarTab(tab.id)}
                  className={cn(
                    "rounded-lg py-1.5 text-xs font-semibold transition",
                    avatarTab === tab.id
                      ? "bg-accent/20 text-[#E2B8B8]"
                      : "text-zinc-400 hover:text-white"
                  )}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {avatarTab === "pollinations" && (
              <div className="space-y-2.5">
                <textarea
                  rows={2}
                  value={pollinationsPrompt}
                  onChange={(e) => setPollinationsPrompt(e.target.value)}
                  placeholder="Describe look: silver hair, leather coat, rainy neon alley..."
                  className="w-full resize-none rounded-xl border border-white/10 bg-surface px-3 py-2 text-xs text-white placeholder-zinc-500 outline-none focus:border-accent/60"
                />
                <button
                  type="button"
                  onClick={handleGeneratePollinations}
                  className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-accent/35 bg-accent/15 py-2 text-xs font-semibold text-[#EFE0E0] transition hover:bg-accent/25"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  <span>Generate via Pollinations ($0)</span>
                </button>
              </div>
            )}

            {avatarTab === "upload" && (
              <label className="flex cursor-pointer flex-col items-center justify-center gap-1.5 rounded-2xl border border-dashed border-white/15 bg-black/25 px-4 py-6 text-center transition hover:border-accent/50 hover:bg-accent/5">
                <Upload className="h-5 w-5 text-accent-hover" />
                <span className="text-xs font-medium text-zinc-200">
                  Tap to upload portrait
                </span>
                <span className="text-[10.5px] text-zinc-500">
                  Auto-compressed locally for IndexedDB
                </span>
                <input
                  type="file"
                  accept="image/*"
                  onChange={handleUploadAvatar}
                  className="hidden"
                />
              </label>
            )}

            {avatarTab === "url" && (
              <div className="relative">
                <Link2 className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-zinc-500" />
                <input
                  type="url"
                  value={avatarUrl.startsWith("data:") ? "" : avatarUrl}
                  onChange={(e) => setAvatarUrl(e.target.value)}
                  placeholder="https://example.com/portrait.jpg"
                  className="w-full rounded-xl border border-white/10 bg-surface py-2 pl-8 pr-3 text-xs text-white placeholder-zinc-500 outline-none focus:border-accent/60"
                />
              </div>
            )}
          </div>

          {/* Visibility Card */}
          <div className="rounded-3xl border border-white/8 bg-surface p-4">
            <h3 className="mb-3 text-xs font-semibold uppercase tracking-wider text-zinc-400">
              Visibility
            </h3>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setVisibility("public")}
                className={cn(
                  "flex items-center justify-center gap-2 rounded-2xl border py-2.5 text-xs font-semibold transition",
                  visibility === "public"
                    ? "border-accent/50 bg-accent/15 text-white"
                    : "border-white/8 bg-white/2 text-zinc-400 hover:text-zinc-200"
                )}
              >
                <Globe className="h-3.5 w-3.5 text-accent-hover" />
                Public
              </button>
              <button
                type="button"
                onClick={() => setVisibility("private")}
                className={cn(
                  "flex items-center justify-center gap-2 rounded-2xl border py-2.5 text-xs font-semibold transition",
                  visibility === "private"
                    ? "border-accent/50 bg-accent/15 text-white"
                    : "border-white/8 bg-white/2 text-zinc-400 hover:text-zinc-200"
                )}
              >
                <Lock className="h-3.5 w-3.5 text-accent-hover" />
                Private
              </button>
            </div>
            <p className="mt-2 text-[11px] text-zinc-500">
              {visibility === "public"
                ? "Visible on your Home Explore feed and Search."
                : "Hidden from Explore — accessible only inside your Profile."}
            </p>
          </div>
        </section>

        {/* Right Column: Story Details */}
        <section className="space-y-5 lg:col-span-8">
          <div className="space-y-4 rounded-3xl border border-white/8 bg-surface p-4 sm:p-6">
            {/* Story Name & Title */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <div className="mb-1.5 flex items-center justify-between text-xs">
                  <label className="font-semibold text-zinc-300">
                    Story / Character Name *
                  </label>
                  <span className="text-zinc-500">{name.length}/60</span>
                </div>
                <input
                  type="text"
                  maxLength={60}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Elena Moreau"
                  className="w-full rounded-2xl border border-white/10 bg-surface px-4 py-2.5 text-sm text-white placeholder-zinc-500 outline-none focus:border-accent/60"
                />
              </div>
              <div>
                <div className="mb-1.5 flex items-center justify-between text-xs">
                  <label className="font-semibold text-zinc-300">
                    Short Title *
                  </label>
                  <span className="text-zinc-500">{title.length}/60</span>
                </div>
                <input
                  type="text"
                  maxLength={60}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. The rival pianist who stole your finale"
                  className="w-full rounded-2xl border border-white/10 bg-surface px-4 py-2.5 text-sm text-white placeholder-zinc-500 outline-none focus:border-accent/60"
                />
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-zinc-300">
                Card Hook Tagline (optional)
              </label>
              <input
                type="text"
                maxLength={100}
                value={tagline}
                onChange={(e) => setTagline(e.target.value)}
                placeholder="e.g. Arranged marriage • Rainy penthouse • Slow-burn angst"
                className="w-full rounded-2xl border border-white/10 bg-surface px-4 py-2.5 text-sm text-white placeholder-zinc-500 outline-none focus:border-accent/60"
              />
            </div>

            {/* Join Characters (Multi-Character Support) */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="flex items-center gap-1.5 text-xs font-semibold text-zinc-300">
                  <Users className="h-3.5 w-3.5 text-accent-hover" />
                  <span>Join Characters (Multi-Character Cast · max 2)</span>
                </label>
                <button
                  type="button"
                  onClick={() => setShowJoinPicker((v) => !v)}
                  className="inline-flex items-center gap-1 rounded-full border border-white/12 bg-white/5 px-2.5 py-1 text-[11px] font-medium text-zinc-200 hover:bg-white/10"
                >
                  <Plus className="h-3 w-3" />
                  {showJoinPicker ? "Done" : "Link Cast"}
                </button>
              </div>

              {joinedIds.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {joinedIds.map((id) => {
                    const ch = getCharacterById(id);
                    if (!ch) return null;
                    return (
                      <span
                        key={id}
                        className="inline-flex items-center gap-2 rounded-full border border-accent/35 bg-accent/12 py-1 pl-1 pr-2.5 text-xs text-[#F1E5E5]"
                      >
                        <Avatar
                          src={ch.avatarUrl}
                          alt={ch.name}
                          className="h-5 w-5 rounded-full"
                          fallbackClassName="text-[9px]"
                        />
                        {ch.name}
                        <button
                          type="button"
                          onClick={() => toggleJoined(id)}
                          aria-label={`Remove ${ch.name}`}
                          className="text-[#E2B8B8] hover:text-white"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </span>
                    );
                  })}
                </div>
              )}

              {showJoinPicker && (
                <div className="grid max-h-48 grid-cols-1 gap-1.5 overflow-y-auto rounded-2xl border border-white/8 bg-surface p-2 sm:grid-cols-2">
                  {joinableCatalog.map((ch) => {
                    const picked = joinedIds.includes(ch.id);
                    return (
                      <button
                        key={ch.id}
                        type="button"
                        onClick={() => toggleJoined(ch.id)}
                        className={cn(
                          "flex items-center gap-2.5 rounded-xl border p-2 text-left transition",
                          picked
                            ? "border-accent/50 bg-accent/15"
                            : "border-white/6 bg-white/2 hover:bg-white/5"
                        )}
                      >
                        <Avatar
                          src={ch.avatarUrl}
                          alt={ch.name}
                          className="h-8 w-8 shrink-0 rounded-lg"
                          fallbackClassName="text-[10px]"
                        />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-xs font-semibold text-white">
                            {ch.name}
                          </p>
                          <p className="truncate text-[10px] text-zinc-400">
                            {ch.tags.slice(0, 2).join(", ")}
                          </p>
                        </div>
                        {picked && <Check className="h-4 w-4 shrink-0 text-accent-hover" />}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Personality */}
            <div>
              <div className="mb-1.5 flex items-center justify-between text-xs">
                <label className="font-semibold text-zinc-300">
                  Personality
                </label>
                <span className="text-zinc-500">{personality.length}/2000</span>
              </div>
              <textarea
                rows={3}
                maxLength={2000}
                value={personality}
                onChange={(e) => setPersonality(e.target.value)}
                placeholder="Core traits, flaws, emotional triggers, contradictions..."
                className="w-full resize-y rounded-2xl border border-white/10 bg-surface px-4 py-2.5 text-sm leading-relaxed text-white placeholder-zinc-500 outline-none focus:border-accent/60"
              />
            </div>

            {/* Story Background */}
            <div>
              <div className="mb-1.5 flex items-center justify-between text-xs">
                <label className="font-semibold text-zinc-300">
                  Background & Lore *
                </label>
                <span className="text-zinc-500">{storyBackground.length}/5000</span>
              </div>
              <textarea
                rows={5}
                maxLength={5000}
                value={storyBackground}
                onChange={(e) => setStoryBackground(e.target.value)}
                placeholder="Backstory, history, and world details. Tip: use {{user}} to refer to the player persona."
                className="w-full resize-y rounded-2xl border border-white/10 bg-surface px-4 py-3 text-sm leading-relaxed text-white placeholder-zinc-500 outline-none focus:border-accent/60"
              />
            </div>

            {/* Speaking Style (Cara Bicara) & Relationship */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <div className="mb-1.5 flex items-center justify-between text-xs">
                  <label className="font-semibold text-zinc-300">
                    Speaking Style (Cara Bicara)
                  </label>
                  <span className="text-zinc-500">{speakingStyle.length}/1500</span>
                </div>
                <textarea
                  rows={3}
                  maxLength={1500}
                  value={speakingStyle}
                  onChange={(e) => setSpeakingStyle(e.target.value)}
                  placeholder="Tone, slang, sentence length, quirks, ALL CAPS bursts, POV..."
                  className="w-full resize-y rounded-2xl border border-white/10 bg-surface px-4 py-2.5 text-sm leading-relaxed text-white placeholder-zinc-500 outline-none focus:border-accent/60"
                />
              </div>
              <div>
                <div className="mb-1.5 flex items-center justify-between text-xs">
                  <label className="font-semibold text-zinc-300">
                    Relationship (Relasi dgn User)
                  </label>
                  <span className="text-zinc-500">{relationship.length}/1000</span>
                </div>
                <textarea
                  rows={3}
                  maxLength={1000}
                  value={relationship}
                  onChange={(e) => setRelationship(e.target.value)}
                  placeholder="e.g. Married 8 years, estranged rivals, childhood best friends..."
                  className="w-full resize-y rounded-2xl border border-white/10 bg-surface px-4 py-2.5 text-sm leading-relaxed text-white placeholder-zinc-500 outline-none focus:border-accent/60"
                />
              </div>
            </div>

            {/* Starting Scenario */}
            <div>
              <div className="mb-1.5 flex items-center justify-between text-xs">
                <label className="font-semibold text-zinc-300">
                  Starting Scenario (Skenario Awal)
                </label>
                <span className="text-zinc-500">{scenario.length}/1500</span>
              </div>
              <textarea
                rows={3}
                maxLength={1500}
                value={scenario}
                onChange={(e) => setScenario(e.target.value)}
                placeholder="Where both characters start right now, what just happened, and the immediate tension..."
                className="w-full resize-y rounded-2xl border border-white/10 bg-surface px-4 py-2.5 text-sm leading-relaxed text-white placeholder-zinc-500 outline-none focus:border-accent/60"
              />
            </div>

            {/* Example Dialogues */}
            <div>
              <div className="mb-1.5 flex items-center justify-between text-xs">
                <label className="font-semibold text-zinc-300">
                  Example Dialogues (Contoh Dialog)
                </label>
                <span className="text-zinc-500">{exampleDialogues.length}/2500</span>
              </div>
              <textarea
                rows={4}
                maxLength={2500}
                value={exampleDialogues}
                onChange={(e) => setExampleDialogues(e.target.value)}
                placeholder='*Action.* "Authentic sample line showing exact voice, slang, and punctuation!"'
                className="w-full resize-y rounded-2xl border border-white/10 bg-surface px-4 py-2.5 text-sm leading-relaxed text-white placeholder-zinc-500 outline-none focus:border-accent/60"
              />
              <p className="mt-1 text-[11px] text-zinc-500">
                Preserves this character&apos;s unique voice even as OpenSoul adapts to your rhythm.
              </p>
            </div>

            {/* First Message */}
            <div>
              <div className="mb-1.5 flex items-center justify-between text-xs">
                <label className="font-semibold text-zinc-300">
                  First Message (Opening Scene) *
                </label>
                <span className="text-zinc-500">{firstMessage.length}/5000</span>
              </div>
              <textarea
                rows={5}
                maxLength={5000}
                value={firstMessage}
                onChange={(e) => setFirstMessage(e.target.value)}
                placeholder='*Action or atmosphere in italics.* "Spoken opening line in quotes..."'
                className="w-full resize-y rounded-2xl border border-white/10 bg-surface px-4 py-3 text-sm leading-relaxed text-white placeholder-zinc-500 outline-none focus:border-accent/60"
              />
              <p className="mt-1 text-[11px] text-zinc-500">
                Tip: Wrap actions in <code className="text-zinc-300">*asterisks*</code> and dialogue in{" "}
                <code className="text-zinc-300">&quot;quotes&quot;</code> for automatic SeaSoul text styling.
              </p>
            </div>

            {/* Tags Selector */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between text-xs">
                <label className="font-semibold text-zinc-300">Tags (up to 8)</label>
                <span className="text-zinc-500">{tags.length}/8</span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {RECOMMENDED_TAGS.map((tag) => {
                  const selected = tags.includes(tag);
                  return (
                    <button
                      key={tag}
                      type="button"
                      onClick={() => toggleTag(tag)}
                      className={cn(
                        "rounded-full border px-3 py-1 text-xs font-medium lowercase transition",
                        selected
                          ? "border-accent/60 bg-accent/20 text-[#EFE0E0]"
                          : "border-white/10 bg-white/3 text-zinc-400 hover:border-white/20 hover:text-zinc-200"
                      )}
                    >
                      {tag}
                    </button>
                  );
                })}
              </div>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={customTag}
                  onChange={(e) => setCustomTag(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      handleAddCustomTag();
                    }
                  }}
                  placeholder="Add custom tag..."
                  className="flex-1 rounded-xl border border-white/10 bg-surface px-3 py-2 text-xs text-white placeholder-zinc-500 outline-none focus:border-accent/60"
                />
                <button
                  type="button"
                  onClick={handleAddCustomTag}
                  className="rounded-xl border border-white/12 bg-white/6 px-3.5 py-2 text-xs font-medium text-white hover:bg-white/12"
                >
                  Add
                </button>
              </div>
            </div>
          </div>

          {/* Action Buttons */}
          <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
            <button
              type="button"
              onClick={() => handleSave("draft")}
              className="inline-flex items-center justify-center gap-2 rounded-2xl border border-white/12 bg-white/5 px-6 py-3 text-sm font-semibold text-zinc-100 transition hover:bg-white/10"
            >
              <Save className="h-4 w-4" />
              Save Draft
            </button>
            <button
              type="button"
              onClick={() => handleSave(visibility)}
              className="inline-flex items-center justify-center gap-2 rounded-2xl bg-linear-to-r from-accent-primary to-accent px-8 py-3 text-sm font-semibold text-white shadow-lg shadow-accent-primary/25 transition hover:brightness-110 active:scale-[0.98]"
            >
              <Send className="h-4 w-4" />
              {existing ? "Save Changes" : visibility === "public" ? "Publish Character" : "Save Private Bot"}
            </button>
          </div>
        </section>
      </div>
    </div>
  );
}
