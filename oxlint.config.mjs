import theThracian from "@thethracian/oxlint-config";

const config = theThracian({ typeAware: true, effect: true });

// canon/standards.md: the pure logic modules touch no DOM or Obsidian globals.
// .dependency-cruiser.json holds the same list and checks their imports.
const PURE_MODULES = [
  "collection-scope",
  "draft-ledger",
  "errors",
  "format",
  "list-empty",
  "list-keys",
  "preview",
  "reorder",
  "scratchpad",
  "search",
  "shortcuts",
  "tags",
].map((name) => `src/${name}.ts`);

const HOST_GLOBALS = [
  "window",
  "document",
  "navigator",
  "localStorage",
  "sessionStorage",
  "activeWindow",
  "activeDocument",
  "app",
].map((name) => ({ name, message: "Pure modules must not touch host globals." }));

export default {
  ...config,
  rules: {
    ...config.rules,
    complexity: ["error", { max: 30 }],
    "max-lines-per-function": ["error", { max: 200, skipBlankLines: true, skipComments: true }],
  },
  overrides: [
    {
      files: PURE_MODULES,
      rules: { "no-restricted-globals": ["error", ...HOST_GLOBALS] },
    },
  ],
};
