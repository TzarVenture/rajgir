// Schema workflow helper (no shadow database needed, so it works with Supabase).
//
//   npm run db:migration -- add_something   write prisma/migrations/<timestamp>_add_something/migration.sql
//   npm run db:check                        report drift between the database and schema.prisma (read-only)
//
// It only READS the database. Applying migrations is done by `prisma migrate deploy`, which runs
// automatically on `npm run start:dev` and when the container starts.
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const schema = join(root, "prisma", "schema.prisma");

/** DIRECT_URL from the environment, else from backend/.env. Never printed. */
function directUrl() {
  if (process.env.DIRECT_URL) return process.env.DIRECT_URL;
  const envFile = join(root, ".env");
  if (existsSync(envFile)) {
    const line = readFileSync(envFile, "utf8").split(/\r?\n/).find((l) => l.startsWith("DIRECT_URL="));
    if (line) return line.slice("DIRECT_URL=".length).trim().replace(/^["']|["']$/g, "");
  }
  console.error("DIRECT_URL is not set (environment or backend/.env).");
  process.exit(1);
}

function diff(extra) {
  const r = spawnSync(
    "npx",
    ["prisma", "migrate", "diff", "--from-url", directUrl(), "--to-schema-datamodel", schema, ...extra],
    { cwd: root, encoding: "utf8", shell: process.platform === "win32" },
  );
  return r;
}

const [arg] = process.argv.slice(2);

if (arg === "--check") {
  const r = diff(["--exit-code"]);
  process.stdout.write(r.stdout ?? "");
  if (r.status === 0) process.exit(0);
  if (r.status === 2) {
    console.error("The database differs from schema.prisma. Run: npm run db:migration -- <name>");
    process.exit(2);
  }
  process.stderr.write(r.stderr ?? "");
  process.exit(r.status ?? 1);
}

const name = (arg ?? "").toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");
if (!name) {
  console.error("Give the change a name, e.g.: npm run db:migration -- add_support_columns");
  process.exit(1);
}

const r = diff(["--script"]);
if (r.status !== 0) {
  process.stderr.write(r.stderr ?? "");
  process.exit(r.status ?? 1);
}
const sql = r.stdout ?? "";
if (/This is an empty migration/i.test(sql) || !sql.trim()) {
  console.log("Nothing to migrate: the database already matches schema.prisma.");
  process.exit(0);
}

const stamp = new Date().toISOString().replace(/\D/g, "").slice(0, 14);
const dir = join(root, "prisma", "migrations", `${stamp}_${name}`);
mkdirSync(dir, { recursive: true });
writeFileSync(join(dir, "migration.sql"), sql);
console.log(`Created ${dir}\nReview the SQL, then commit it. It is applied automatically on the next start/deploy.`);
