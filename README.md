# OpenSoul

**OpenSoul** is a 100% free, open-source AI Roleplay Chat web application inspired by the sleek dark aesthetic and immersive storytelling feel of **SeaSoul** and **Chai** — with **zero paywalls, zero coins, and zero subscriptions**.

Built with **Next.js (App Router)**, **TypeScript**, **Tailwind CSS**, and a hybrid zero-cost data layer (**IndexedDB / localStorage** out of the box + optional **Supabase** sync).

---

## Features

- **Ultra-Sleek Dark UI (SeaSoul / Chai Aesthetic):** Deep obsidian `#070709` / `#0E0E12` glassmorphism surfaces, dark-crimson `#8B0000` / `#991B1B` accents, strict first-open `/auth` & `/onboarding` launch gate, fixed 5-tab mobile bottom navigation, and wide responsive desktop sidebar layouts.
- **12 Pre-Seeded Playable Characters:** Complete with bespoke local portrait artwork in `public/avatars/`, featuring **Anya Natio** (golden-blonde former star dancer & sharp-tongued wife in an 8-year arranged marriage amnesia trope with **Zoe Natio**) plus diverse `WLW`, `BL`, `Mafia`, `Enemies-to-Lovers`, `Obsessed`, `Fantasy`, `Campus`, `Slice-of-Life`, `Vampire`, and `Roommate` stories.
- **Immersive RP Room (`/chat/[id]`):**
  - Full-screen blurred portrait backdrop with dark vignette.
  - Automatic text styling: `*actions*` render muted italic, `"dialogue"` pops bright white, and `**emphasis**` glows soft crimson.
  - Real-time SSE streaming with typing indicator and stop button.
  - Unlimited free RP controls: **Edit** any message, **Reroll / Regenerate** with `< 1 / 3 >` swipe arrows, **Continue** scene, **Delete**, and **Reset Chat**.
  - **Quick Settings Drawer** inside chat: switch User Persona, Response Length / Vibe (`Chai Short`, `SeaSoul Immersive`, `Detailed`), Temperature, and AI model on the fly.
- **Creator Studio (`/create`):**
  - **AI Auto-Generate Character** from a 1-sentence idea + selected tags.
  - Free Avatar creation via **Pollinations URL**, **local image upload** (auto-compressed), or **pasted URL**.
  - **Join Characters (Multi-Character Support):** Link up to 2 additional characters into the same story scene.
  - Public / Private / Draft visibility toggles.
- **Search & Discovery (`/search`):** Instant filtering across name, title, lore, and tags, persistent search history chips with Clear All, and clickable recommended trope pills.
- **Profile & Personas Manager (`/profile`):** Edit profile details, manage multiple user personas (pre-seeded with **Zoe Natio**), and filter/edit/delete your own AI bots (`All`, `Public`, `Private`).
- **Roleplay Engine (`src/lib/promptBuilder.ts`):** Engineered for vivid, unscripted, emotionally human replies — strictly forbids speaking, acting, or deciding for `{{user}}`, dynamically enforces Vibe token budgets, and seamlessly portrays joined multi-character casts.
- **Zero Hardcoded Keys & No Arbitrary Word Filters:** API keys live strictly in your browser (`BYOK`) or optional server `.env.local` — never logged, never committed, and never exported in JSON backups.

---

## Quick Start (Run Locally in 30 Seconds)

