import { prisma } from "../db.js";

export async function snapshotLegacy() {
  const columns = await prisma.$queryRaw<Array<{ table_name: string; column_name: string }>>`
    SELECT table_name, column_name FROM information_schema.columns
    WHERE table_schema='public' AND column_name IN ('userId','user_id')
    ORDER BY table_name, column_name`;
  const tables = [...new Set(columns.map((column) => column.table_name))];
  const counts: Record<string, string> = {};
  for (const table of tables) {
    const column = columns.find((entry) => entry.table_name === table && entry.column_name === "user_id")?.column_name ?? "userId";
    const rows = await prisma.$queryRawUnsafe<Array<{ count: bigint }>>(`SELECT count(*) FROM "${table.replaceAll('"', '""')}" WHERE "${column}" = $1`, "swot-user");
    counts[table] = String(rows[0]?.count ?? 0);
  }
  const fks = await prisma.$queryRaw<Array<{ constraint_name: string; child_table: string; child_column: string; parent_table: string; parent_column: string }>>`
    SELECT tc.constraint_name, tc.table_name AS child_table, kcu.column_name AS child_column,
           ccu.table_name AS parent_table, ccu.column_name AS parent_column
    FROM information_schema.table_constraints tc
    JOIN information_schema.key_column_usage kcu ON tc.constraint_name=kcu.constraint_name AND tc.constraint_schema=kcu.constraint_schema
    JOIN information_schema.constraint_column_usage ccu ON ccu.constraint_name=tc.constraint_name AND ccu.constraint_schema=tc.constraint_schema
    WHERE tc.constraint_type='FOREIGN KEY' AND tc.table_schema='public'
    ORDER BY tc.constraint_name, kcu.ordinal_position`;
  const grouped = new Map<string, typeof fks>();
  for (const fk of fks) {
    if (!tables.includes(fk.child_table) || !tables.includes(fk.parent_table)) continue;
    const rows = grouped.get(fk.constraint_name) ?? [];
    rows.push(fk);
    grouped.set(fk.constraint_name, rows);
  }
  const relationships: Record<string, string> = {};
  for (const [name, rows] of grouped) {
    const child = `"${rows[0]!.child_table.replaceAll('"', '""')}"`;
    const parent = `"${rows[0]!.parent_table.replaceAll('"', '""')}"`;
    const on = rows.map((row) => `c."${row.child_column.replaceAll('"', '""')}" = p."${row.parent_column.replaceAll('"', '""')}"`).join(" AND ");
    const childOwner = rows[0]!.child_table;
    const parentOwner = rows[0]!.parent_table;
    const childUserColumn = columns.find((entry) => entry.table_name === childOwner && entry.column_name === "user_id")?.column_name ?? "userId";
    const parentUserColumn = columns.find((entry) => entry.table_name === parentOwner && entry.column_name === "user_id")?.column_name ?? "userId";
    const qChildUser = `"${childUserColumn}"`;
    const qParentUser = `"${parentUserColumn}"`;
    const result = await prisma.$queryRawUnsafe<Array<{ count: bigint }>>(`SELECT count(*) FROM ${child} c JOIN ${parent} p ON ${on} WHERE c.${qChildUser}=$1 AND p.${qParentUser}=$1`, "swot-user");
    relationships[name] = String(result[0]?.count ?? 0);
  }
  return { counts, relationships };
}

export async function deleteRawUserRows(userIds: string[]) {
  const tables = await prisma.$queryRaw<Array<{ table_name: string }>>`
    SELECT DISTINCT table_name FROM information_schema.columns
    WHERE table_schema='public' AND column_name='user_id'`;
  let pending = tables.map(({ table_name }) => table_name);
  let lastError: unknown;
  while (pending.length) {
    let deletedSomething = false;
    const retry: string[] = [];
    for (const tableName of pending) {
      const table = `"${tableName.replaceAll('"', '""')}"`;
      try {
        for (const userId of userIds) await prisma.$executeRawUnsafe(`DELETE FROM ${table} WHERE user_id = $1`, userId);
        deletedSomething = true;
      } catch (error) {
        lastError = error;
        if ((error as { code?: string; meta?: { code?: string } }).code === "P2010" || (error as { meta?: { code?: string } }).meta?.code === "23503") {
          retry.push(tableName);
        } else throw error;
      }
    }
    if (!retry.length) break;
    if (!deletedSomething) throw new Error(`Could not clean test-owned raw rows: ${retry.join(", ")}; ${String(lastError)}`);
    pending = retry;
  }
}
