"use client";

import { useEffect, useRef } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useApp } from "@/context/AppContext";
import { OpenSoulLogo } from "@/components/OpenSoulLogo";

interface AuthSplashScreenProps {
  label?: string;
}

export function AuthSplashScreen({
  label = "Checking your session...",
}: AuthSplashScreenProps) {
  return (
    <div className="relative flex min-h-dvh w-full flex-col items-center justify-center overflow-hidden bg-background px-6 text-center">
      {/* Subtle dark-crimson obsidian glow */}
      <div
        className="pointer-events-none fixed inset-0"
        style={{
          backgroundImage:
            "radial-gradient(520px circle at 50% 42%, rgba(139,0,0,0.22), transparent 64%), radial-gradient(420px circle at 50% 80%, rgba(69,10,10,0.2), transparent 60%)",
        }}
      />

      <div className="relative flex flex-col items-center gap-5">
        <div className="relative">
          <div className="pointer-events-none absolute -inset-3 rounded-full bg-accent-primary/20 blur-xl animate-pulse" />
          <OpenSoulLogo
            size={64}
            className="relative shadow-2xl shadow-accent-burgundy/60"
          />
        </div>

        <div className="space-y-1.5">
          <p className="font-display text-2xl font-bold tracking-tight text-slate-50">
            Open<span className="text-accent-hover">Soul</span>
          </p>
          <p className="text-xs font-medium tracking-wide text-zinc-400">
            {label}
          </p>
        </div>

        <div className="flex items-center gap-1.5" aria-hidden="true">
          <span className="typing-dot h-1.5 w-1.5 rounded-full bg-accent-hover" />
          <span className="typing-dot h-1.5 w-1.5 rounded-full bg-accent-hover" />
          <span className="typing-dot h-1.5 w-1.5 rounded-full bg-accent-hover" />
        </div>
      </div>
    </div>
  );
}

interface AuthGateProps {
  children: React.ReactNode;
  requireOnboarding?: boolean;
}

export function AuthGate({ children, requireOnboarding = true }: AuthGateProps) {
  const router = useRouter();
  const pathname = usePathname();
  const { isHydrated, isAuthenticated, needsOnboarding } = useApp();
  const wasAuthenticatedRef = useRef(false);

  useEffect(() => {
    if (!isHydrated) return;

    if (isAuthenticated) {
      wasAuthenticatedRef.current = true;
    }

    const search = typeof window !== "undefined" ? window.location.search : "";
    const fullTarget = `${pathname || "/"}${search}`;
    const nextParam =
      fullTarget && fullTarget !== "/" ? `?next=${encodeURIComponent(fullTarget)}` : "";

    if (!isAuthenticated) {
      // On explicit log out, always send cleanly back to /auth
      if (wasAuthenticatedRef.current) {
        wasAuthenticatedRef.current = false;
        router.replace("/auth");
        return;
      }
      router.replace(`/auth${nextParam}`);
      return;
    }

    if (requireOnboarding && needsOnboarding) {
      router.replace(`/onboarding${nextParam}`);
    }
  }, [isHydrated, isAuthenticated, needsOnboarding, requireOnboarding, pathname, router]);

  if (!isHydrated || !isAuthenticated || (requireOnboarding && needsOnboarding)) {
    const label = !isHydrated
      ? "Checking your session..."
      : !isAuthenticated
        ? "Redirecting to login..."
        : "Continuing to profile setup...";
    return <AuthSplashScreen label={label} />;
  }

  return <>{children}</>;
}
