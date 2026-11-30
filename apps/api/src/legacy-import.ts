import { prisma } from "./db.js";

export const LEGACY_USER_ID = "swot-user";

type OwnedTable = { table: string; column: "userId" | "user_id" };

// Keep this allowlist explicit. It covers the Prisma-owned tables and every
// runtime-created table that stores a user_id.
const OWNED_TABLES: OwnedTable[] = [
  { table: "Activity", column: "userId" },
  { table: "Course", column: "userId" },
  { table: "CourseGradeTarget", column: "userId" },
  { table: "DailyTarget", column: "userId" },
  { table: "GradeCategory", column: "userId" },
  { table: "GradeItem", column: "userId" },
  { table: "Reminder", column: "userId" },
  { table: "ScheduleBlock", column: "userId" },
  { table: "Settings", column: "userId" },
  { table: "StudySession", column: "userId" },
  { table: "Task", column: "userId" },
  { table: "Term", column: "userId" },
  { table: "course_grade_targets", column: "user_id" },
  { table: "earned_achievements", column: "user_id" },
  { table: "grade_categories", column: "user_id" },
  { table: "grade_items", column: "user_id" },
  { table: "planned_study_blocks", column: "user_id" },
  { table: "productivity_daily_stats", column: "user_id" },
  { table: "productivity_state", column: "user_id" },
  { table: "reminders", column: "user_id" },
  { table: "schedule_blocks", column: "user_id" },
  { table: "session_distractions", column: "user_id" },
  { table: "streak_daily_stats", column: "user_id" },
  { table: "streak_state", column: "user_id" },
  { table: "task_subtasks", column: "user_id" },
  { table: "tasks", column: "user_id" },
  { table: "terms", column: "user_id" },
  { table: "timer_adaptation_history", column: "user_id" },
  { table: "user_celebration_preferences", column: "user_id" },
  { table: "user_course_celebrations", column: "user_id" },
  { table: "user_grade_import_preferences", column: "user_id" },
  { table: "user_grade_risk_preferences", column: "user_id" },
  { table: "user_ui_preferences", column: "user_id" },
];

const RAW_OWNED_TABLES = OWNED_TABLES.filter(({ table }) => table[0] === table[0]?.toLowerCase());
const DERIVED_RUNTIME_TABLES = new Set([
  "earned_achievements",
  "productivity_daily_stats",
  "productivity_state",
  "streak_daily_stats",
  "streak_state",
  "timer_adaptation_history",
  "user_course_celebrations",
]);

function quoteIdentifier(value: string) {
  return `"${value.replaceAll('"', '""')}"`;
}

