import "dotenv/config";

const rawUrl = process.env.DATABASE_URL;
if (!rawUrl) {
  console.error("Refusing to start API: DATABASE_URL is missing from apps/api/.env.local.");
  process.exit(1);
}

let databaseUrl;
try {
  databaseUrl = new URL(rawUrl);
} catch {
  console.error("Refusing to start API: DATABASE_URL is invalid.");
  process.exit(1);
}

if (!["localhost", "127.0.0.1", "::1"].includes(databaseUrl.hostname)) {
  console.error("Refusing to start API: development DATABASE_URL must use localhost or 127.0.0.1.");
  process.exit(1);
}

if (decodeURIComponent(databaseUrl.pathname.slice(1)) !== "swot_dev") {
  console.error("Refusing to start API: local development must use the swot_dev database.");
  process.exit(1);
}
