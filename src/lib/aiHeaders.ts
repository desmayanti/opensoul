import type { AIProvider, AISettings } from "@/types";
import { migrateLegacyGroqModel } from "@/data/seed";

export const AI_HEADER_PROVIDER = "x-opensoul-provider";
export const AI_HEADER_MODEL = "x-opensoul-model";
export const AI_HEADER_KEY = "x-opensoul-key";

export function buildAIHeaders(
  settings: AISettings,
  overrides?: {
    provider?: AIProvider | null;
    model?: string | null;
  }
): Record<string, string> {
  const provider: AIProvider = overrides?.provider ?? settings.provider;
  const rawModel = overrides?.model?.trim() || settings.model.trim();
  const model = rawModel ? migrateLegacyGroqModel(rawModel) : "";
  const key =
    provider === "groq" ? settings.groqApiKey.trim() : settings.openrouterApiKey.trim();

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    [AI_HEADER_PROVIDER]: provider,
  };

  if (model) {
    headers[AI_HEADER_MODEL] = model;
  }
  if (key) {
    headers[AI_HEADER_KEY] = key;
  }

  return headers;
}

export function hasLocalApiKey(settings: AISettings): boolean {
  return Boolean(settings.openrouterApiKey.trim() || settings.groqApiKey.trim());
}

const GROQ_REASONING_MODELS = new Set([
  "qwen/qwen3.8-27b",
  "openai/gpt-oss-120b",
  "openai/gpt-oss-20b",
]);

export function isGroqReasoningModel(provider: AIProvider, model: string): boolean {
  if (provider !== "groq") return false;
  const lower = model.trim().toLowerCase();
  return (
    GROQ_REASONING_MODELS.has(lower) ||
    lower.startsWith("openai/gpt-oss-") ||
    lower.startsWith("qwen/qwen3")
  );
}

/**
 * Returns the minimal supported reasoning effort for reasoning-capable Groq
 * models so hidden chain-of-thought doesn't eat the short RP output budget.
 * - Qwen 3 variants support "none" (falls back cleanly if a variant rejects it)
 * - GPT-OSS variants require "low" as their lowest level
 */
export function getGroqMinimalReasoningEffort(
  provider: AIProvider,
  model: string
): "none" | "low" | null {
  if (!isGroqReasoningModel(provider, model)) return null;
  const lower = model.trim().toLowerCase();
  if (lower.startsWith("qwen/qwen3")) return "none";
  return "low";
}