export async function ensureLegacyImportTable() {
  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS legacy_data_migrations (
      id BIGSERIAL PRIMARY KEY,
      source_user_id TEXT NOT NULL UNIQUE,
      target_user_id TEXT NOT NULL UNIQUE,
      status TEXT NOT NULL CHECK (status IN ('completed')),
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      completed_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
    )
  `);
}

async function countOwnedRows(sourceUserId: string) {
  const counts: Record<string, number> = {};
  for (const { table, column } of OWNED_TABLES) {
    const rows = await prisma.$queryRawUnsafe<Array<{ count: bigint }>>(
      `SELECT count(*) FROM ${quoteIdentifier(table)} WHERE ${quoteIdentifier(column)} = $1`,
      sourceUserId,
    );
    counts[table] = Number(rows[0]?.count ?? 0);
  }
  return counts;
}

export async function getLegacyImportStatus(targetUserId: string) {
  const source = await prisma.user.findUnique({ where: { id: LEGACY_USER_ID }, select: { id: true, name: true } });
  const migration = await prisma.$queryRaw<Array<{ target_user_id: string; completed_at: Date }>>`
    SELECT target_user_id, completed_at FROM legacy_data_migrations WHERE source_user_id = ${LEGACY_USER_ID} LIMIT 1
  `;
  const counts = source ? await countOwnedRows(LEGACY_USER_ID) : {};
  return {
    available: Boolean(source && !migration.length && Object.values(counts).some((count) => count > 0)),
    imported: migration.length > 0,
    importedInto: migration[0]?.target_user_id ?? null,
    completedAt: migration[0]?.completed_at?.toISOString() ?? null,
    sourceName: source?.name ?? null,
    counts,
  };
}

export async function importLegacyData(sourceUserId: string, targetUserId: string) {
  if (sourceUserId === targetUserId) throw new Error("The legacy and target accounts must be different.");
  return prisma.$transaction(async (tx) => {
    const [source, target] = await Promise.all([
      tx.user.findUnique({ where: { id: sourceUserId }, select: { id: true } }),
      tx.user.findUnique({ where: { id: targetUserId }, select: { id: true } }),
    ]);
    if (!source || !target) throw new Error("The source or target account was not found.");

    const existingMigration = await tx.$queryRaw<Array<{ id: number }>>`
      SELECT id FROM legacy_data_migrations WHERE source_user_id = ${sourceUserId} OR target_user_id = ${targetUserId} LIMIT 1
    `;
    if (existingMigration.length) throw new Error("Legacy data already imported.");

    const existingTargetRows = await Promise.all(OWNED_TABLES.map(async ({ table, column }) => {
      const rows = await tx.$queryRawUnsafe<Array<{ count: bigint }>>(
        `SELECT count(*) FROM ${quoteIdentifier(table)} WHERE ${quoteIdentifier(column)} = $1`,
        targetUserId,
      );
      return Number(rows[0]?.count ?? 0);
    }));
    if (existingTargetRows.some((count) => count > 0)) {
      throw new Error("The target account already contains application data.");
    }

    const inserted = await tx.$queryRaw<Array<{ id: number }>>`
      INSERT INTO legacy_data_migrations (source_user_id, target_user_id, status)
      VALUES (${sourceUserId}, ${targetUserId}, 'completed')
      ON CONFLICT DO NOTHING
      RETURNING id
    `;
    if (!inserted.length) throw new Error("Legacy data already imported.");

    const moved: Record<string, number> = {};
    for (const { table, column } of OWNED_TABLES) {
      const result = await tx.$executeRawUnsafe(
        `UPDATE ${quoteIdentifier(table)} SET ${quoteIdentifier(column)} = $1 WHERE ${quoteIdentifier(column)} = $2`,
        targetUserId,
        sourceUserId,
      );
      moved[table] = Number(result);
    }
    return { sourceUserId, targetUserId, moved };
  }, { timeout: 120_000 });
}

export async function mergeLegacyData(sourceUserId: string, targetUserId: string) {
  if (sourceUserId === targetUserId) throw new Error("The legacy and target accounts must be different.");
  return prisma.$transaction(async (tx) => {
    const [source, target] = await Promise.all([
      tx.user.findUnique({ where: { id: sourceUserId }, select: { id: true } }),
      tx.user.findUnique({ where: { id: targetUserId }, select: { id: true } }),
    ]);
    if (!source || !target) throw new Error("The source or target account was not found.");

    const existingMigration = await tx.$queryRaw<Array<{ id: number }>>`
      SELECT id FROM legacy_data_migrations WHERE source_user_id = ${sourceUserId} OR target_user_id = ${targetUserId} LIMIT 1
    `;
    if (existingMigration.length) throw new Error("Legacy data already imported.");

    const rawTargetCounts = await Promise.all(RAW_OWNED_TABLES.filter(({ table }) => !DERIVED_RUNTIME_TABLES.has(table)).map(async ({ table, column }) => {
      const rows = await tx.$queryRawUnsafe<Array<{ count: bigint }>>(
        `SELECT count(*) FROM ${quoteIdentifier(table)} WHERE ${quoteIdentifier(column)} = $1`,
        targetUserId,
      );
      return { table, count: Number(rows[0]?.count ?? 0) };
    }));
    const rawConflicts = rawTargetCounts.filter(({ count }) => count > 0);
    if (rawConflicts.length) {
      throw new Error(`The target account has existing runtime data: ${rawConflicts.map(({ table }) => table).join(", ")}.`);
    }

    const duplicateCourses = await tx.$queryRaw<Array<{ name: string }>>`
      SELECT source.name FROM "Course" source
      JOIN "Course" target ON target.name = source.name
      WHERE source."userId" = ${sourceUserId} AND target."userId" = ${targetUserId}
    `;
    if (duplicateCourses.length) {
      throw new Error(`The target account already has courses with these names: ${duplicateCourses.map(({ name }) => name).join(", ")}.`);
    }

    const inserted = await tx.$queryRaw<Array<{ id: number }>>`
      INSERT INTO legacy_data_migrations (source_user_id, target_user_id, status)
      VALUES (${sourceUserId}, ${targetUserId}, 'completed')
      ON CONFLICT DO NOTHING
      RETURNING id
    `;
    if (!inserted.length) throw new Error("Legacy data already imported.");

    const moved: Record<string, number> = {};
    const clearedDerived: Record<string, number> = {};
    for (const { table, column } of RAW_OWNED_TABLES.filter(({ table }) => DERIVED_RUNTIME_TABLES.has(table))) {
      const cleared = await tx.$executeRawUnsafe(
        `DELETE FROM ${quoteIdentifier(table)} WHERE ${quoteIdentifier(column)} = $1`,
        targetUserId,
      );
      clearedDerived[table] = Number(cleared);
    }
    for (const { table, column } of OWNED_TABLES) {
      const result = await tx.$executeRawUnsafe(
        `UPDATE ${quoteIdentifier(table)} SET ${quoteIdentifier(column)} = $1 WHERE ${quoteIdentifier(column)} = $2`,
        targetUserId,
        sourceUserId,
      );
      moved[table] = Number(result);
    }
    return { sourceUserId, targetUserId, moved, clearedDerived };
  }, { timeout: 120_000 });
}
