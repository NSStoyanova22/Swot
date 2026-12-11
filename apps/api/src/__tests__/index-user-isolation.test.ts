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

  const protectedPaths = ["/me", "/achievements", "/streak", "/productivity", "/timer/recommendation", "/distractions/analytics", "/analytics/insights", "/analytics/prediction", "/reports/study.pdf", "/me/calendar-feed", "/calendar.ics"];
  for (const url of protectedPaths) {
    const response = await app.inject({ method: "GET", url });
    assert.equal(response.statusCode, 401, `unauthenticated index endpoint ${url}`);
  }
  assert.equal((await app.inject({ method: "PUT", url: "/me/preferences", payload: {} })).statusCode, 401);
  assert.equal((await app.inject({ method: "POST", url: "/me/calendar-feed" })).statusCode, 401);
  assert.equal((await app.inject({ method: "GET", url: "/health" })).statusCode, 200);

  const courseResponse = await req(tokenA, "POST", "/courses", { name: marker + " export course", userId: b.id });
  assert.equal(courseResponse.statusCode, 200, courseResponse.body);
  const courseId = (courseResponse.json() as { id: string }).id;
  const startTime = new Date(Date.now() - 45 * 60_000).toISOString();
  const sessionResponse = await req(tokenA, "POST", "/sessions", { courseId, startTime, endTime: new Date(Date.now() - 10 * 60_000).toISOString(), note: marker + " private session", userId: b.id });
  assert.equal(sessionResponse.statusCode, 200, sessionResponse.body);
  const sessionId = (sessionResponse.json() as { id: string }).id;
  const plannedStart = new Date(Date.now() + 60 * 60_000);
  const plannedEnd = new Date(plannedStart.getTime() + 45 * 60_000);
  const plannedRows = await prisma.$queryRaw<Array<{ id: bigint }>>`
    INSERT INTO planned_study_blocks (user_id, course_id, activity_id, start_time, end_time, note)
    VALUES (${a.id}, ${courseId}, ${null}, ${plannedStart}, ${plannedEnd}, ${marker + " private planned block"})
    RETURNING id
  `;
  const plannedId = plannedRows[0]!.id.toString();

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
  assert.equal("passwordHash" in meA.json(), false, "/me must not expose passwordHash");
  assert.equal("email" in meA.json(), false, "/me must not expose account email");
  assert.notEqual(meB.json().settings?.cutoffTime, "22:00");
  assert.notEqual(meB.json().uiPreferences?.workspaceName, marker + " private");

  for (const url of ["/achievements", "/streak", "/productivity", "/timer/recommendation", "/distractions/analytics", "/analytics/insights", "/analytics/prediction"]) {
    const responseA = await req(tokenA, "GET", url);
    const responseB = await req(tokenB, "GET", url);
    assert.equal(responseA.statusCode, 200, `${url}: ${responseA.body}`);
    assert.equal(responseB.statusCode, 200, `${url}: ${responseB.body}`);
    assert.ok(!JSON.stringify(responseB.json()).includes(marker), `${url} leaked account A preferences`);
    assert.equal(JSON.stringify(responseA.json()).includes("passwordHash"), false, `${url} exposed passwordHash`);
  }
  assert.notDeepEqual((await req(tokenA, "GET", "/productivity")).json(), (await req(tokenB, "GET", "/productivity")).json());
  assert.equal((await req(tokenA, "GET", "/calendar.ics")).statusCode, 401, "session cookies must not authorize calendar feeds");
  const generatedA = await req(tokenA, "POST", "/me/calendar-feed");
  const generatedB = await req(tokenB, "POST", "/me/calendar-feed");
  assert.equal(generatedA.statusCode, 201, generatedA.body);
  assert.equal(generatedB.statusCode, 201, generatedB.body);
  const calendarTokenA = generatedA.json<{ token: string }>().token;
  const calendarTokenB = generatedB.json<{ token: string }>().token;
  assert.ok(calendarTokenA.length >= 40);
  assert.notEqual(calendarTokenA, tokenA, "calendar feed credentials must be distinct from login session tokens");
  const savedFeedToken = await prisma.calendarFeedToken.findUniqueOrThrow({ where: { userId: a.id } });
  assert.equal(savedFeedToken.tokenHash, createHash("sha256").update(calendarTokenA).digest("hex"));
  assert.notEqual(savedFeedToken.tokenHash, calendarTokenA);
  const calendarA = await app.inject({ method: "GET", url: `/calendar.ics?token=${encodeURIComponent(calendarTokenA)}` });
  const calendarB = await app.inject({ method: "GET", url: `/calendar.ics?token=${encodeURIComponent(calendarTokenB)}` });
  const invalidCalendar = await app.inject({ method: "GET", url: "/calendar.ics?token=invalid" });
  assert.equal(calendarA.statusCode, 200);
  assert.equal(calendarA.headers["content-type"], "text/calendar; charset=utf-8");
  assert.equal(calendarB.statusCode, 200);
  assert.equal(invalidCalendar.statusCode, 401);
  assert.ok(calendarA.body.includes(marker + " export course"));
  assert.ok(calendarA.body.includes(marker + " private session"));
  assert.ok(calendarA.body.includes(marker + " private planned block"));
  assert.ok(calendarA.body.includes(`UID:session-${sessionId}@swot.calendar`));
  assert.ok(calendarA.body.includes(`UID:planned-${plannedId}@swot.calendar`));
  const repeatedCalendarA = await app.inject({ method: "GET", url: `/calendar.ics?token=${encodeURIComponent(calendarTokenA)}` });
  assert.ok(repeatedCalendarA.body.includes(`UID:session-${sessionId}@swot.calendar`));
  assert.ok(repeatedCalendarA.body.includes(`UID:planned-${plannedId}@swot.calendar`));
  assert.ok(!calendarB.body.includes(marker));
  assert.ok(calendarB.body.includes("BEGIN:VCALENDAR"));
  assert.ok(calendarB.body.includes("END:VCALENDAR"));
  assert.equal(calendarB.body.includes("BEGIN:VEVENT"), false, "empty calendar must remain a valid empty ICS feed");
  const regeneratedA = await req(tokenA, "POST", "/me/calendar-feed");
  assert.equal(regeneratedA.statusCode, 201);
  const replacementTokenA = regeneratedA.json<{ token: string }>().token;
  assert.equal((await app.inject({ method: "GET", url: `/calendar.ics?token=${encodeURIComponent(calendarTokenA)}` })).statusCode, 401);
  assert.equal((await app.inject({ method: "GET", url: `/calendar.ics?token=${encodeURIComponent(replacementTokenA)}` })).statusCode, 200);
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

