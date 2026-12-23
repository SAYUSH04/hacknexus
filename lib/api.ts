import { NextResponse } from "next/server";
import { ZodError, type ZodType } from "zod";
import { Prisma } from "@prisma/client";
import { AppError, badRequest } from "@/lib/errors";

type Handler<C> = (req: Request, ctx: C) => Promise<Response>;

/**
 * Wraps a route handler so every error becomes a consistent JSON response:
 * { error: string, details?: unknown }. Unknown errors never leak internals.
 */
export function route<C = unknown>(fn: Handler<C>): Handler<C> {
  return async (req, ctx) => {
    try {
      assertSameOrigin(req);
      const res = await fn(req, ctx);
      // Answers depend on who is asking, so no browser or proxy may keep a copy.
      if (!res.headers.has("Cache-Control")) res.headers.set("Cache-Control", "private, no-store");
      return res;
    } catch (err) {
      if (err instanceof AppError) {
        return NextResponse.json({ error: err.message, details: err.details }, { status: err.status });
      }
      if (err instanceof ZodError) {
        return NextResponse.json(
          { error: err.issues[0]?.message ?? "Invalid input.", details: err.flatten().fieldErrors },
          { status: 400 },
        );
      }
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
        return NextResponse.json({ error: "That record already exists." }, { status: 409 });
      }
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2025") {
        return NextResponse.json({ error: "Not found." }, { status: 404 });
      }
      console.error("[api]", err);
      return NextResponse.json({ error: "Something went wrong. Please try again." }, { status: 500 });
    }
  };
}

export async function parseBody<T>(req: Request, schema: ZodType<T>): Promise<T> {
  let json: unknown;
  try {
    json = await req.json();
  } catch {
    throw badRequest("Request body must be valid JSON.");
  }
  return schema.parse(json);
}

export const ok = (data: unknown = { ok: true }, status = 200) => NextResponse.json(data, { status });

export function clientIp(req: Request) {
  return req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || req.headers.get("x-real-ip") || "local";
}

/**
 * CSRF defence for cookie-authenticated JSON APIs: a state-changing request
 * must come from our own origin. Browsers always send Origin on cross-site
 * POST/PUT/PATCH/DELETE, so a forged form on another site is rejected.
 */
function assertSameOrigin(req: Request) {
  if (["GET", "HEAD", "OPTIONS"].includes(req.method)) return;
  const origin = req.headers.get("origin");
  if (!origin) return; // non-browser clients (curl, server-to-server) don't send it
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  let originHost: string;
  try {
    originHost = new URL(origin).host;
  } catch {
    throw new AppError(403, "Cross-site request blocked.");
  }
  if (!host || originHost !== host) throw new AppError(403, "Cross-site request blocked.");
}
