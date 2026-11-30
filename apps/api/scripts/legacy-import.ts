import dotenv from "dotenv";

dotenv.config({ path: process.env.DOTENV_CONFIG_PATH ?? ".env.local" });

const targetEmail = process.argv.find((argument) => argument.startsWith("--target-email="))?.slice("--target-email=".length)
  ?? process.argv[process.argv.indexOf("--target-email") + 1];
const apply = process.argv.includes("--apply");

if (!targetEmail) {
  console.error("Usage: pnpm --filter api legacy-import --target-email someone@example.com [--apply]");
  process.exit(1);
}

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error("DATABASE_URL is required.");
const databaseHost = new URL(databaseUrl).hostname;
if (databaseHost !== "localhost" && databaseHost !== "127.0.0.1") {
  throw new Error("Refusing legacy import: DATABASE_URL must point to localhost or 127.0.0.1.");
}

const [{ prisma }, { ensureLegacyImportTable, mergeLegacyData, LEGACY_USER_ID }] = await Promise.all([
  import("../src/db.js"),
  import("../src/legacy-import.js"),
]);

await ensureLegacyImportTable();
const target = await prisma.user.findUnique({ where: { email: targetEmail.trim().toLowerCase() }, select: { id: true, email: true, name: true } });
if (!target) throw new Error("No local account was found for that email.");

const source = await prisma.user.findUnique({ where: { id: LEGACY_USER_ID }, select: { id: true, name: true } });
if (!source) throw new Error("The legacy swot-user record does not exist.");

const sourceCourses = await prisma.course.count({ where: { userId: source.id } });
const sourceSessions = await prisma.studySession.count({ where: { userId: source.id } });
const targetCourses = await prisma.course.count({ where: { userId: target.id } });
const targetSessions = await prisma.studySession.count({ where: { userId: target.id } });

console.log(JSON.stringify({
  mode: apply ? "apply" : "dry-run",
  source: { id: source.id, name: source.name, courses: sourceCourses, sessions: sourceSessions },
  target: { id: target.id, email: target.email, name: target.name, courses: targetCourses, sessions: targetSessions },
}, null, 2));

if (!apply) {
  console.log("Dry run only. Add --apply to perform the transactional transfer.");
} else {
  const result = await mergeLegacyData(source.id, target.id);
  console.log(JSON.stringify(result, null, 2));
}

await prisma.$disconnect();
