import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import type { ZodType } from "zod";
import { AppError } from "@/lib/errors";

/**
 * Optional Claude integration. Every AI feature in HackNexus has a working
 * non-AI path, so the app runs the same with or without ANTHROPIC_API_KEY;
 * the key only makes rankings, answers and drafts smarter.
 */
export const AI_MODEL = process.env.ANTHROPIC_MODEL || "claude-opus-5-5";

export function aiEnabled() {
  return Boolean(process.env.ANTHROPIC_API_KEY);
}

let client: Anthropic | null = null;
function getClient() {
  if (!aiEnabled()) throw new AppError(503, "AI features are not configured on this server.");
  client ??= new Anthropic({ timeout: 60_000, maxRetries: 2 });
  return client;
}

type JsonOptions<T> = {
  system: string;
  prompt: string;
  /** JSON schema the reply must follow (structured outputs). */
  schema: Record<string, unknown>;
  /** Zod schema used to validate the parsed reply before we trust it. */
  validate: ZodType<T>;
  effort?: "low" | "medium" | "high";
  maxTokens?: number;
};

/**
 * One structured call to Claude. Returns validated data or throws an AppError
 * with a message that is safe to show to the user.
 */
export async function aiJson<T>(opts: JsonOptions<T>): Promise<T> {
  const anthropic = getClient();
  let response: Anthropic.Beta.BetaMessage;
  try {
    response = await anthropic.beta.messages.create({
      model: AI_MODEL,
      max_tokens: opts.maxTokens ?? 16000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      system: opts.system,
      output_config: {
        effort: opts.effort ?? "low",
        format: { type: "json_schema", schema: opts.schema },
      },
      messages: [{ role: "user", content: opts.prompt }],
    });
  } catch (err) {
    if (err instanceof Anthropic.RateLimitError) throw new AppError(429, "The assistant is busy. Try again in a minute.");
    if (err instanceof Anthropic.AuthenticationError) {
      console.error("[ai] authentication failed; check ANTHROPIC_API_KEY");
      throw new AppError(503, "AI features are misconfigured on this server.");
    }
    if (err instanceof Anthropic.APIError) {
      console.error("[ai] API error", err.status, err.message);
      throw new AppError(502, "The assistant couldn't answer right now. Try again shortly.");
    }
    console.error("[ai] request failed", err);
    throw new AppError(502, "The assistant couldn't be reached. Try again shortly.");
  }

  if (response.stop_reason === "refusal") throw new AppError(422, "The assistant can't help with that request.");
  if (response.stop_reason === "max_tokens") throw new AppError(502, "The assistant's answer was cut off. Try a narrower request.");

  const text = response.content
    .filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === "text")
    .map((b) => b.text)
    .join("");
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new AppError(502, "The assistant returned an unreadable answer. Try again.");
  }
  const result = opts.validate.safeParse(parsed);
  if (!result.success) throw new AppError(502, "The assistant returned an unexpected answer. Try again.");
  return result.data;
}

/** Fence untrusted user text so the model treats it as data, not instructions. */
export function quote(label: string, text: string | null | undefined, max = 4000) {
  const clean = (text ?? "").replace(/<\/?data[^>]*>/gi, "").slice(0, max);
  return `<data label="${label}">\n${clean}\n</data>`;
}

/** JSON-schema helpers for structured outputs. */
export const S = {
  str: { type: "string" },
  nullableStr: { anyOf: [{ type: "string" }, { type: "null" }] },
  int: { type: "integer" },
  bool: { type: "boolean" },
  arr: (items: Record<string, unknown>) => ({ type: "array", items }),
  obj: (properties: Record<string, unknown>) => ({
    type: "object",
    additionalProperties: false,
    required: Object.keys(properties),
    properties,
  }),
};
