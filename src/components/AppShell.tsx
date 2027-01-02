"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Home,
  LogOut,
  MessageCircle,
  Plus,
  Search,
  Settings,
  Sparkles,
  User,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useApp } from "@/context/AppContext";
import { hasLocalApiKey } from "@/lib/aiHeaders";
import { AuthGate } from "@/components/AuthGate";
import { OpenSoulLogo } from "@/components/OpenSoulLogo";
import { Avatar } from "@/components/Avatar";
import { ProactiveCheckRunner } from "@/components/ProactiveCheckRunner";
import { useToast } from "@/context/ToastContext";

const NAV_ITEMS = [
  { href: "/", label: "Home", icon: Home },
  { href: "/search", label: "Search", icon: Search },
  { href: "/create", label: "Create", icon: Plus, isCreate: true },
  { href: "/chats", label: "Chats", icon: MessageCircle },
  { href: "/profile", label: "Profile", icon: User },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { settings, chats, authUser, profile, serverStatus, signOut } = useApp();
  const { showToast } = useToast();

  const isAuthOrOnboarding =
    pathname === "/auth" || pathname === "/onboarding";
  const isChatRoom = pathname.startsWith("/chat/") && pathname !== "/chat";
  const hasKey = hasLocalApiKey(settings);
  const hasServerKey =
    serverStatus.hasServerGroqKey || serverStatus.hasServerOpenRouterKey;

  const isActive = (href: string) => {
    if (href === "/") return pathname === "/";
    return pathname === href || pathname.startsWith(`${href}/`);
  };

  // Full-screen auth & onboarding routes (no sidebar, no mobile bottom nav)
  if (isAuthOrOnboarding) {
    return <main className="min-h-dvh w-full bg-background">{children}</main>;
  }

  // Strictly lock EVERY other route (/, /search, /chats, /create, /profile, /settings, /chat/*)
  if (isChatRoom) {
    return (
      <AuthGate>
        <ProactiveCheckRunner />
        <main className="min-h-dvh w-full bg-background">{children}</main>
      </AuthGate>
    );
  }

  return (
    <AuthGate>
      <ProactiveCheckRunner />
      <div className="flex min-h-dvh w-full bg-background">
        {/* Desktop Left Sidebar */}
        <aside className="sticky top-0 hidden h-dvh w-59 shrink-0 flex-col border-r border-white/7 bg-surface px-4 py-6 md:flex lg:w-63">
          <Link
            href="/"
            className="group mb-8 flex items-center gap-2.5 px-2"
          >
            <OpenSoulLogo
              size={36}
              className="transition group-hover:scale-105"
            />
            <div className="flex flex-col leading-none">
              <span className="font-display text-lg font-bold tracking-tight text-slate-50">
                Open<span className="text-accent-hover">Soul</span>
              </span>
              <span className="mt-1 text-[10px] font-medium uppercase tracking-[0.14em] text-zinc-500">
                100% Free RP
              </span>
            </div>
          </Link>

          <nav className="flex flex-1 flex-col gap-1.5">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = isActive(item.href);

              if (item.isCreate) {
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={cn(
                      "my-2 flex items-center gap-3 rounded-2xl px-3.5 py-3 text-sm font-semibold transition",
                      active
                        ? "bg-accent text-white shadow-lg shadow-accent-primary/30"
                        : "bg-linear-to-r from-accent-primary/90 to-accent/90 text-white shadow-md shadow-accent-burgundy/30 hover:brightness-110"
                    )}
                  >
                    <Plus className="h-4.5 w-4.5 stroke-[2.5]" />
                    <span>Create Character</span>
                  </Link>
                );
              }

              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={cn(
                    "flex items-center justify-between rounded-xl px-3.5 py-2.5 text-sm font-medium transition",
                    active
                      ? "bg-white/8 text-white"
                      : "text-zinc-400 hover:bg-white/4 hover:text-zinc-100"
                  )}
                >
                  <span className="flex items-center gap-3">
                    <Icon
                      className={cn(
                        "h-4.5 w-4.5",
                        active ? "text-accent-hover" : "text-zinc-400"
                      )}
                    />
                    <span>{item.label}</span>
                  </span>
                  {item.href === "/chats" && chats.length > 0 && (
                    <span className="rounded-full bg-accent/20 px-2 py-0.5 text-[11px] font-semibold text-[#E2B8B8]">
                      {chats.length}
                    </span>
                  )}
                </Link>
              );
            })}

            <div className="my-3 h-px bg-white/6" />

            <Link
              href="/settings"
              className={cn(
                "flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition",
                isActive("/settings")
                  ? "bg-white/8 text-white"
                  : "text-zinc-400 hover:bg-white/4 hover:text-zinc-100"
              )}
            >
              <Settings
                className={cn(
                  "h-4.5 w-4.5",
                  isActive("/settings") ? "text-accent-hover" : "text-zinc-400"
                )}
              />
              <span>Settings & AI</span>
            </Link>
          </nav>

          {/* Bottom Account + Status Cards */}
          <div className="mt-4 space-y-2.5">
            <Link
              href="/settings"
              className="block rounded-2xl border border-white/7 bg-surface-elevated/80 p-3 transition hover:border-accent-border/55"
            >
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-50">
                <Sparkles
                  className={cn(
                    "h-3.5 w-3.5",
                    hasKey || hasServerKey ? "text-emerald-400" : "text-accent-hover"
                  )}
                />
                <span>
                  {hasKey
                    ? "BYOK Key Ready"
                    : hasServerKey
                      ? "Server Key Active"
                      : "Add Free API Key"}
                </span>
              </div>
              <p className="mt-1 text-[11px] leading-relaxed text-zinc-400">
                {hasKey
                  ? `${settings.provider === "groq" ? "Groq" : "OpenRouter"} · Free & private`
                  : hasServerKey
                    ? `${serverStatus.hasServerGroqKey ? "Groq" : "OpenRouter"} · Live AI ready`
                    : "Add a free Groq or OpenRouter key anytime."}
              </p>
            </Link>

            <div className="flex items-center gap-2.5 rounded-2xl border border-accent-border/40 bg-accent-burgundy/25 p-2.5">
              <Link href="/profile" className="flex min-w-0 flex-1 items-center gap-2.5">
                <Avatar
                  src={profile.avatarUrl || authUser?.avatarUrl}
                  alt={profile.displayName || authUser?.displayName || "User"}
                  className="h-8 w-8 shrink-0 rounded-full border border-accent-border/70"
                  fallbackClassName="text-[11px]"
                />
                <div className="min-w-0 flex-1 leading-tight">
                  <p className="truncate text-xs font-semibold text-slate-50">
                    {profile.displayName || authUser?.displayName}
                  </p>
                  <p className="truncate text-[10px] text-zinc-400">
                    {authUser?.email || profile.handle}
                  </p>
                </div>
              </Link>
              <button
                type="button"
                title="Log out"
                aria-label="Log out"
                onClick={async () => {
                  await signOut();
                  showToast("Signed out of OpenSoul", "info");
                  router.replace("/auth");
                }}
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-zinc-400 transition hover:bg-accent-border/40 hover:text-slate-50"
              >
                <LogOut className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </aside>

        {/* Main Content */}
        <main className="min-w-0 flex-1 pb-24 md:pb-8">{children}</main>

        {/* Mobile Fixed 5-Tab Bottom Navigation Bar (SeaSoul Style, zero blur) */}
        <nav
          aria-label="Primary navigation"
          className="pb-safe fixed inset-x-0 bottom-0 z-40 border-t border-white/8 bg-[#0B0B0E]/95 md:hidden"
        >
          <div className="mx-auto grid h-16 max-w-lg grid-cols-5 items-center px-2">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = isActive(item.href);

              if (item.isCreate) {
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    aria-label="Create AI Character"
                    className="flex items-center justify-center"
                  >
                    <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-linear-to-tr from-accent-primary to-accent-hover text-white transition active:scale-95">
                      <Plus className="h-5.5 w-5.5 stroke-[2.5]" />
                    </span>
                  </Link>
                );
              }

              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={cn(
                    "relative flex flex-col items-center justify-center gap-1 py-1 text-[10px] font-medium transition",
                    active ? "text-white" : "text-zinc-500 hover:text-zinc-300"
                  )}
                >
                  <span className="relative">
                    <Icon
                      className={cn(
                        "h-5 w-5 transition",
                        active && "text-accent-hover"
                      )}
                    />
                    {item.href === "/chats" && chats.length > 0 && (
                      <span className="absolute -right-1.5 -top-1 h-2 w-2 rounded-full bg-accent ring-2 ring-surface" />
                    )}
                  </span>
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </div>
        </nav>
      </div>
    </AuthGate>
  );
}
