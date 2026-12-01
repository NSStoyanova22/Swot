import test from "node:test";
import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import { prisma } from "../db.js";
import { deleteRawUserRows, snapshotLegacy } from "./legacy-snapshot.js";

test("index-mounted endpoints enforce sessions and isolate preferences, derived views, and exports", async (t) => {
  process.env.NODE_ENV = "test";
  const { app } = await import("../index.js");
  await app.ready();
  const marker = `index-isolation-${Date.now()}-${randomBytes(3).toString("hex")}`;
  const before = await snapshotLegacy();
  const a = await prisma.user.create({ data: { email: `${marker}-a@example.test`, name: "Index A" } });
  const b = await prisma.user.create({ data: { email: `${marker}-b@example.test`, name: "Index B" } });
  const tokenA = randomBytes(32).toString("base64url");
  const tokenASecondDevice = randomBytes(32).toString("base64url");
  const tokenB = randomBytes(32).toString("base64url");
  await prisma.authSession.createMany({ data: [a, b].map((user, index) => ({ userId: user.id, tokenHash: createHash("sha256").update(index ? tokenB : tokenA).digest("hex"), expiresAt: new Date(Date.now() + 60_000) })) });
  await prisma.authSession.create({ data: { userId: a.id, tokenHash: createHash("sha256").update(tokenASecondDevice).digest("hex"), expiresAt: new Date(Date.now() + 60_000) } });
  const req = (token: string, method: "GET" | "POST" | "PUT", url: string, payload?: unknown) => app.inject({ method, url, headers: { cookie: `swot_session=${token}` }, ...(payload === undefined ? {} : { payload: payload as string | object }) });
  t.after(async () => {
    await cleanupIndexTestUsers();
    await app.close();
    assert.deepEqual(await snapshotLegacy(), before, "legacy data/relationships changed in index integration tests");
  });

  const protectedPaths = ["/me", "/achievements", "/streak", "/productivity", "/timer/recommendation", "/distractions/analytics", "/analytics/insights", "/analytics/prediction", "/reports/study.pdf", "/calendar.ics"];
  for (const url of protectedPaths) {
    const response = await app.inject({ method: "GET", url });
    assert.equal(response.statusCode, 401, `unauthenticated index endpoint ${url}`);
  }
  assert.equal((await app.inject({ method: "PUT", url: "/me/preferences", payload: {} })).statusCode, 401);
  assert.equal((await app.inject({ method: "GET", url: "/health" })).statusCode, 200);

  const courseResponse = await req(tokenA, "POST", "/courses", { name: marker + " export course", userId: b.id });
  assert.equal(courseResponse.statusCode, 200, courseResponse.body);
  const courseId = (courseResponse.json() as { id: string }).id;
  const startTime = new Date(Date.now() - 45 * 60_000).toISOString();
  const sessionResponse = await req(tokenA, "POST", "/sessions", { courseId, startTime, endTime: new Date(Date.now() - 10 * 60_000).toISOString(), note: marker + " private session", userId: b.id });
  assert.equal(sessionResponse.statusCode, 200, sessionResponse.body);

  const preferences = {
    settings: { cutoffTime: "22:00", soundsEnabled: false, shortSessionMinutes: 25, longSessionMinutes: 50, breakSessionMinutes: 5, adaptiveEnabled: false },
    targets: Array.from({ length: 7 }, (_, index) => ({ weekday: index + 1, targetMinutes: index === 0 ? 11 : 0 })),
    uiPreferences: { workspaceName: marker + " private", themePreset: "midnight", accentColor: "#2563eb" },
    userId: b.id,
  };
  const saveA = await req(tokenA, "PUT", "/me/preferences", preferences);
  assert.equal(saveA.statusCode, 200, saveA.body);
  const meA = await req(tokenA, "GET", "/me");
  const meASecondDevice = await req(tokenASecondDevice, "GET", "/me");
  const meB = await req(tokenB, "GET", "/me");
  assert.equal(meA.statusCode, 200);
  assert.equal(meASecondDevice.statusCode, 200);
  assert.equal(meB.statusCode, 200);
  assert.equal(meASecondDevice.json().uiPreferences?.themePreset, "midnight");
  assert.equal(meASecondDevice.json().uiPreferences?.accentColor, "#2563eb");
  assert.equal(meA.json().settings.userId, a.id);
  assert.notEqual(meB.json().settings?.cutoffTime, "22:00");
  assert.notEqual(meB.json().uiPreferences?.workspaceName, marker + " private");

  for (const url of ["/achievements", "/streak", "/productivity", "/timer/recommendation", "/distractions/analytics", "/analytics/insights", "/analytics/prediction"]) {
    const responseA = await req(tokenA, "GET", url);
    const responseB = await req(tokenB, "GET", url);
    assert.equal(responseA.statusCode, 200, `${url}: ${responseA.body}`);
    assert.equal(responseB.statusCode, 200, `${url}: ${responseB.body}`);
    assert.ok(!JSON.stringify(responseB.json()).includes(marker), `${url} leaked account A preferences`);
  }
  assert.notDeepEqual((await req(tokenA, "GET", "/productivity")).json(), (await req(tokenB, "GET", "/productivity")).json());
  const calendarA = await req(tokenA, "GET", "/calendar.ics");
  const calendarB = await req(tokenB, "GET", "/calendar.ics");
  assert.equal(calendarA.statusCode, 200);
  assert.equal(calendarB.statusCode, 200);
  assert.ok(calendarA.body.includes(marker + " export course"));
  assert.ok(!calendarB.body.includes(marker));
  const pdfA = await req(tokenA, "GET", "/reports/study.pdf");
  const pdfB = await req(tokenB, "GET", "/reports/study.pdf");
  assert.equal(pdfA.statusCode, 200);
  assert.equal(pdfB.statusCode, 200);
});

async function cleanupIndexTestUsers() {
  const users = await prisma.user.findMany({ where: { email: { startsWith: "index-isolation-" } }, select: { id: true } });
  for (const { id } of users) {
    await deleteRawUserRows([id]);
    await prisma.studySession.deleteMany({ where: { userId: id } });
    await prisma.gradeItem.deleteMany({ where: { userId: id } });
    await prisma.courseGradeTarget.deleteMany({ where: { userId: id } });
    await prisma.gradeCategory.deleteMany({ where: { userId: id } });
    await prisma.activity.deleteMany({ where: { userId: id } });
    await prisma.course.deleteMany({ where: { userId: id } });
    await prisma.dailyTarget.deleteMany({ where: { userId: id } });
    await prisma.settings.deleteMany({ where: { userId: id } });
    await prisma.user.delete({ where: { id } });
  }
}

