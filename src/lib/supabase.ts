import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Character, ChatThread, UserPersona, UserProfile } from "@/types";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "";

export const isSupabaseConfigured = Boolean(
  supabaseUrl.trim() && supabaseAnonKey.trim()
);

let clientInstance: SupabaseClient | null = null;

/**
 * Returns the optional Supabase client when NEXT_PUBLIC_SUPABASE_URL and
 * NEXT_PUBLIC_SUPABASE_ANON_KEY are configured, or null in zero-cost local mode.
 */
export function getSupabaseClient(): SupabaseClient | null {
  if (!isSupabaseConfigured) return null;
  if (!clientInstance) {
    clientInstance = createClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
      },
    });
  }
  return clientInstance;
}

export function getSyncModeLabel(): "cloud" | "local" {
  return isSupabaseConfigured ? "cloud" : "local";
}

/**
 * Optional helper to fetch public Explore characters when Supabase is enabled.
 * Falls back gracefully to an empty array in local mode.
 */
export async function fetchPublicCharactersFromCloud(): Promise<Character[]> {
  const client = getSupabaseClient();
  if (!client) return [];

  const { data, error } = await client
    .from("characters")
    .select("*")
    .eq("visibility", "public")
    .order("chat_count", { ascending: false })
    .limit(60);

  if (error || !data) return [];

  return data.map((row) => ({
    id: String(row.id),
    name: String(row.name),
    title: String(row.title),
    tagline: String(row.tagline ?? ""),
    avatarUrl: String(row.avatar_url ?? ""),
    storyBackground: String(row.story_background ?? ""),
    firstMessage: String(row.first_message ?? ""),
    tags: Array.isArray(row.tags) ? row.tags.map(String) : [],
    joinedCharacterIds: Array.isArray(row.joined_character_ids)
      ? row.joined_character_ids.map(String)
      : [],
    visibility: (row.visibility as Character["visibility"]) ?? "public",
    chatCount: Number(row.chat_count ?? 0),
    isFeatured: Boolean(row.is_featured),
    isSeeded: Boolean(row.is_seeded),
    creatorName: String(row.creator_name ?? "Community"),
    createdAt: String(row.created_at ?? new Date().toISOString()),
    updatedAt: String(row.updated_at ?? new Date().toISOString()),
  }));
}

/**
 * Optional helper stub to sync a signed-in user's character to Supabase.
 * No-ops safely when Supabase is not configured or no user is signed in.
 */
export async function syncCharacterToCloud(character: Character): Promise<boolean> {
  const client = getSupabaseClient();
  if (!client) return false;

  const { data: sessionData } = await client.auth.getSession();
  const userId = sessionData.session?.user?.id;
  if (!userId) return false;

  const { error } = await client.from("characters").upsert({
    id: character.id,
    owner_id: userId,
    creator_name: character.creatorName,
    name: character.name,
    title: character.title,
    tagline: character.tagline,
    avatar_url: character.avatarUrl,
    story_background: character.storyBackground,
    first_message: character.firstMessage,
    tags: character.tags,
    joined_character_ids: character.joinedCharacterIds,
    visibility: character.visibility,
    chat_count: character.chatCount,
    is_featured: Boolean(character.isFeatured),
    is_seeded: Boolean(character.isSeeded),
    updated_at: character.updatedAt,
  });

  return !error;
}

export async function syncProfileToCloud(_profile: UserProfile): Promise<boolean> {
  const client = getSupabaseClient();
  if (!client) return false;
  const { data: sessionData } = await client.auth.getSession();
  const userId = sessionData.session?.user?.id;
  if (!userId) return false;

  const { error } = await client.from("profiles").upsert({
    id: userId,
    display_name: _profile.displayName,
    email: _profile.email,
    age: _profile.age,
    pronouns: _profile.pronouns,
    personality_traits: _profile.personalityTraits,
    personality_custom: _profile.personalityCustom,
    bio: _profile.bio,
    avatar_url: _profile.avatarUrl,
    onboarding_completed: _profile.onboardingCompleted,
    followers_count: _profile.followersCount,
    updated_at: new Date().toISOString(),
  });

  return !error;
}

export async function fetchProfileFromCloud(
  userId: string
): Promise<Partial<UserProfile> | null> {
  const client = getSupabaseClient();
  if (!client) return null;

  const { data, error } = await client
    .from("profiles")
    .select("*")
    .eq("id", userId)
    .maybeSingle();

  if (error || !data) return null;

  return {
    displayName: String(data.display_name ?? ""),
    email: String(data.email ?? ""),
    age: typeof data.age === "number" ? data.age : null,
    pronouns: String(data.pronouns ?? ""),
    personalityTraits: Array.isArray(data.personality_traits)
      ? data.personality_traits.map(String)
      : [],
    personalityCustom: String(data.personality_custom ?? ""),
    bio: String(data.bio ?? ""),
    avatarUrl: String(data.avatar_url ?? ""),
    followersCount: Number(data.followers_count ?? 0),
    onboardingCompleted: Boolean(data.onboarding_completed),
  };
}

export async function syncPersonaToCloud(_persona: UserPersona): Promise<boolean> {
  const client = getSupabaseClient();
  if (!client) return false;
  const { data: sessionData } = await client.auth.getSession();
  const userId = sessionData.session?.user?.id;
  if (!userId) return false;

  const { error } = await client.from("personas").upsert({
    id: _persona.id,
    owner_id: userId,
    name: _persona.name,
    pronouns: _persona.pronouns,
    description: _persona.description,
    avatar_url: _persona.avatarUrl,
    is_default: Boolean(_persona.isDefault),
    updated_at: _persona.updatedAt,
  });

  return !error;
}

export async function syncChatToCloud(_chat: ChatThread): Promise<boolean> {
  const client = getSupabaseClient();
  if (!client) return false;
  const { data: sessionData } = await client.auth.getSession();
  const userId = sessionData.session?.user?.id;
  if (!userId) return false;

  const lastMessage = _chat.messages[_chat.messages.length - 1];
  const lastPreview = lastMessage?.variants[lastMessage.activeVariantIndex] ?? "";

  const { error } = await client.from("chats").upsert({
    id: _chat.id,
    owner_id: userId,
    character_id: _chat.characterId,
    title: _chat.title ?? "",
    persona_id: _chat.personaId,
    vibe_mode: _chat.vibeMode,
    temperature: _chat.temperature,
    model_override: _chat.modelOverride,
    last_message_preview: lastPreview.slice(0, 180),
    updated_at: _chat.updatedAt,
  });

  return !error;
}
