import test from "node:test";
import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import Fastify from "fastify";
import cookie from "@fastify/cookie";
import multipart from "@fastify/multipart";
import { prisma } from "../db.js";
import { routes } from "../routes.js";
import { registerAuthenticationGuard } from "../request-identity.js";
import { deleteRawUserRows, snapshotLegacy } from "./legacy-snapshot.js";

test("two-account isolation for Prisma courses, raw tasks/subtasks, and unauthenticated routes", async (t) => {
  const marker = `isolation-${Date.now()}-${randomBytes(3).toString("hex")}`;
  const emailA = `${marker}-a@example.test`;
  const emailB = `${marker}-b@example.test`;
  const app = Fastify();
  await app.register(cookie);
  await app.register(multipart);
  registerAuthenticationGuard(app);
  await app.register(routes);
  await app.ready();

  let userA: { id: string } | undefined;
  let userB: { id: string } | undefined;
  let tokenA = "";
  let tokenB = "";
  const legacySnapshot = await snapshotLegacy();
  t.after(async () => {
    for (const user of await prisma.user.findMany({ where: { email: { startsWith: "isolation-" } }, select: { id: true } })) {
      const id = user.id;
      await deleteRawUserRows([id]);
      await prisma.$executeRaw`DELETE FROM reminders WHERE user_id = ${id}`;
      await prisma.$executeRaw`DELETE FROM task_subtasks WHERE user_id = ${id}`;
      await prisma.$executeRaw`DELETE FROM tasks WHERE user_id = ${id}`;
      await prisma.$executeRaw`DELETE FROM schedule_blocks WHERE user_id = ${id}`;
      await prisma.$executeRaw`DELETE FROM planned_study_blocks WHERE user_id = ${id}`;
      await prisma.$executeRaw`DELETE FROM grade_items WHERE user_id = ${id}`;
      await prisma.$executeRaw`DELETE FROM grade_categories WHERE user_id = ${id}`;
      await prisma.$executeRaw`DELETE FROM terms WHERE user_id = ${id}`;
      await prisma.studySession.deleteMany({ where: { userId: user.id } });
      await prisma.gradeItem.deleteMany({ where: { userId: user.id } });
      await prisma.courseGradeTarget.deleteMany({ where: { userId: user.id } });
      await prisma.gradeCategory.deleteMany({ where: { userId: user.id } });
      await prisma.activity.deleteMany({ where: { userId: user.id } });
      await prisma.course.deleteMany({ where: { userId: user.id } });
      await prisma.dailyTarget.deleteMany({ where: { userId: id } });
      await prisma.settings.deleteMany({ where: { userId: id } });
      await prisma.user.delete({ where: { id } });
    }
    if (userA || userB) {
      for (const id of [userA?.id, userB?.id].filter(Boolean) as string[]) {
        await prisma.$executeRaw`DELETE FROM task_subtasks WHERE user_id = ${id}`;
        await prisma.$executeRaw`DELETE FROM tasks WHERE user_id = ${id}`;
      }
    }
    await app.close();
    assert.deepEqual(await snapshotLegacy(), legacySnapshot, "legacy swot-user data changed during isolation test");
  });

  userA = await prisma.user.create({ data: { email: emailA, name: "Isolation A" } });
  userB = await prisma.user.create({ data: { email: emailB, name: "Isolation B" } });
  tokenA = randomBytes(32).toString("base64url");
  tokenB = randomBytes(32).toString("base64url");
  await prisma.authSession.createMany({ data: [userA, userB].map((user, index) => ({ userId: user.id, tokenHash: createHash("sha256").update(index ? tokenB : tokenA).digest("hex"), expiresAt: new Date(Date.now() + 60_000) })) });

  const routeSource = await readFile(fileURLToPath(new URL("../routes.ts", import.meta.url)), "utf8");
  const registered = [...routeSource.matchAll(/app\.(get|post|put|patch|delete)\("([^"]+)"/g)];
  assert.ok(registered.length > 40, "route inventory should cover all application handlers");
  for (const [, method, registeredPath] of registered) {
    const url = registeredPath!.replace(/:[A-Za-z0-9_]+/g, "1");
    const methodName = method!.toUpperCase() as "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
    const response = await app.inject({ method: methodName, url });
    assert.equal(response.statusCode, 401, `expected unauthenticated ${method!.toUpperCase()} ${url} to be rejected`);
  }

  const courseAResponse = await app.inject({ method: "POST", url: "/courses", headers: { cookie: `swot_session=${tokenA}` }, payload: { name: marker + " course A", userId: userB.id } });
  const courseBResponse = await app.inject({ method: "POST", url: "/courses", headers: { cookie: `swot_session=${tokenB}` }, payload: { name: marker + " course B", userId: userA.id } });
  assert.equal(courseAResponse.statusCode, 200);
  assert.equal(courseBResponse.statusCode, 200);
  const courseA = courseAResponse.json() as { id: string; userId: string };
  const courseB = courseBResponse.json() as { id: string; userId: string };
  assert.equal(courseA.userId, userA.id);
  assert.equal(courseB.userId, userB.id);

  const auth = (token: string) => ({ cookie: `swot_session=${token}` });
  const request = (token: string, method: "GET" | "POST" | "PUT" | "DELETE", url: string, payload?: unknown) => app.inject({ method, url, headers: auth(token), ...(payload === undefined ? {} : { payload: payload as string | object }) });

  const listB = await app.inject({ method: "GET", url: "/courses?userId=" + userA.id, headers: { cookie: `swot_session=${tokenB}` } });
  assert.equal(listB.statusCode, 200);
  assert.deepEqual((listB.json() as Array<{ id: string }>).map((row) => row.id), [courseB.id]);

  const taskResponse = await app.inject({ method: "POST", url: "/organization/tasks", headers: { cookie: `swot_session=${tokenA}` }, payload: { title: marker + " task", courseId: courseA.id, subtasks: [{ title: "private child" }], userId: userB.id } });
  assert.equal(taskResponse.statusCode, 200, taskResponse.body);
  const taskRows = await prisma.$queryRaw<Array<{ id: number }>>`SELECT id FROM tasks WHERE user_id = ${userA.id} AND title = ${marker + " task"}`;
  assert.equal(taskRows.length, 1);
  const childRows = await prisma.$queryRaw<Array<{ id: number }>>`SELECT id FROM task_subtasks WHERE user_id = ${userA.id} AND task_id = ${taskRows[0]!.id}`;
  assert.equal(childRows.length, 1);

  await prisma.$executeRaw`INSERT INTO tasks (user_id, title, kind, status, progress, priority, spent_minutes) VALUES (${userB.id}, ${marker + " foreign parent"}, 'task', 'todo', 0, 'medium', 0)`;
  const foreignTask = await prisma.$queryRaw<Array<{ id: number }>>`SELECT id FROM tasks WHERE user_id = ${userB.id} AND title = ${marker + " foreign parent"}`;
  const foreignChildResponse = await app.inject({ method: "POST", url: `/organization/tasks/${foreignTask[0]!.id}/subtasks`, headers: { cookie: `swot_session=${tokenB}` }, payload: { title: "foreign child" } });
  assert.equal(foreignChildResponse.statusCode, 200, foreignChildResponse.body);
  const foreignChildId = (foreignChildResponse.json() as { id: string }).id;
  const foreignTaskSession = await app.inject({ method: "POST", url: "/sessions", headers: { cookie: `swot_session=${tokenA}` }, payload: { courseId: courseA.id, taskId: String(foreignTask[0]!.id), startTime: new Date().toISOString(), endTime: new Date(Date.now() + 60_000).toISOString() } });
  assert.equal(foreignTaskSession.statusCode, 404);
  const forgedChild = await app.inject({ method: "POST", url: `/organization/tasks/${foreignTask[0]!.id}/subtasks`, headers: { cookie: `swot_session=${tokenA}` }, payload: { title: "cross-owner child" } });
  assert.notEqual(forgedChild.statusCode, 200);

  const beforeA = await prisma.course.findUniqueOrThrow({ where: { id: courseA.id } });
  const crossUpdate = await app.inject({ method: "PUT", url: `/courses/${courseA.id}`, headers: { cookie: `swot_session=${tokenB}` }, payload: { name: "hijacked" } });
  assert.notEqual(crossUpdate.statusCode, 200);
  const crossDelete = await app.inject({ method: "DELETE", url: `/courses/${courseA.id}`, headers: { cookie: `swot_session=${tokenB}` } });
  assert.notEqual(crossDelete.statusCode, 200);
  assert.deepEqual(await prisma.course.findUniqueOrThrow({ where: { id: courseA.id } }), beforeA);

  const invalidActivityLink = await app.inject({ method: "POST", url: "/activities", headers: { cookie: `swot_session=${tokenB}` }, payload: { courseId: courseA.id, name: marker + " cross activity" } });
  assert.equal(invalidActivityLink.statusCode, 404);
  const celebration = await request(tokenA, "POST", "/celebrations/record", { courseId: courseA.id, score: 95, type: "courseAverage", userId: userB.id });
  assert.equal(celebration.statusCode, 200, celebration.body);
  assert.equal((await request(tokenB, "POST", "/celebrations/record", { courseId: courseA.id, score: 99, type: "manual" })).statusCode, 404);
  assert.ok((await request(tokenA, "GET", "/celebrations/state")).body.includes(courseA.id));
  assert.ok(!(await request(tokenB, "GET", "/celebrations/state")).body.includes(courseA.id));

  // SQL-backed terms, grade categories, and grade records: successful owner operations,
  // forged ownership fields, and denied cross-account update/delete attempts.
  const termPayload = { schoolYear: marker, name: "term", userId: userB.id };
  const termResponse = await request(tokenA, "POST", "/terms", termPayload);
  assert.equal(termResponse.statusCode, 200, termResponse.body);
  const termA = termResponse.json() as { id: string; userId: string };
  assert.equal(termA.userId, userA.id);
  assert.ok(!(await request(tokenB, "GET", "/terms")).body.includes(termA.id));
  const foreignTermRead = await request(tokenB, "GET", `/grades?termId=${termA.id}&userId=${userA.id}`);
  assert.equal(foreignTermRead.statusCode, 200);
  assert.equal(foreignTermRead.json().length, 0);
  assert.notEqual((await request(tokenB, "PUT", `/terms/${termA.id}`, { name: "hijack", userId: userA.id })).statusCode, 200);
  const termRows = await prisma.$queryRaw<Array<{ name: string }>>`SELECT name FROM terms WHERE id=${Number(termA.id)} AND user_id=${userA.id}`;
  assert.equal(termRows[0]?.name, "term");
  assert.notEqual((await request(tokenB, "DELETE", `/terms/${termA.id}`)).statusCode, 200);

  const categoryResponse = await request(tokenA, "POST", "/grade-categories", { courseId: courseA.id, name: marker + " category", weight: 25, userId: userB.id });
  assert.equal(categoryResponse.statusCode, 200, categoryResponse.body);
  const categoryA = categoryResponse.json() as { id: string };
  assert.equal((await request(tokenB, "GET", `/grade-categories?courseId=${courseA.id}`)).statusCode, 404);
  const foreignCategory = await request(tokenB, "PUT", `/grade-categories/${categoryA.id}`, { name: "hijack" });
  assert.notEqual(foreignCategory.statusCode, 200);
  assert.notEqual((await request(tokenB, "DELETE", `/grade-categories/${categoryA.id}`)).statusCode, 200);
  const gradeResponse = await request(tokenA, "POST", "/grades", { termId: termA.id, courseId: courseA.id, categoryId: categoryA.id, scale: "percentage", gradeValue: 91, gradedOn: new Date().toISOString(), userId: userB.id });
  assert.equal(gradeResponse.statusCode, 200, gradeResponse.body);
  const grade = gradeResponse.json() as { id: string; userId?: string };
  assert.notEqual((await request(tokenB, "PUT", `/grades/${grade.id}`, { gradeValue: 1 })).statusCode, 200);
  assert.notEqual((await request(tokenB, "DELETE", `/grades/${grade.id}`)).statusCode, 200);
  const gradeRows = await prisma.$queryRaw<Array<{ count: bigint }>>`SELECT count(*) FROM grade_items WHERE id=${Number(grade.id)} AND user_id=${userA.id}`;
  assert.equal(gradeRows[0]?.count, 1n);
  const bulkResponse = await request(tokenA, "POST", "/grades/bulk", { termId: termA.id, scale: "percentage", gradedOn: new Date().toISOString(), items: [{ courseId: courseA.id, categoryId: categoryA.id, gradeValue: 87 }], userId: userB.id });
  assert.equal(bulkResponse.statusCode, 200, bulkResponse.body);
  assert.equal((bulkResponse.json() as { count: number }).count, 1);
  const targetResponse = await request(tokenA, "PUT", `/grades/targets/${courseA.id}`, { scale: "percentage", targetValue: 90, userId: userB.id });
  assert.equal(targetResponse.statusCode, 200, targetResponse.body);
  const targetRows = await prisma.$queryRaw<Array<{ user_id: string }>>`SELECT user_id FROM course_grade_targets WHERE course_id=${courseA.id}`;
  assert.deepEqual(targetRows.map(({ user_id }) => user_id), [userA.id]);

  const isoStart = new Date(Date.now() + 60_000).toISOString();
  const isoEnd = new Date(Date.now() + 3_600_000).toISOString();
  const plannerResponse = await request(tokenA, "POST", "/planner/blocks", { courseId: courseA.id, startTime: isoStart, endTime: isoEnd, note: marker + " planned", userId: userB.id });
  assert.equal(plannerResponse.statusCode, 200, plannerResponse.body);
  const plannerId = (plannerResponse.json() as { id: string }).id;
  assert.ok(!(await request(tokenB, "GET", "/planner/blocks")).body.includes(plannerId));
  assert.equal(await ownedRawCount("planned_study_blocks", plannerId, userA.id), 1n);
  await request(tokenB, "DELETE", `/planner/blocks/${plannerId}`);
  assert.equal(await ownedRawCount("planned_study_blocks", plannerId, userA.id), 1n);
  const scheduleResponse = await request(tokenA, "POST", "/organization/schedule-blocks", { title: marker + " schedule", courseId: courseA.id, dayOfWeek: 1, startTime: "10:00", endTime: "11:00", userId: userB.id });
  assert.equal(scheduleResponse.statusCode, 200, scheduleResponse.body);
  const scheduleId = (scheduleResponse.json() as { id: string }).id;
  assert.ok(!(await request(tokenB, "GET", "/organization/schedule-blocks")).body.includes(scheduleId));
  const foreignScheduleUpdate = await request(tokenB, "PUT", `/organization/schedule-blocks/${scheduleId}`, { title: "hijack" });
  assert.notEqual(foreignScheduleUpdate.statusCode, 200);
  await request(tokenB, "DELETE", `/organization/schedule-blocks/${scheduleId}`);
  assert.equal(await ownedRawCount("schedule_blocks", scheduleId, userA.id), 1n);

  const reminderResponse = await request(tokenA, "POST", "/organization/reminders", { title: marker + " reminder", remindAt: isoStart, scheduleBlockId: scheduleId, userId: userB.id });
  assert.equal(reminderResponse.statusCode, 200, reminderResponse.body);
  const reminderId = (reminderResponse.json() as { id: string }).id;
  assert.ok(!(await request(tokenB, "GET", "/organization/reminders")).body.includes(reminderId));
  assert.notEqual((await request(tokenB, "PUT", `/organization/reminders/${reminderId}`, { title: "hijack" })).statusCode, 200);
  await request(tokenB, "DELETE", `/organization/reminders/${reminderId}`);
  assert.equal(await ownedRawCount("reminders", reminderId, userA.id), 1n);
  const foreignBlockReminder = await request(tokenB, "POST", "/organization/reminders", { title: marker + " invalid reminder", remindAt: isoStart, scheduleBlockId: scheduleId });
  assert.equal(foreignBlockReminder.statusCode, 404);

  const sessionResponse = await request(tokenA, "POST", "/sessions", { courseId: courseA.id, startTime: isoStart, endTime: isoEnd, userId: userB.id });
  assert.equal(sessionResponse.statusCode, 200, sessionResponse.body);
  const sessionA = sessionResponse.json() as { id: string; userId: string };
  assert.equal(sessionA.userId, userA.id);
  assert.ok(!(await request(tokenB, "GET", "/sessions")).body.includes(sessionA.id));
  assert.notEqual((await request(tokenB, "PUT", `/sessions/${sessionA.id}`, { courseId: courseB.id, startTime: isoStart, endTime: isoEnd })).statusCode, 200);
  assert.notEqual((await request(tokenB, "POST", `/sessions/${sessionA.id}/distractions`, { type: "phone", minutesLost: 2 })).statusCode, 200);

  // Forged IDs on raw SQL write paths are ignored; attempted cross-owner-linked writes are rejected.
  const forgedTask = await request(tokenA, "POST", "/organization/tasks", { title: marker + " forged task", userId: userB.id, courseId: courseB.id });
  assert.equal(forgedTask.statusCode, 404);
  const forgedTaskOwner = await request(tokenA, "POST", "/organization/tasks", { title: marker + " own task forged owner", userId: userB.id });
  assert.equal(forgedTaskOwner.statusCode, 200);
  const forgedTaskId = (forgedTaskOwner.json() as { id: string }).id;
  assert.equal((await prisma.$queryRaw<Array<{ user_id: string }>>`SELECT user_id FROM tasks WHERE id=${Number(forgedTaskId)}`)[0]?.user_id, userA.id);
  const scheduleRows = await prisma.$queryRaw<Array<{ user_id: string }>>`SELECT user_id FROM schedule_blocks WHERE id=${Number(scheduleId)}`;
  assert.equal(scheduleRows[0]?.user_id, userA.id);
  const reminderRows = await prisma.$queryRaw<Array<{ user_id: string; schedule_block_id: number }>>`SELECT user_id, schedule_block_id FROM reminders WHERE id=${Number(reminderId)}`;
  assert.equal(reminderRows[0]?.user_id, userA.id);
  assert.equal(Number(reminderRows[0]?.schedule_block_id), Number(scheduleId));
  assert.notEqual((await request(tokenB, "PUT", `/organization/tasks/${forgedTaskId}`, { title: "hijack" })).statusCode, 200);
  assert.equal((await request(tokenA, "PUT", `/organization/tasks/${forgedTaskId}`, { courseId: courseB.id })).statusCode, 404);
  await request(tokenB, "DELETE", `/organization/tasks/${forgedTaskId}`);
  assert.equal(await ownedRawCount("tasks", forgedTaskId, userA.id), 1n);
  await request(tokenA, "PUT", `/organization/tasks/${foreignTask[0]!.id}/subtasks/${foreignChildId}`, { title: "hijack" });
  await request(tokenA, "DELETE", `/organization/tasks/${foreignTask[0]!.id}/subtasks/${foreignChildId}`);
  const childUntouched = await prisma.$queryRaw<Array<{ title: string }>>`SELECT title FROM task_subtasks WHERE id=${Number(foreignChildId)} AND task_id=${foreignTask[0]!.id} AND user_id=${userB.id}`;
  assert.equal(childUntouched[0]?.title, "foreign child");

  // Same-account update/delete controls remain functional, and userId spoofing cannot change scope.
  assert.equal((await request(tokenA, "PUT", `/organization/tasks/${forgedTaskId}`, { title: marker + " updated", userId: userB.id })).statusCode, 200);
  assert.equal((await request(tokenA, "DELETE", `/organization/tasks/${forgedTaskId}`)).statusCode, 200);
});

async function ownedRawCount(table: "schedule_blocks" | "reminders" | "tasks" | "planned_study_blocks", id: string, userId: string) {
  const rows = await prisma.$queryRawUnsafe<Array<{ count: bigint }>>(`SELECT count(*) FROM ${table} WHERE id=$1 AND user_id=$2`, Number(id), userId);
  return rows[0]?.count ?? 0n;
}
