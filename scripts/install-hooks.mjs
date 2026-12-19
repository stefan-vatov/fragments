// Installs the prek git hooks (prek.toml) on `pnpm install`.
//
// CI skips this: the release job commits and pushes the version bump, and the
// hooks there would rerun checks the workflow has already run.
import { spawnSync } from "node:child_process";
import process from "node:process";

if (process.env.CI) {
  console.log("CI is set; skipping git hook installation.");
} else {
  const result = spawnSync(
    "prek",
    ["install", "--hook-type", "pre-commit", "--hook-type", "pre-push", "--overwrite"],
    { stdio: "inherit", shell: process.platform === "win32" },
  );
  process.exitCode = result.status ?? 1;
}
