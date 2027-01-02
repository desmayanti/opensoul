"use client";

import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  CheckCircle2,
  CloudOff,
  Cloud,
  Cpu,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  HardDrive,
  KeyRound,
  Loader2,
  Lock,
  LogOut,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
} from "lucide-react";
import type {
  AIProvider,
  BackupPayload,
  ResponseLength,
  StyleLanguage,
  StylePronouns,
  UserStyleProfile,
  VibeMode,
} from "@/types";
import { MODEL_OPTIONS } from "@/data/seed";
import { VIBE_CONFIGS } from "@/lib/promptBuilder";
import {
  createDefaultUserStyleProfile,
  loadUserStyleProfile,
  resetUserStyleProfile,
} from "@/lib/styleStorage";
import { applyUserStyleOverrides } from "@/lib/styleAnalyzer";
import { isSupabaseConfigured } from "@/lib/supabase";
import { hasLocalApiKey } from "@/lib/aiHeaders";
import { useApp } from "@/context/AppContext";
import { useToast } from "@/context/ToastContext";
import { ResponseLengthToggle } from "@/components/ResponseLengthToggle";
import { cn } from "@/lib/utils";

const StyleProfileCard = dynamic(
  () => import("@/components/StyleProfileCard").then((m) => m.StyleProfileCard),
  { ssr: false }
);
const NotificationsCard = dynamic(
  () => import("@/components/NotificationsCard").then((m) => m.NotificationsCard),
  { ssr: false }
);

