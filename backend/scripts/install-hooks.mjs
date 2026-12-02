// Point git at the repo's shared hooks (.githooks). Silent no-op outside a git checkout (e.g. Docker).
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const repo = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
if (existsSync(join(repo, ".git")) && existsSync(join(repo, ".githooks"))) {
  spawnSync("git", ["config", "core.hooksPath", ".githooks"], { cwd: repo, stdio: "ignore" });
}
