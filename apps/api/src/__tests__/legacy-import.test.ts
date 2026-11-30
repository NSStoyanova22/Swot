import test from "node:test";
import assert from "node:assert/strict";
import { prisma } from "../db.js";
import { importLegacyData, ensureLegacyImportTable } from "../legacy-import.js";

test("legacy import transfers owned rows once and preserves relationships", async (t) => {
  await ensureLegacyImportTable();
  const marker = `legacy-import-${Date.now()}`;
  const source = await prisma.user.create({ data: { email: `${marker}-source@example.test`, name: "Legacy source" } });
  const target = await prisma.user.create({ data: { email: `${marker}-target@example.test`, name: "New account" } });
  const course = await prisma.course.create({ data: { userId: source.id, name: marker } });
  await prisma.$executeRaw`INSERT INTO tasks (user_id, title, kind, status, progress, priority, spent_minutes, course_id) VALUES (${source.id}, ${marker}, 'task', 'todo', 0, 'medium', 0, ${course.id})`;
  const taskRows = await prisma.$queryRaw<Array<{ id: number }>>`SELECT id FROM tasks WHERE user_id=${source.id} AND title=${marker}`;
  const task = taskRows[0]!;
  await prisma.$executeRaw`INSERT INTO task_subtasks (user_id, task_id, title, done, sort_order) VALUES (${source.id}, ${task.id}, ${marker}, FALSE, 0)`;
  t.after(async () => {
    await prisma.$executeRaw`DELETE FROM task_subtasks WHERE user_id=${source.id}`;
    await prisma.$executeRaw`DELETE FROM task_subtasks WHERE user_id=${target.id}`;
    await prisma.$executeRaw`DELETE FROM tasks WHERE user_id=${source.id}`;
    await prisma.$executeRaw`DELETE FROM tasks WHERE user_id=${target.id}`;
    await prisma.course.deleteMany({ where: { userId: { in: [source.id, target.id] } } });
    await prisma.$executeRaw`DELETE FROM legacy_data_migrations WHERE source_user_id=${source.id} OR target_user_id=${target.id}`;
    await prisma.user.deleteMany({ where: { id: { in: [source.id, target.id] } } });
  });

  const result = await importLegacyData(source.id, target.id);
  assert.equal(result.moved.Course, 1);
  assert.equal(result.moved.tasks, 1);
  assert.equal(result.moved.task_subtasks, 1);
  assert.equal((await prisma.course.findUniqueOrThrow({ where: { id: course.id } })).userId, target.id);
  const movedTaskRows = await prisma.$queryRaw<Array<{ user_id: string }>>`SELECT user_id FROM tasks WHERE id=${task.id}`;
  const movedChildRows = await prisma.$queryRaw<Array<{ user_id: string }>>`SELECT user_id FROM task_subtasks WHERE task_id=${task.id}`;
  assert.equal(movedTaskRows[0]?.user_id, target.id);
  assert.equal(movedChildRows[0]?.user_id, target.id);
  await assert.rejects(() => importLegacyData(source.id, target.id), /already imported/);
});
