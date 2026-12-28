// Sets how often Claude Code asks for permission in this project, by updating
// .claude/settings.local.json (personal, not committed). Other settings are kept.
//
//   node scripts/claude-permissions.mjs          allow file edits, ask for some commands
//   node scripts/claude-permissions.mjs reset    remove the setting again
//
// Claude Code ignores "bypassPermissions" in this file, so it is not offered here.
// For that, pick the mode in the desktop app, which remembers it per folder.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const MODES = ["acceptEdits", "reset"];

const mode = process.argv[2] ?? "acceptEdits";
if (mode === "bypassPermissions") {
  console.error(
    "Claude Code ignores bypassPermissions in this file. Pick it in the desktop app's mode menu instead.",
  );
  process.exit(1);
}
if (!MODES.includes(mode)) {
  console.error(`Unknown mode "${mode}". Use one of: ${MODES.join(", ")}`);
  process.exit(1);
}

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const file = join(root, ".claude", "settings.local.json");

const isObject = (value) =>
  typeof value === "object" && value !== null && !Array.isArray(value);

let settings = {};
if (existsSync(file)) {
  try {
    settings = JSON.parse(readFileSync(file, "utf8"));
  } catch {
    console.error(`${file} is not valid JSON. Fix it first; nothing was changed.`);
    process.exit(1);
  }
}
if (!isObject(settings) || !isObject(settings.permissions ?? {})) {
  console.error(`${file} has an unexpected shape. Nothing was changed.`);
  process.exit(1);
}

const permissions = { ...settings.permissions };
if (mode === "reset") delete permissions.defaultMode;
else permissions.defaultMode = mode;

mkdirSync(dirname(file), { recursive: true });
writeFileSync(file, JSON.stringify({ ...settings, permissions }, null, 2) + "\n");

console.log(
  mode === "reset"
    ? "Removed the default permission mode for this project."
    : `Default permission mode for this project is now "${mode}".`,
);
console.log("Start a new Claude session for it to take effect.");
