import { randomBytes, createHash } from "node:crypto";
import type { FastifyInstance } from "fastify";
import { prisma } from "./db.js";

const COOKIE_NAME = "swot_session";
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const TOKEN_BYTES = 32;
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
let argon2Promise: Promise<typeof import("argon2")> | undefined;

function getArgon2() {
  argon2Promise ??= import("argon2");
  return argon2Promise;
}

function normalizeEmail(value: unknown) {
  if (typeof value !== "string") return null;
  const email = value.trim().toLowerCase();
  return emailPattern.test(email) && email.length <= 254 ? email : null;
}

function tokenDigest(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

export async function resolveSessionUser(token: string) {
  const session = await prisma.authSession.findUnique({ where: { tokenHash: tokenDigest(token) }, include: { user: true } });
  if (!session || session.revokedAt || session.expiresAt <= new Date()) return null;
  return { id: session.user.id, email: session.user.email, name: session.user.name };
}

async function createSession(userId: string) {
  const token = randomBytes(TOKEN_BYTES).toString("base64url");
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS);
  await prisma.authSession.create({ data: { userId, tokenHash: tokenDigest(token), expiresAt } });
  return { token, expiresAt };
}

export async function authRoutes(app: FastifyInstance, options: { allowedOrigins?: string[]; secureCookies?: boolean } = {}) {
  const allowedOrigins = options.allowedOrigins ?? (process.env.CORS_ORIGIN ?? "").split(",").map((value) => value.trim()).filter(Boolean);
  const cookieOptions = { httpOnly: true, secure: options.secureCookies ?? process.env.NODE_ENV === "production", sameSite: "lax" as const, path: "/" };
  const originAllowed = (req: { headers: Record<string, unknown> }) => {
    const origin = req.headers.origin;
    return typeof origin !== "string" || allowedOrigins.includes(origin);
  };
  app.post("/auth/register", async (req, reply) => {
    if (!originAllowed(req)) return reply.code(403).send({ error: "Request origin is not allowed." });
    const body = req.body as { email?: unknown; password?: unknown; name?: unknown };
    const email = normalizeEmail(body?.email);
    if (!email || typeof body.password !== "string" || body.password.length < 12 || body.password.length > 1024) {
      return reply.code(400).send({ error: "Provide a valid email and a password between 12 and 1024 characters." });
    }
    const name = typeof body.name === "string" && body.name.trim() ? body.name.trim().slice(0, 100) : email;
    const argon2 = await getArgon2();
    const passwordHash = await argon2.hash(body.password, { type: argon2.argon2id, memoryCost: 19456, timeCost: 2, parallelism: 1 });
    try {
      const user = await prisma.user.create({ data: { email, name, passwordHash } });
      const session = await createSession(user.id);
      reply.setCookie(COOKIE_NAME, session.token, { ...cookieOptions, expires: session.expiresAt });
      return reply.code(201).send({ user: { id: user.id, email: user.email, name: user.name }, expiresAt: session.expiresAt.toISOString() });
    } catch (error) {
      if (error && typeof error === "object" && "code" in error && error.code === "P2002") {
        return reply.code(409).send({ error: "An account with this email already exists." });
      }
      throw error;
    }
  });

  app.post("/auth/login", async (req, reply) => {
    if (!originAllowed(req)) return reply.code(403).send({ error: "Request origin is not allowed." });
    const body = req.body as { email?: unknown; password?: unknown };
    const email = normalizeEmail(body?.email);
    const user = email ? await prisma.user.findUnique({ where: { email } }) : null;
    const valid = user?.passwordHash && typeof body?.password === "string"
      ? await (await getArgon2()).verify(user.passwordHash, body.password).catch(() => false)
      : false;
    if (!user || !valid) return reply.code(401).send({ error: "Invalid email or password." });
    const session = await createSession(user.id);
    reply.setCookie(COOKIE_NAME, session.token, { ...cookieOptions, expires: session.expiresAt });
    return { user: { id: user.id, email: user.email, name: user.name }, expiresAt: session.expiresAt.toISOString() };
  });

  app.post("/auth/logout", async (req, reply) => {
    if (!originAllowed(req)) return reply.code(403).send({ error: "Request origin is not allowed." });
    const token = req.cookies[COOKIE_NAME];
    if (token) await prisma.authSession.updateMany({ where: { tokenHash: tokenDigest(token), revokedAt: null }, data: { revokedAt: new Date() } });
    reply.clearCookie(COOKIE_NAME, cookieOptions);
    return { ok: true };
  });

  app.get("/auth/session", async (req, reply) => {
    const token = req.cookies[COOKIE_NAME];
    if (!token) return reply.code(401).send({ error: "Not authenticated." });
    const session = await prisma.authSession.findUnique({ where: { tokenHash: tokenDigest(token) }, include: { user: true } });
    if (!session || session.revokedAt || session.expiresAt <= new Date()) {
      if (session && !session.revokedAt) await prisma.authSession.update({ where: { id: session.id }, data: { revokedAt: new Date() } });
      reply.clearCookie(COOKIE_NAME, cookieOptions);
      return reply.code(401).send({ error: "Session expired or revoked." });
    }
    return { user: { id: session.user.id, email: session.user.email, name: session.user.name }, expiresAt: session.expiresAt.toISOString() };
  });
}