```bash
# 1. Clone or enter the project folder
cd opensoul

# 2. Install dependencies
npm install

# 3. Start the dev server (works immediately in local IndexedDB + Demo mode!)
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser.

---

## Get a Free AI API Key ($0, No Credit Card Required)

OpenSoul works out of the box in **Offline Demo Mode**, and unlocking full live open-weights AI takes under 1 minute:

### Option A: OpenRouter (Recommended — Llama 3.3, DeepSeek V3, Mistral Small Free Tiers)
1. Sign up free at [https://openrouter.ai/keys](https://openrouter.ai/keys) (no credit card required).
2. Click **Create Key**, copy your `sk-or-v1-...` key.
3. Open **Settings & AI** inside OpenSoul and paste it into **OpenRouter API Key**.
   - Default free RP-friendly models included:
     - `meta-llama/llama-3.3-70b-instruct:free`
     - `deepseek/deepseek-chat-v3-0324:free`
     - `mistralai/mistral-small-3.1-24b-instruct:free`

### Option B: Groq (Ultra-Fast Streaming Free Tier)
1. Sign up free at [https://console.groq.com/keys](https://console.groq.com/keys) (no credit card required).
2. Create an API key (`gsk_...`).
3. Open **Settings & AI**, switch Provider to **Groq**, and paste your key.
   - Free Groq presets included:
     - `qwen/qwen3.8-27b` *(default Groq RP model)*
     - `openai/gpt-oss-120b` *(Groq Flagship 120B)*
     - `openai/gpt-oss-20b` *(Groq Fast 20B)*

> **Privacy Note:** Keys entered in Settings are saved strictly in your browser storage and passed only in request headers to OpenSoul's stateless API route (`/api/chat`) to forward directly to OpenRouter/Groq. They are never saved to a server or included when exporting JSON backups.

### Optional Server-Side `.env.local`
Copy `.env.example` to `.env.local` if you want default server-side keys or optional Supabase syncing:

```bash
cp .env.example .env.local
```

```env
OPENROUTER_API_KEY=
GROQ_API_KEY=
NEXT_PUBLIC_SITE_URL=http://localhost:3000

# Optional Supabase sync (gracefully runs locally if empty)
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_ANON_KEY=
```

If you enable Supabase, run [`supabase/schema.sql`](./supabase/schema.sql) in your Supabase SQL Editor.

---

## Free Deployment to Vercel (from GitHub)

1. Push the `opensoul` folder to a new public or private GitHub repository. (`.gitignore` already excludes `.env`, `.env.local`, and `node_modules`.)
2. Go to [https://vercel.com/new](https://vercel.com/new) and import your GitHub repo.
3. Framework preset is automatically detected as **Next.js**.
4. *(Optional)* Add `OPENROUTER_API_KEY` and/or `GROQ_API_KEY` in Vercel **Environment Variables** if you want visitors to chat immediately without entering their own key. Otherwise leave blank — every visitor can bring their own free key in Settings!
5. Click **Deploy**. Your free OpenSoul instance will be live in ~1 minute.

---

## Project Structure

```text
opensoul/
├── public/avatars/                # 12 pre-seeded character portrait illustrations
├── supabase/schema.sql            # Optional Supabase schema + RLS policies
├── src/
│   ├── app/
│   │   ├── page.tsx               # Home / Explore Feed (For You, NEW, Trending)
│   │   ├── search/page.tsx        # Instant Search, History chips & Recommended Tags
│   │   ├── create/page.tsx        # Character Creator Studio + AI Auto-Generate
│   │   ├── chats/page.tsx         # Active Chat Inbox
│   │   ├── chat/[id]/page.tsx     # Immersive Full-Screen RP Room
│   │   ├── profile/page.tsx       # Profile, Personas Manager & My AI Bots
│   │   ├── settings/page.tsx      # BYOK Provider/Model Config & JSON Export/Import
│   │   └── api/
│   │       ├── chat/route.ts      # Unified streaming SSE endpoint (OpenRouter/Groq/Demo)
│   │       └── generate-character/route.ts
│   ├── components/                # AppShell, CharacterCard, PreviewModal, Drawer, Studio, RpMessageText
│   ├── context/                   # AppContext (IndexedDB state) & ToastContext
│   ├── data/seed.ts               # 12 playable characters, Zoe Natio persona, tags & models
│   ├── lib/                       # storage, promptBuilder, demoEngine, supabase, rpParser, aiHeaders
│   └── types/index.ts
├── .env.example
└── .gitignore
```

---

## License

MIT — fork it, self-host it, customize it, and keep roleplay free.
