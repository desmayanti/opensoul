"use client";

import { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  AlertCircle,
  Cloud,
  Eye,
  EyeOff,
  HardDrive,
  Loader2,
  Lock,
  Mail,
  ShieldCheck,
  X,
} from "lucide-react";
import { useApp } from "@/context/AppContext";
import { useToast } from "@/context/ToastContext";
import { AuthSplashScreen } from "@/components/AuthGate";
import { OpenSoulLogo } from "@/components/OpenSoulLogo";
import { isValidEmail, sanitizeNextPath } from "@/lib/authUtils";
import { cn } from "@/lib/utils";

function GoogleIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <path
        fill="#EA4335"
        d="M12 10.2v3.9h5.4c-.2 1.2-1.5 3.6-5.4 3.6-3.3 0-6-2.7-6-6s2.7-6 6-6c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.7 3.1 14.6 2.2 12 2.2 6.6 2.2 2.2 6.6 2.2 12S6.6 21.8 12 21.8c6.9 0 9.6-4.8 9.6-7.3 0-.5-.1-.9-.1-1.3H12z"
      />
      <path
        fill="#34A853"
        d="M3.3 7.4l3.2 2.3C7.4 7.7 9.5 6.2 12 6.2c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.7 3.1 14.6 2.2 12 2.2c-3.8 0-7.1 2.2-8.7 5.2z"
      />
      <path
        fill="#FBBC05"
        d="M12 21.8c2.6 0 4.8-.9 6.4-2.3l-3-2.5c-.8.6-1.9 1-3.4 1-2.5 0-4.6-1.7-5.4-4l-3.3 2.5C4.9 19.6 8.2 21.8 12 21.8z"
      />
      <path
        fill="#4285F4"
        d="M21.6 14.5c.1-.5.2-1 .2-1.7 0-.5-.1-.9-.1-1.3H12v3.9h5.4c-.3 1.4-1.1 2.5-2.1 3.2l3 2.5c1.8-1.6 3.3-4.1 3.3-6.6z"
      />
    </svg>
  );
}

type FieldErrors = {
  email?: string;
  password?: string;
  confirmPassword?: string;
  form?: string;
};

function AuthPageInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const nextPath = sanitizeNextPath(searchParams.get("next"));

  const {
    isHydrated,
    authMode,
    isAuthenticated,
    needsOnboarding,
    signUpWithEmail,
    signInWithEmail,
    signInWithGoogle,
  } = useApp();
  const { showToast } = useToast();

  const [tab, setTab] = useState<"signin" | "signup">("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Local Mode simulated Google Sign-In dialog
  const [googleModalOpen, setGoogleModalOpen] = useState(false);
  const [googleEmail, setGoogleEmail] = useState("");
  const [googleName, setGoogleName] = useState("");
  const [googleError, setGoogleError] = useState("");

  useEffect(() => {
    if (!isHydrated || !isAuthenticated) return;
    if (needsOnboarding) {
      const nextParam = nextPath !== "/" ? `?next=${encodeURIComponent(nextPath)}` : "";
      router.replace(`/onboarding${nextParam}`);
    } else {
      router.replace(nextPath);
    }
  }, [isHydrated, isAuthenticated, needsOnboarding, nextPath, router]);

  if (!isHydrated || isAuthenticated) {
    return (
      <AuthSplashScreen
        label={
          !isHydrated
            ? "Checking your session..."
            : needsOnboarding
              ? "Continuing to profile setup..."
              : "Entering OpenSoul..."
        }
      />
    );
  }

  const switchTab = (nextTab: "signin" | "signup") => {
    setTab(nextTab);
    setErrors({});
    setConfirmPassword("");
    setShowPassword(false);
    setShowConfirmPassword(false);
  };

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const nextErrors: FieldErrors = {};
    const cleanEmail = email.trim().toLowerCase();

    if (!cleanEmail || !isValidEmail(cleanEmail)) {
      nextErrors.email = "Please enter a valid email address.";
    }

    if (tab === "signup") {
      if (password.length < 6) {
        nextErrors.password = "Password must be at least 6 characters.";
      }
      if (!confirmPassword) {
        nextErrors.confirmPassword = "Please confirm your password.";
      } else if (password !== confirmPassword) {
        nextErrors.confirmPassword = "Passwords do not match.";
      }
    } else if (!password) {
      nextErrors.password = "Please enter your password.";
    }

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }

    setErrors({});
    setIsSubmitting(true);
    try {
      const result =
        tab === "signup"
          ? await signUpWithEmail({ email: cleanEmail, password })
          : await signInWithEmail({ email: cleanEmail, password });

      if (!result.ok) {
        const msg = result.error || "Authentication failed.";
        if (/email or password/i.test(msg)) {
          setErrors({ form: msg });
        } else if (
          /not found/i.test(msg) ||
          /already registered/i.test(msg) ||
          /valid email/i.test(msg)
        ) {
          setErrors({ email: msg });
        } else if (/password/i.test(msg)) {
          setErrors({ password: msg });
        } else {
          setErrors({ form: msg });
        }
        return;
      }

      if (result.pendingEmailConfirm) {
        showToast("Check your email inbox to confirm your account!", "success");
        return;
      }

      if (result.needsOnboarding) {
        showToast("Account created — let's set up your profile!", "success");
        const nextParam = nextPath !== "/" ? `?next=${encodeURIComponent(nextPath)}` : "";
        router.replace(`/onboarding${nextParam}`);
      } else {
        showToast("Welcome back to OpenSoul", "success");
        router.replace(nextPath);
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleGoogleClick = async () => {
    setErrors({});
    if (authMode === "supabase") {
      setIsSubmitting(true);
      const res = await signInWithGoogle({ nextPath });
      if (!res.ok) {
        setErrors({ form: res.error || "Google sign-in failed." });
        setIsSubmitting(false);
      }
      return;
    }
    setGoogleError("");
    setGoogleModalOpen(true);
  };

  const handleSimulatedGoogleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanEmail = googleEmail.trim().toLowerCase();
    if (!isValidEmail(cleanEmail)) {
      setGoogleError("Please enter a valid Google email address.");
      return;
    }
    setGoogleError("");
    setIsSubmitting(true);
    try {
      const res = await signInWithGoogle({
        email: cleanEmail,
        displayName: googleName,
        nextPath,
      });
      if (!res.ok) {
        setGoogleError(res.error || "Could not sign in with Google.");
        return;
      }
      setGoogleModalOpen(false);
      if (res.needsOnboarding) {
        showToast("Signed in with Google — complete your profile!", "success");
        const nextParam = nextPath !== "/" ? `?next=${encodeURIComponent(nextPath)}` : "";
        router.replace(`/onboarding${nextParam}`);
      } else {
        showToast("Welcome back to OpenSoul", "success");
        router.replace(nextPath);
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="relative flex min-h-dvh w-full items-center justify-center overflow-hidden bg-background px-4 py-10">
      {/* Moody Dark Crimson Backdrop Glow */}
      <div
        className="pointer-events-none fixed inset-0"
        style={{
          backgroundImage:
            "radial-gradient(560px circle at 50% 10%, rgba(139,0,0,0.22), transparent 65%), radial-gradient(480px circle at 15% 85%, rgba(69,10,10,0.28), transparent 60%)",
        }}
      />

      <div className="relative w-full max-w-md space-y-5">
        <div className="flex items-center justify-end">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-accent-border/55 bg-accent-burgundy/50 px-2.5 py-1 text-[10.5px] font-semibold tracking-wide text-[#E6CCCC]">
            {authMode === "supabase" ? (
              <>
                <Cloud className="h-3 w-3 text-accent-hover" />
                Cloud Auth · Supabase
              </>
            ) : (
              <>
                <HardDrive className="h-3 w-3 text-accent-hover" />
                Local Mode
              </>
            )}
          </span>
        </div>

        {/* Auth Card */}
        <div className="rounded-3xl border border-accent-border/45 bg-surface/92 p-6 shadow-2xl shadow-black/70 backdrop-blur-2xl sm:p-7">
          <div className="mb-6 flex flex-col items-center text-center">
            <OpenSoulLogo size={56} className="mb-3.5 shadow-xl shadow-accent-burgundy/60" />
            <h1 className="font-display text-2xl font-bold tracking-tight text-slate-50">
              Enter Open<span className="text-accent-hover">Soul</span>
            </h1>
            <p className="mt-1 text-xs leading-relaxed text-zinc-400">
              Sign in or create an account to save your profile, bots, and storylines. Zero coins, zero paywalls.
            </p>
          </div>

          {/* Continue with Google */}
          <button
            type="button"
            onClick={handleGoogleClick}
            disabled={isSubmitting}
            className="flex w-full items-center justify-center gap-2.5 rounded-2xl border border-white/15 bg-surface-elevated px-4 py-3 text-sm font-semibold text-slate-50 transition hover:border-accent-border/70 hover:bg-[#1B1618] active:scale-[0.99] disabled:opacity-60"
          >
            <GoogleIcon className="h-4.5 w-4.5 shrink-0" />
            <span>Continue with Google</span>
          </button>

          {/* Divider */}
          <div className="my-5 flex items-center gap-3">
            <div className="h-px flex-1 bg-white/8" />
            <span className="text-[11px] font-medium uppercase tracking-widest text-zinc-500">
              or email
            </span>
            <div className="h-px flex-1 bg-white/8" />
          </div>

          {/* Sign In (Masuk) / Sign Up (Daftar) Tabs */}
          <div className="mb-4 grid grid-cols-2 gap-1 rounded-xl border border-white/7 bg-background p-1">
            {(
              [
                { id: "signin", label: "Sign In (Masuk)" },
                { id: "signup", label: "Sign Up (Daftar)" },
              ] as const
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => switchTab(item.id)}
                className={cn(
                  "rounded-lg py-2 text-xs font-semibold transition",
                  tab === item.id
                    ? "border border-accent/60 bg-accent-burgundy/80 text-slate-50"
                    : "text-zinc-400 hover:text-zinc-200"
                )}
              >
                {item.label}
              </button>
            ))}
          </div>

          <form onSubmit={handleEmailSubmit} noValidate className="space-y-3.5">
            {/* Email */}
            <div className="space-y-1">
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
                <input
                  type="email"
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    if (errors.email || errors.form) {
                      setErrors((prev) => ({ ...prev, email: undefined, form: undefined }));
                    }
                  }}
                  placeholder="you@example.com"
                  autoComplete="email"
                  aria-invalid={Boolean(errors.email)}
                  className={cn(
                    "w-full rounded-xl border bg-surface-elevated py-2.5 pl-10 pr-4 text-sm text-slate-50 placeholder-zinc-500 outline-none transition",
                    errors.email
                      ? "border-accent-hover focus:border-accent-hover"
                      : "border-white/10 focus:border-accent"
                  )}
                />
              </div>
              {errors.email && (
                <p className="flex items-center gap-1.5 px-1 text-[11.5px] font-medium text-[#E2B8B8]">
                  <AlertCircle className="h-3.5 w-3.5 shrink-0 text-accent-hover" />
                  <span>{errors.email}</span>
                </p>
              )}
            </div>

            {/* Password */}
            <div className="space-y-1">
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
                <input
                  type={showPassword ? "text" : "password"}
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    if (errors.password || errors.form) {
                      setErrors((prev) => ({ ...prev, password: undefined, form: undefined }));
                    }
                  }}
                  placeholder={tab === "signup" ? "Create password (min 6 characters)" : "Password"}
                  autoComplete={tab === "signup" ? "new-password" : "current-password"}
                  aria-invalid={Boolean(errors.password)}
                  className={cn(
                    "w-full rounded-xl border bg-surface-elevated py-2.5 pl-10 pr-11 text-sm text-slate-50 placeholder-zinc-500 outline-none transition",
                    errors.password
                      ? "border-accent-hover focus:border-accent-hover"
                      : "border-white/10 focus:border-accent"
                  )}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-lg p-1 text-zinc-400 transition hover:text-slate-50"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
              {errors.password && (
                <p className="flex items-center gap-1.5 px-1 text-[11.5px] font-medium text-[#E2B8B8]">
                  <AlertCircle className="h-3.5 w-3.5 shrink-0 text-accent-hover" />
                  <span>{errors.password}</span>
                </p>
              )}
            </div>

            {/* Confirm Password (Sign Up) */}
            {tab === "signup" && (
              <div className="space-y-1">
                <div className="relative">
                  <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
                  <input
                    type={showConfirmPassword ? "text" : "password"}
                    value={confirmPassword}
                    onChange={(e) => {
                      setConfirmPassword(e.target.value);
                      if (errors.confirmPassword || errors.form) {
                        setErrors((prev) => ({
                          ...prev,
                          confirmPassword: undefined,
                          form: undefined,
                        }));
                      }
                    }}
                    placeholder="Confirm password"
                    autoComplete="new-password"
                    aria-invalid={Boolean(errors.confirmPassword)}
                    className={cn(
                      "w-full rounded-xl border bg-surface-elevated py-2.5 pl-10 pr-11 text-sm text-slate-50 placeholder-zinc-500 outline-none transition",
                      errors.confirmPassword
                        ? "border-accent-hover focus:border-accent-hover"
                        : "border-white/10 focus:border-accent"
                    )}
                  />
                  <button
                    type="button"
                    onClick={() => setShowConfirmPassword((v) => !v)}
                    aria-label={showConfirmPassword ? "Hide confirm password" : "Show confirm password"}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-lg p-1 text-zinc-400 transition hover:text-slate-50"
                  >
                    {showConfirmPassword ? (
                      <EyeOff className="h-4 w-4" />
                    ) : (
                      <Eye className="h-4 w-4" />
                    )}
                  </button>
                </div>
                {errors.confirmPassword && (
                  <p className="flex items-center gap-1.5 px-1 text-[11.5px] font-medium text-[#E2B8B8]">
                    <AlertCircle className="h-3.5 w-3.5 shrink-0 text-accent-hover" />
                    <span>{errors.confirmPassword}</span>
                  </p>
                )}
              </div>
            )}

            {errors.form && (
              <div className="flex items-center gap-2 rounded-xl border border-accent/50 bg-accent/15 px-3 py-2 text-xs font-medium text-[#EFE0E0]">
                <AlertCircle className="h-4 w-4 shrink-0 text-accent-hover" />
                <span>{errors.form}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={isSubmitting}
              className="flex w-full items-center justify-center gap-2 rounded-2xl border border-accent/60 bg-linear-to-r from-accent-primary to-accent py-3 text-sm font-semibold text-slate-50 shadow-lg shadow-accent-burgundy/60 transition hover:from-accent hover:to-accent-hover active:scale-[0.99] disabled:opacity-60"
            >
              {isSubmitting && <Loader2 className="h-4 w-4 animate-spin" />}
              <span>{tab === "signup" ? "Create Account & Continue" : "Sign In"}</span>
            </button>
          </form>

          <p className="mt-4 flex items-center justify-center gap-1.5 text-[11px] text-zinc-500">
            <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-accent" />
            {authMode === "supabase"
              ? "Secured by Supabase Auth & Row-Level Security"
              : "Salted SHA-256 hashes stored locally — zero plain-text passwords"}
          </p>
        </div>
      </div>

      {/* Local Mode Simulated Google Sign-In Dialog */}
      {googleModalOpen && (
        <div
          className="fixed inset-0 z-60 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
          onClick={() => setGoogleModalOpen(false)}
        >
          <form
            onSubmit={handleSimulatedGoogleSubmit}
            noValidate
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm space-y-4 rounded-3xl border border-accent-border/55 bg-surface p-6 pb-[calc(1rem+env(safe-area-inset-bottom))] shadow-2xl sm:pb-6"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <GoogleIcon className="h-5 w-5" />
                <div>
                  <h2 className="font-display text-base font-bold text-slate-50">
                    Continue with Google
                  </h2>
                  <p className="text-[11px] text-zinc-400">
                    Local Mode — restores your saved account by Google email
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setGoogleModalOpen(false)}
                aria-label="Close Google sign-in modal"
                className="flex h-8 w-8 items-center justify-center rounded-full bg-white/6 text-zinc-300 hover:bg-white/12"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-zinc-400">
                  Google Email *
                </label>
                <input
                  type="email"
                  autoFocus
                  value={googleEmail}
                  onChange={(e) => {
                    setGoogleEmail(e.target.value);
                    if (googleError) setGoogleError("");
                  }}
                  placeholder="yourname@gmail.com"
                  className="w-full rounded-xl border border-white/10 bg-surface-elevated px-3.5 py-2.5 text-sm text-slate-50 placeholder-zinc-500 outline-none focus:border-accent"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-zinc-400">
                  Full Name <span className="text-zinc-500">(new accounts)</span>
                </label>
                <input
                  type="text"
                  value={googleName}
                  onChange={(e) => setGoogleName(e.target.value)}
                  placeholder="e.g. Zoe Natio"
                  className="w-full rounded-xl border border-white/10 bg-surface-elevated px-3.5 py-2.5 text-sm text-slate-50 placeholder-zinc-500 outline-none focus:border-accent"
                />
              </div>
              {googleError && (
                <p className="flex items-center gap-1.5 text-[11.5px] font-medium text-[#E2B8B8]">
                  <AlertCircle className="h-3.5 w-3.5 shrink-0 text-accent-hover" />
                  <span>{googleError}</span>
                </p>
              )}
            </div>

            <div className="flex gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => setGoogleModalOpen(false)}
                className="flex-1 rounded-2xl border border-white/10 bg-white/4 py-2.5 text-xs font-semibold text-zinc-300 hover:bg-white/8"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSubmitting}
                className="flex-1 rounded-2xl border border-accent/60 bg-accent-primary py-2.5 text-xs font-semibold text-slate-50 transition hover:bg-accent-hover disabled:opacity-60"
              >
                Continue
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

export default function AuthPage() {
  return (
    <Suspense fallback={<AuthSplashScreen label="Checking your session..." />}>
      <AuthPageInner />
    </Suspense>
  );
}
