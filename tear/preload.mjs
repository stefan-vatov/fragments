// Bun preload for the tear model tests (bunfig.toml). The `obsidian` module only
// exists inside the desktop app; like the Vitest suites, the tests load the
// runtime stand-in in tests/obsidian-stub.ts in its place.
import * as stub from "../tests/obsidian-stub.ts";

// The library schedules through window.setTimeout, as Obsidian plugins do; Bun
// has the same timers on globalThis.
globalThis.window ??= globalThis;

Bun.plugin({
  name: "obsidian-stub",
  setup(build) {
    build.module("obsidian", () => ({ exports: stub, loader: "object" }));
  },
});
