import test from "node:test";
import assert from "node:assert/strict";
import Fastify from "fastify";
import cookie from "@fastify/cookie";
import cors from "@fastify/cors";
import { createHash } from "node:crypto";
import { authRoutes, verifyPassword } from "../auth.js";
import { prisma } from "../db.js";

const prefix = `auth-test-${Date.now()}-`;
const email = `${prefix}person@example.test`;
let app: ReturnType<typeof Fastify>;

function sessionToken(response: { headers: Record<string, unknown> }) {
  const value = response.headers["set-cookie"];
  assert.equal(typeof value, "string");
  const match = (value as string).match(/swot_session=([^;]+)/);
  assert.ok(match?.[1]);
  return decodeURIComponent(match[1]);
}

test("email/password auth lifecycle and session security", async (t) => {
  app = Fastify();
  await app.register(cookie);
  await app.register(authRoutes, { allowedOrigins: ["https://frontend.example"], secureCookies: true });
  await app.ready();
  t.after(async () => {
    await prisma.user.deleteMany({ where: { email: { startsWith: prefix } } });
    await app.close();
  });

  const registration = await app.inject({ method: "POST", url: "/auth/register", payload: { email, password: "correct horse battery staple", name: "Test Person" } });
  assert.equal(registration.statusCode, 201);
  const token = sessionToken(registration);
  const stored = await prisma.user.findUniqueOrThrow({ where: { email } });
  assert.notEqual(stored.passwordHash, "correct horse battery staple");
  assert.ok(stored.passwordHash?.startsWith("$argon2id$"));
  assert.equal(await verifyPassword(stored.passwordHash!, "correct horse battery staple"), true);
  assert.equal(await verifyPassword(stored.passwordHash!, "wrong password"), false);
  const digest = createHash("sha256").update(token).digest("hex");
  assert.ok(await prisma.authSession.findUnique({ where: { tokenHash: digest } }));
  assert.equal(await prisma.authSession.findUnique({ where: { tokenHash: token } }), null);

  const duplicate = await app.inject({ method: "POST", url: "/auth/register", payload: { email: email.toUpperCase(), password: "correct horse battery staple" } });
  assert.equal(duplicate.statusCode, 409);
  const login = await app.inject({ method: "POST", url: "/auth/login", payload: { email, password: "correct horse battery staple" } });
  assert.equal(login.statusCode, 200);
  const loginCookie = login.headers["set-cookie"] as string;
  assert.match(loginCookie, /HttpOnly/i);
  assert.match(loginCookie, /SameSite=None/i);
  assert.match(loginCookie, /; Secure/i);
  assert.match(loginCookie, /Expires=/i);
  const badLogin = await app.inject({ method: "POST", url: "/auth/login", payload: { email, password: "wrong password" } });
  assert.equal(badLogin.statusCode, 401);
  const restored = await app.inject({ method: "GET", url: "/auth/session", headers: { cookie: `swot_session=${token}` } });
  assert.equal(restored.statusCode, 200);
  assert.equal((restored.json() as { user: { id: string } }).user.id, stored.id);
  const tampered = await app.inject({ method: "GET", url: "/auth/session", headers: { cookie: `swot_session=${token}x` } });
  assert.equal(tampered.statusCode, 401);

  const logout = await app.inject({ method: "POST", url: "/auth/logout", headers: { cookie: `swot_session=${token}` } });
  assert.equal(logout.statusCode, 200);
  assert.match(logout.headers["set-cookie"] as string, /swot_session=;/);
  assert.match(logout.headers["set-cookie"] as string, /Max-Age=0/i);
  assert.ok((await prisma.authSession.findUniqueOrThrow({ where: { tokenHash: digest } })).revokedAt);
  assert.equal((await app.inject({ method: "GET", url: "/auth/session", headers: { cookie: `swot_session=${token}` } })).statusCode, 401);

  const loginAgain = await app.inject({ method: "POST", url: "/auth/login", payload: { email, password: "correct horse battery staple" } });
  const expiringToken = sessionToken(loginAgain);
  const expiringDigest = createHash("sha256").update(expiringToken).digest("hex");
  await prisma.authSession.update({ where: { tokenHash: expiringDigest }, data: { expiresAt: new Date(Date.now() - 1000) } });
  const expired = await app.inject({ method: "GET", url: "/auth/session", headers: { cookie: `swot_session=${expiringToken}` } });
  assert.equal(expired.statusCode, 401);

  const blockedOrigin = await app.inject({ method: "POST", url: "/auth/login", headers: { origin: "https://attacker.example" }, payload: { email, password: "correct horse battery staple" } });
  assert.equal(blockedOrigin.statusCode, 403);
  const acceptedOrigin = await app.inject({ method: "POST", url: "/auth/login", headers: { origin: "https://frontend.example" }, payload: { email, password: "correct horse battery staple" } });
  assert.equal(acceptedOrigin.statusCode, 200);
});

test("CORS reflects only the configured origin and allows credentials", async (t) => {
  const corsApp = Fastify();
  await corsApp.register(cors, { origin: "https://frontend.example", credentials: true, methods: ["GET", "POST", "OPTIONS"] });
  corsApp.options("/probe", async (_req, reply) => reply.send());
  await corsApp.ready();
  t.after(() => corsApp.close());
  const approved = await corsApp.inject({ method: "OPTIONS", url: "/probe", headers: { origin: "https://frontend.example", "access-control-request-method": "POST" } });
  assert.equal(approved.headers["access-control-allow-origin"], "https://frontend.example");
  assert.equal(approved.headers["access-control-allow-credentials"], "true");
  const rejected = await corsApp.inject({ method: "OPTIONS", url: "/probe", headers: { origin: "https://attacker.example", "access-control-request-method": "POST" } });
  assert.notEqual(rejected.headers["access-control-allow-origin"], "https://attacker.example");
});