export default function SettingsPage() {
  const router = useRouter();
  const {
    settings,
    chats,
    authMode,
    authUser,
    profile,
    serverStatus,
    changePassword,
    signOut,
    updateSettings,
    exportBackup,
    importBackup,
    clearAllChats,
  } = useApp();
  const { showToast } = useToast();

  const [showOpenRouterKey, setShowOpenRouterKey] = useState(false);
  const [showGroqKey, setShowGroqKey] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const styleAccountKey = authUser?.id || authUser?.email || "guest";
  const [styleProfile, setStyleProfile] = useState<UserStyleProfile>(() =>
    createDefaultUserStyleProfile()
  );

  useEffect(() => {
    setStyleProfile(loadUserStyleProfile(styleAccountKey));
  }, [styleAccountKey]);

  const handleStyleLengthChange = (nextLength: ResponseLength) => {
    const updated = applyUserStyleOverrides(
      { preferredResponseLength: nextLength },
      styleAccountKey
    );
    setStyleProfile(updated);
    showToast(`Default response length set to ${nextLength}`, "success");
  };

  const handleToggleStyleEnabled = (enabled: boolean) => {
    const updated = applyUserStyleOverrides({ userEnabled: enabled }, styleAccountKey);
    setStyleProfile(updated);
    showToast(enabled ? "Adaptive style memory enabled" : "Adaptive style memory paused", "info");
  };

  const handleOverrideLanguage = (language: StyleLanguage) => {
    const updated = applyUserStyleOverrides({ language }, styleAccountKey);
    setStyleProfile(updated);
  };

  const handleOverridePronouns = (pronouns: StylePronouns | "auto") => {
    const updated = applyUserStyleOverrides({ pronouns }, styleAccountKey);
    setStyleProfile(updated);
  };

  const handleResetStyleProfile = () => {
    const fresh = resetUserStyleProfile(styleAccountKey, { preserveResponseLength: true });
    setStyleProfile(fresh);
    showToast("Style profile reset", "info");
  };

  // Change Password form state
  const [showPasswordForm, setShowPasswordForm] = useState(false);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmNewPassword, setConfirmNewPassword] = useState("");
  const [showCurrentPw, setShowCurrentPw] = useState(false);
  const [showNewPw, setShowNewPw] = useState(false);
  const [showConfirmNewPw, setShowConfirmNewPw] = useState(false);
  const [pwError, setPwError] = useState("");
  const [pwSuccess, setPwSuccess] = useState("");
  const [isUpdatingPw, setIsUpdatingPw] = useState(false);

  const handlePasswordChangeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwError("");
    setPwSuccess("");

    if (!currentPassword) {
      setPwError("Enter your current password.");
      return;
    }
    if (newPassword.length < 6) {
      setPwError("New password must be at least 6 characters.");
      return;
    }
    if (newPassword !== confirmNewPassword) {
      setPwError("New passwords do not match.");
      return;
    }
    if (currentPassword === newPassword) {
      setPwError("New password must be different from your current password.");
      return;
    }

    setIsUpdatingPw(true);
    try {
      const res = await changePassword({ currentPassword, newPassword });
      if (!res.ok) {
        setPwError(res.error || "Could not update password.");
        return;
      }
      setCurrentPassword("");
      setNewPassword("");
      setConfirmNewPassword("");
      setShowCurrentPw(false);
      setShowNewPw(false);
      setShowConfirmNewPw(false);
      setPwSuccess("Password updated successfully.");
      showToast("Password updated successfully", "success");
    } finally {
      setIsUpdatingPw(false);
    }
  };

  const hasKey = hasLocalApiKey(settings);
  const hasServerKey =
    serverStatus.hasServerGroqKey || serverStatus.hasServerOpenRouterKey;

  const handleProviderChange = (provider: AIProvider) => {
    const firstModel = MODEL_OPTIONS.find((m) => m.provider === provider);
    updateSettings({
      provider,
      model: firstModel?.id ?? settings.model,
    });
    showToast(
      `Switched engine to ${provider === "groq" ? "Groq" : "OpenRouter"}`,
      "success"
    );
  };

  const handleExport = () => {
    const payload = exportBackup();
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `opensoul-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast("Backup exported (API keys excluded for safety)", "success");
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as BackupPayload;
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        throw new Error("Invalid backup file");
      }
      importBackup(parsed);
      showToast("Backup restored successfully!", "success");
    } catch {
      showToast("Invalid OpenSoul JSON backup file", "error");
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const handleClearHistory = () => {
    if (chats.length === 0) {
      showToast("No chat history to clear", "info");
      return;
    }
    if (window.confirm(`Clear all ${chats.length} chat conversations? This cannot be undone.`)) {
      clearAllChats();
      showToast("All chat history cleared", "info");
    }
  };

  return (
    <div className="mx-auto w-full max-w-3xl space-y-6 px-4 pb-12 pt-4 sm:px-6 sm:pt-6">
      <header className="space-y-1">
        <h1 className="font-display text-2xl font-bold tracking-tight text-white">
          Settings & AI Engine
        </h1>
        <p className="text-sm text-zinc-400">
          Bring Your Own Free Key (stored strictly in your browser) — $0 cost, zero paywalls.
        </p>
      </header>

      {/* Server Key Active / Missing Key Notice */}
      {!hasKey && hasServerKey && (
        <div className="rounded-3xl border border-emerald-500/30 bg-surface p-4 sm:p-5">
          <div className="flex items-start gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl bg-emerald-500/15 text-emerald-400">
              <CheckCircle2 className="h-4.5 w-4.5" />
            </span>
            <div className="space-y-1 text-sm">
              <h2 className="font-display font-bold text-white">
                Server Key Active · Live AI Ready
              </h2>
              <p className="text-xs leading-relaxed text-zinc-300">
                A server-side{" "}
                <strong className="text-emerald-300">
                  {serverStatus.hasServerGroqKey && serverStatus.hasServerOpenRouterKey
                    ? "Groq & OpenRouter"
                    : serverStatus.hasServerGroqKey
                      ? "Groq"
                      : "OpenRouter"}
                </strong>{" "}
                key is active on this deployment — you can chat live without pasting a key on every device. Optional BYOK keys entered below override the server key.
              </p>
            </div>
          </div>
        </div>
      )}

      {!hasKey && !hasServerKey && serverStatus.loaded && (
        <div className="rounded-3xl border border-accent/35 bg-surface p-4 sm:p-5">
          <div className="flex items-start gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl bg-accent/20 text-[#E2B8B8]">
              <Sparkles className="h-4.5 w-4.5" />
            </span>
            <div className="space-y-1 text-sm">
              <h2 className="font-display font-bold text-white">
                Add a Free API Key to Chat Live
              </h2>
              <p className="text-xs leading-relaxed text-zinc-300">
                No browser or server API key is configured yet. Paste a 100% free Groq or OpenRouter key below to unlock live expressive roleplay.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* AI Engine Card */}
      <section className="space-y-5 rounded-3xl border border-white/8 bg-surface p-5 sm:p-6">
        <div className="flex items-center gap-2">
          <Cpu className="h-4.5 w-4.5 text-accent-hover" />
          <h2 className="font-display text-base font-bold text-white">
            Provider & Model Selection
          </h2>
        </div>

        {/* Provider Toggle */}
        <div className="grid grid-cols-2 gap-2.5">
          {(["openrouter", "groq"] as AIProvider[]).map((prov) => {
            const active = settings.provider === prov;
            const provHasServerKey =
              prov === "openrouter"
                ? serverStatus.hasServerOpenRouterKey
                : serverStatus.hasServerGroqKey;
            return (
              <button
                key={prov}
                type="button"
                onClick={() => handleProviderChange(prov)}
                className={cn(
                  "rounded-2xl border p-3.5 text-left transition",
                  active
                    ? "border-accent/55 bg-accent/12"
                    : "border-white/8 bg-white/2 hover:bg-white/5"
                )}
              >
                <div className="flex flex-wrap items-center justify-between gap-1.5">
                  <span className="font-display text-sm font-bold text-white">
                    {prov === "openrouter" ? "OpenRouter" : "Groq"}
                  </span>
                  <div className="flex items-center gap-1">
                    {provHasServerKey && (
                      <span className="rounded-full bg-emerald-500/20 px-1.5 py-0.5 text-[9px] font-bold text-emerald-300">
                        SERVER KEY
                      </span>
                    )}
                    <span className="rounded-full bg-white/8 px-2 py-0.5 text-[10px] font-semibold text-[#E2B8B8]">
                      {prov === "openrouter" ? "FREE + RP" : "$0 FREE"}
                    </span>
                  </div>
                </div>
                <p className="mt-1 text-[11px] text-zinc-400">
                  {prov === "openrouter"
                    ? "Best for freer RP — paste any live free or paid model ID"
                    : "Fast default fallback — GPT-OSS 120B, Qwen 3.8 27B, GPT-OSS 20B"}
                </p>
              </button>
            );
          })}
        </div>

        {/* Provider Tone Tip */}
        <div className="rounded-2xl border border-accent-border/45 bg-accent-burgundy/20 px-3.5 py-2.5 text-[11.5px] leading-relaxed text-zinc-300">
          <span className="font-semibold text-[#EFE0E0]">RP Tip:</span> Groq models are super fast and great as a default fallback, but tend to sound more formal or polite. For raw slang, rough dialogue, and chaotic tone matching, switch to{" "}
          <strong className="text-slate-50">OpenRouter</strong> and paste a dedicated roleplay or creative-writing model ID below.
        </div>

        {/* Preset Models */}
        <div className="space-y-2">
          <label className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
            Quick Model Presets
          </label>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {MODEL_OPTIONS.map((opt) => {
              const active = settings.model === opt.id && settings.provider === opt.provider;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() =>
                    updateSettings({ provider: opt.provider, model: opt.id })
                  }
                  className={cn(
                    "rounded-2xl border px-3.5 py-2.5 text-left transition",
                    active
                      ? "border-accent/55 bg-accent/12"
                      : "border-white/7 bg-black/25 hover:bg-white/5"
                  )}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-xs font-semibold text-white">
                      {opt.label}
                    </span>
                    <span className="shrink-0 rounded-full bg-white/8 px-1.5 py-0.5 text-[9.5px] font-bold text-[#E2B8B8]">
                      {opt.badge}
                    </span>
                  </div>
                  <p className="mt-0.5 line-clamp-1 text-[11px] text-zinc-400">
                    {opt.description}
                  </p>
                </button>
              );
            })}
          </div>
        </div>

        {/* Custom Model ID (Prominent for OpenRouter RP models) */}
        <div className="space-y-2 rounded-2xl border border-accent/40 bg-surface-elevated p-4">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <label className="font-semibold text-slate-50">
              Custom Model ID — Paste Any OpenRouter or Groq Model
            </label>
            <div className="flex items-center gap-3">
              <a
                href="https://openrouter.ai/models"
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-[11px] font-medium text-[#E2B8B8] hover:text-slate-50"
              >
                Browse OpenRouter catalog
                <ExternalLink className="h-3 w-3" />
              </a>
              <button
                type="button"
                onClick={() => {
                  const defaultId =
                    settings.provider === "groq"
                      ? "openai/gpt-oss-120b"
                      : "meta-llama/llama-3.3-70b-instruct:free";
                  updateSettings({ model: defaultId });
                }}
                className="text-[11px] font-medium text-accent-hover hover:text-[#E2B8B8]"
              >
                Reset default
              </button>
            </div>
          </div>
          <input
            type="text"
            value={settings.model}
            onChange={(e) => updateSettings({ model: e.target.value })}
            placeholder={
              settings.provider === "groq"
                ? "openai/gpt-oss-120b or qwen/qwen3.8-27b"
                : "Paste any free or paid OpenRouter RP model ID"
            }
            className="w-full rounded-xl border border-white/15 bg-surface px-3.5 py-2.5 font-mono text-xs text-slate-50 placeholder-zinc-500 outline-none focus:border-accent"
          />
          <p className="text-[11px] leading-relaxed text-zinc-400">
            Paste any free or paid creative-writing / roleplay model slug from OpenRouter&apos;s live catalog (or any Groq ID) — switches immediately with zero code changes.
          </p>
        </div>

        {/* Default Vibe & Temp */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-zinc-300">
              Default Response Vibe
            </label>
            <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
              {(Object.keys(VIBE_CONFIGS) as VibeMode[]).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() =>
                    updateSettings({
                      defaultVibeMode: mode,
                      defaultTemperature: VIBE_CONFIGS[mode].defaultTemperature,
                    })
                  }
                  className={cn(
                    "rounded-xl border py-2 text-xs font-semibold transition",
                    settings.defaultVibeMode === mode
                      ? "border-accent/50 bg-accent/15 text-[#EFE0E0]"
                      : "border-white/10 bg-surface text-zinc-400 hover:text-white"
                  )}
                >
                  {VIBE_CONFIGS[mode].shortLabel}
                </button>
              ))}
            </div>
          </div>

          <div>
            <div className="mb-1.5 flex items-center justify-between text-xs">
              <label className="font-semibold text-zinc-300">Default Temperature</label>
              <span className="font-mono text-[#E2B8B8]">
                {settings.defaultTemperature.toFixed(2)}
              </span>
            </div>
            <input
              type="range"
              min={0.2}
              max={1.4}
              step={0.05}
              value={settings.defaultTemperature}
              onChange={(e) =>
                updateSettings({ defaultTemperature: parseFloat(e.target.value) })
              }
              className="mt-2 w-full accent-accent"
            />
          </div>
        </div>
        {/* 3-Tier Response Length Preference */}
        <div className="space-y-2 border-t border-white/8 pt-4">
          <div className="flex items-center justify-between gap-2 text-xs">
            <label className="font-semibold text-zinc-200">
              Response Length (Global Default)
            </label>
            <span className="text-[11px] text-zinc-500">Applies across all chats</span>
          </div>
          <ResponseLengthToggle
            value={styleProfile.preferredResponseLength}
            onChange={handleStyleLengthChange}
          />
        </div>
      </section>

      {/* Adaptive Style Memory Control Panel (Lazy-loaded, zero-blur) */}
      <StyleProfileCard
        profile={styleProfile}
        onToggleEnabled={handleToggleStyleEnabled}
        onOverrideLanguage={handleOverrideLanguage}
        onOverridePronouns={handleOverridePronouns}
        onChangeLength={handleStyleLengthChange}
        onReset={handleResetStyleProfile}
      />

      {/* Character Proactive Notifications (Lazy-loaded, zero-blur) */}
      <NotificationsCard />

      {/* BYOK Keys Card */}
      <section className="space-y-4 rounded-3xl border border-white/8 bg-surface p-5 sm:p-6">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h2 className="flex items-center gap-2 font-display text-base font-bold text-white">
              <KeyRound className="h-4.5 w-4.5 text-accent-hover" />
              Bring Your Own Free Key (BYOK)
            </h2>
            <p className="mt-0.5 text-xs text-zinc-400">
              Saved strictly in your browser storage. Never sent to any database or exported in JSON backups.
            </p>
          </div>
          <ShieldCheck className="h-5 w-5 shrink-0 text-emerald-400" />
        </div>

        {/* OpenRouter Key */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs">
            <label className="font-semibold text-zinc-200">OpenRouter API Key</label>
            <a
              href="https://openrouter.ai/keys"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 font-medium text-accent-hover hover:text-[#E2B8B8]"
            >
              Get free key (no card · 1 min)
              <ExternalLink className="h-3 w-3" />
            </a>
          </div>
          <div className="relative">
            <input
              type={showOpenRouterKey ? "text" : "password"}
              value={settings.openrouterApiKey}
              onChange={(e) => updateSettings({ openrouterApiKey: e.target.value })}
              placeholder="sk-or-v1-..."
              autoComplete="off"
              className="w-full rounded-xl border border-white/10 bg-surface py-2.5 pl-3.5 pr-11 font-mono text-xs text-white placeholder-zinc-600 outline-none focus:border-accent/60"
            />
            <button
              type="button"
              onClick={() => setShowOpenRouterKey((v) => !v)}
              aria-label="Toggle OpenRouter key visibility"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-lg p-1 text-zinc-400 hover:text-white"
            >
              {showOpenRouterKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
        </div>

        {/* Groq Key */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs">
            <label className="font-semibold text-zinc-200">Groq API Key</label>
            <a
              href="https://console.groq.com/keys"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 font-medium text-accent-hover hover:text-[#E2B8B8]"
            >
              Get free key (no card · 1 min)
              <ExternalLink className="h-3 w-3" />
            </a>
          </div>
          <div className="relative">
            <input
              type={showGroqKey ? "text" : "password"}
              value={settings.groqApiKey}
              onChange={(e) => updateSettings({ groqApiKey: e.target.value })}
              placeholder="gsk_..."
              autoComplete="off"
              className="w-full rounded-xl border border-white/10 bg-surface py-2.5 pl-3.5 pr-11 font-mono text-xs text-white placeholder-zinc-600 outline-none focus:border-accent/60"
            />
            <button
              type="button"
              onClick={() => setShowGroqKey((v) => !v)}
              aria-label="Toggle Groq key visibility"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-lg p-1 text-zinc-400 hover:text-white"
            >
              {showGroqKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
        </div>
      </section>

      {/* Storage & Data Management */}
      <section className="space-y-4 rounded-3xl border border-white/8 bg-surface p-5 sm:p-6">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-display text-base font-bold text-white">
            Data & Backup
          </h2>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/4 px-2.5 py-1 text-[11px] font-medium text-zinc-300">
            {isSupabaseConfigured ? (
              <>
                <Cloud className="h-3.5 w-3.5 text-emerald-400" />
                Supabase Connected
              </>
            ) : (
              <>
                <CloudOff className="h-3.5 w-3.5 text-accent-hover" />
                Local IndexedDB Mode
              </>
            )}
          </span>
        </div>

        <p className="text-xs leading-relaxed text-zinc-400">
          All characters, personas, chats, and search history live privately inside your browser. Export a JSON snapshot anytime to move devices or keep a backup.
        </p>

        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
          <button
            type="button"
            onClick={handleExport}
            className="inline-flex items-center justify-center gap-2 rounded-2xl border border-white/12 bg-white/5 px-4 py-3 text-xs font-semibold text-white transition hover:bg-white/10"
          >
            <Download className="h-4 w-4 text-accent-hover" />
            Export JSON
          </button>

          <label className="inline-flex cursor-pointer items-center justify-center gap-2 rounded-2xl border border-white/12 bg-white/5 px-4 py-3 text-xs font-semibold text-white transition hover:bg-white/10">
            <Upload className="h-4 w-4 text-accent-hover" />
            Import JSON
            <input
              ref={fileInputRef}
              type="file"
              accept="application/json"
              onChange={handleImportFile}
              className="hidden"
            />
          </label>

          <button
            type="button"
            onClick={handleClearHistory}
            className="inline-flex items-center justify-center gap-2 rounded-2xl border border-accent/30 bg-accent/10 px-4 py-3 text-xs font-semibold text-[#E2B8B8] transition hover:bg-accent/20"
          >
            <Trash2 className="h-4 w-4" />
            Clear Chats
          </button>
        </div>
      </section>

      {/* Account & Session Card */}
      <section className="space-y-4 rounded-3xl border border-accent-border/45 bg-surface p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display text-base font-bold text-slate-50">
            Account & Session
          </h2>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-accent-border/55 bg-accent-burgundy/45 px-2.5 py-1 text-[11px] font-medium text-[#E2B8B8]">
            {authMode === "supabase" ? (
              <>
                <Cloud className="h-3 w-3 text-accent-hover" />
                Cloud Auth · Supabase
              </>
            ) : (
              <>
                <HardDrive className="h-3 w-3 text-accent-hover" />
                Local Account Mode
              </>
            )}
          </span>
        </div>

        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-0.5">
            <p className="text-sm font-semibold text-slate-50">
              {profile.displayName || authUser?.displayName}
            </p>
            <p className="text-xs text-zinc-400">
              {authUser?.email || profile.email || profile.handle} · signed in via{" "}
              {authUser?.method === "google" ? "Google" : "Email & Password"}
            </p>
          </div>
          <button
            type="button"
            onClick={async () => {
              await signOut();
              showToast("Signed out — your account & chats are safely saved", "info");
              router.replace("/auth");
            }}
            className="inline-flex items-center justify-center gap-2 rounded-2xl border border-accent-border/70 bg-accent-burgundy/55 px-5 py-2.5 text-xs font-semibold text-slate-50 transition hover:bg-accent-primary"
          >
            <LogOut className="h-4 w-4" />
            Log Out
          </button>
        </div>

        {/* Change Password */}
        <div className="border-t border-white/7 pt-4">
          {authUser?.method === "email" ? (
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-semibold text-zinc-200">
                  <Lock className="h-3.5 w-3.5 text-accent-hover" />
                  <span>Password & Security</span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setShowPasswordForm((v) => !v);
                    setPwError("");
                    setPwSuccess("");
                  }}
                  className="rounded-full border border-white/12 bg-white/5 px-3 py-1 text-[11px] font-semibold text-zinc-200 transition hover:border-accent/60 hover:text-slate-50"
                >
                  {showPasswordForm ? "Cancel" : "Change Password"}
                </button>
              </div>

              {showPasswordForm && (
                <form
                  onSubmit={handlePasswordChangeSubmit}
                  noValidate
                  className="space-y-3 rounded-2xl border border-white/8 bg-surface-elevated/70 p-4"
                >
                  <div className="relative">
                    <input
                      type={showCurrentPw ? "text" : "password"}
                      value={currentPassword}
                      onChange={(e) => {
                        setCurrentPassword(e.target.value);
                        if (pwError) setPwError("");
                        if (pwSuccess) setPwSuccess("");
                      }}
                      placeholder="Current password"
                      autoComplete="current-password"
                      className="w-full rounded-xl border border-white/10 bg-surface py-2.5 pl-3.5 pr-11 text-xs text-slate-50 placeholder-zinc-500 outline-none focus:border-accent"
                    />
                    <button
                      type="button"
                      onClick={() => setShowCurrentPw((v) => !v)}
                      aria-label={showCurrentPw ? "Hide current password" : "Show current password"}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-lg p-1 text-zinc-400 hover:text-slate-50"
                    >
                      {showCurrentPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div className="relative">
                      <input
                        type={showNewPw ? "text" : "password"}
                        value={newPassword}
                        onChange={(e) => {
                          setNewPassword(e.target.value);
                          if (pwError) setPwError("");
                          if (pwSuccess) setPwSuccess("");
                        }}
                        placeholder="New password (min 6 chars)"
                        autoComplete="new-password"
                        className="w-full rounded-xl border border-white/10 bg-surface py-2.5 pl-3.5 pr-11 text-xs text-slate-50 placeholder-zinc-500 outline-none focus:border-accent"
                      />
                      <button
                        type="button"
                        onClick={() => setShowNewPw((v) => !v)}
                        aria-label={showNewPw ? "Hide new password" : "Show new password"}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-lg p-1 text-zinc-400 hover:text-slate-50"
                      >
                        {showNewPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </button>
                    </div>

                    <div className="relative">
                      <input
                        type={showConfirmNewPw ? "text" : "password"}
                        value={confirmNewPassword}
                        onChange={(e) => {
                          setConfirmNewPassword(e.target.value);
                          if (pwError) setPwError("");
                          if (pwSuccess) setPwSuccess("");
                        }}
                        placeholder="Confirm new password"
                        autoComplete="new-password"
                        className="w-full rounded-xl border border-white/10 bg-surface py-2.5 pl-3.5 pr-11 text-xs text-slate-50 placeholder-zinc-500 outline-none focus:border-accent"
                      />
                      <button
                        type="button"
                        onClick={() => setShowConfirmNewPw((v) => !v)}
                        aria-label={
                          showConfirmNewPw
                            ? "Hide confirm new password"
                            : "Show confirm new password"
                        }
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-lg p-1 text-zinc-400 hover:text-slate-50"
                      >
                        {showConfirmNewPw ? (
                          <EyeOff className="h-4 w-4" />
                        ) : (
                          <Eye className="h-4 w-4" />
                        )}
                      </button>
                    </div>
                  </div>

                  {pwError && (
                    <p className="flex items-center gap-1.5 text-xs font-medium text-[#E2B8B8]">
                      <AlertCircle className="h-3.5 w-3.5 shrink-0 text-accent-hover" />
                      <span>{pwError}</span>
                    </p>
                  )}

                  {pwSuccess && (
                    <p className="flex items-center gap-1.5 text-xs font-medium text-emerald-400">
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                      <span>{pwSuccess}</span>
                    </p>
                  )}

                  <button
                    type="submit"
                    disabled={isUpdatingPw}
                    className="inline-flex items-center justify-center gap-2 rounded-xl border border-accent/60 bg-linear-to-r from-accent-primary to-accent px-4 py-2 text-xs font-semibold text-slate-50 transition hover:from-accent hover:to-accent-hover disabled:opacity-60"
                  >
                    {isUpdatingPw && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                    <span>Update Password</span>
                  </button>
                </form>
              )}
            </div>
          ) : (
            <p className="text-xs text-zinc-400">
              Signed in with Google — manage your password in your Google account settings.
            </p>
          )}
        </div>
      </section>
    </div>
  );
}
