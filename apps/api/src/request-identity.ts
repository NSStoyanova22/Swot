import { AsyncLocalStorage } from "node:async_hooks";
import type { FastifyInstance } from "fastify";
import { resolveSessionUser } from "./auth.js";

const identityContext = new AsyncLocalStorage<string>();

export function setRequestIdentity(userId: string) {
  identityContext.enterWith(userId);
}

export function getCurrentUserId() {
  const userId = identityContext.getStore();
  if (!userId) throw new Error("Authenticated request identity is unavailable.");
  return userId;
}

export function registerAuthenticationGuard(app: FastifyInstance) {
  app.addHook("preHandler", (request, reply, done) => {
    const route = request.routeOptions.url ?? request.url;
    if (route === "/health" || route === "/calendar.ics" || route.startsWith("/auth/")) return done();
    const token = request.cookies?.swot_session;
    void (async () => {
      const user = token ? await resolveSessionUser(token) : null;
      if (!user) {
        reply.code(401).send({ error: "Authentication required." });
        done();
        return;
      }
      identityContext.run(user.id, done);
    })().catch(done);
  });
}
