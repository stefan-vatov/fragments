// Contrast measurement run inside the Fragments renderer (passed to
// page.evaluate). Returns one row per check: { name, ratio, min }, where a
// missing element reports a null ratio. Text needs 4.5:1 against the backdrop
// it is painted on; edges, bars and rings need 3:1. A container edge is
// measured against its own fill and against what is behind it.
export function measure(surface) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 1;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  const rgba = (colour) => {
    context.clearRect(0, 0, 1, 1);
    context.fillStyle = "#000";
    context.fillStyle = colour;
    context.fillRect(0, 0, 1, 1);
    const [r, g, b, a] = context.getImageData(0, 0, 1, 1).data;
    return [r, g, b, a / 255];
  };
  const over = (top, bottom) =>
    [0, 1, 2].map((i) => top[i] * top[3] + bottom[i] * (1 - top[3])).concat(1);
  // The opaque colour an element is painted on: its own and its ancestors'
  // backgrounds composited over the page.
  const backdrop = (element) => {
    const stack = [];
    for (let node = element; node && node.nodeType === 1; node = node.parentElement) {
      const fill = rgba(getComputedStyle(node).backgroundColor);
      if (fill[3] > 0) stack.push(fill);
      if (fill[3] >= 1) break;
    }
    const page = rgba(getComputedStyle(document.body).backgroundColor);
    let base = page[3] < 1 ? [255, 255, 255, 1] : page;
    for (let i = stack.length - 1; i >= 0; i--) base = over(stack[i], base);
    return base;
  };
  const luminance = (colour) => {
    const [r, g, b] = colour.slice(0, 3).map((v) => {
      const c = v / 255;
      return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const ratio = (a, b) => {
    const [high, low] = [luminance(a), luminance(b)].sort((x, y) => y - x);
    return Math.round(((high + 0.05) / (low + 0.05)) * 100) / 100;
  };
  const rows = [];
  const find = (selector) => document.querySelector(selector);
  const missing = (name, min) => rows.push({ name, ratio: null, min });
  const push = (name, fg, bg, min) => rows.push({ name, ratio: ratio(over(fg, bg), bg), min });
  const text = (name, selector, pseudo) => {
    const element = find(selector);
    if (!element) return missing(name, 4.5);
    push(name, rgba(getComputedStyle(element, pseudo).color), backdrop(element), 4.5);
  };
  const token = (name, variable, within, min) => {
    const host = find(within);
    if (!host) return missing(name, min);
    const probe = document.createElement("span");
    probe.style.color = `var(${variable})`;
    host.append(probe);
    const colour = rgba(getComputedStyle(probe).color);
    probe.remove();
    push(name, colour, backdrop(host), min);
  };
  const edge = (name, selector) => {
    const element = find(selector);
    if (!element) return missing(name, 3);
    const colour = rgba(getComputedStyle(element).borderTopColor);
    push(`${name} vs own fill`, colour, backdrop(element), 3);
    push(`${name} vs behind`, colour, backdrop(element.parentElement), 3);
  };
  const fieldEdge = (name, selector) => {
    const element = find(selector);
    if (!element) return missing(name, 3);
    push(name, rgba(getComputedStyle(element).borderTopColor), backdrop(element.parentElement), 3);
  };
  const fill = (name, selector) => {
    const element = find(selector);
    if (!element) return missing(name, 4.5);
    const style = getComputedStyle(element);
    const pane = backdrop(element.parentElement);
    push(`${name} letters`, rgba(style.color), over(rgba(style.backgroundColor), pane), 4.5);
    push(`${name} fill vs pane`, rgba(style.backgroundColor), pane, 3);
  };
  const bar = (name, selector) => {
    const element = find(selector);
    if (!element) return missing(name, 3);
    push(name, rgba(getComputedStyle(element, "::before").backgroundColor), backdrop(element), 3);
  };
  if (surface === "main") {
    text("nav count", ".fragments-navigation > button:not(.active) small");
    text("nav active count", ".fragments-navigation > button.active small");
    bar("nav active bar", ".fragments-navigation > button.active");
    text("section label", ".fragments-section-label");
    text("sidebar footer", ".fragments-sidebar-footer");
    fill("New snippet", ".fragments-new");
    text("list summary", ".fragments-list-summary");
    text("list search placeholder", ".fragments-search input", "::placeholder");
    fieldEdge("list search edge", ".fragments-search");
    text("row preview", ".fragments-result:not(.is-selected) .fragments-result-preview");
    text("row time", ".fragments-result:not(.is-selected) .fragments-result-meta time");
    text("row tag", ".fragments-result:not(.is-selected) .fragments-result-meta small");
    text("selected row preview", ".fragments-result.is-selected .fragments-result-preview");
    text("selected row time", ".fragments-result.is-selected .fragments-result-meta time");
    text("selected row tag", ".fragments-result.is-selected .fragments-result-meta small");
    bar("selected row bar", ".fragments-result.is-selected");
    text("title meta", ".fragments-title-wrap > small");
    fill("Copy", ".fragments-copy");
    fieldEdge("collection edge", ".fragments-field");
    text("+ tag", ".fragments-tags button");
    fieldEdge("+ tag edge", ".fragments-tags button");
    text("editor footer", ".fragments-editor-footer");
    token("focus ring on editor", "--frag-focus", ".fragments-highlight-editor", 3);
    token("focus ring on sidebar", "--frag-focus", ".fragments-sidebar", 3);
    token("accent text on editor", "--frag-accent-text", ".fragments-highlight-editor", 4.5);
    token("accent text on sidebar", "--frag-accent-text", ".fragments-sidebar", 4.5);
    token("accent icon on header", "--frag-accent", ".fragments-editor-header", 3);
    const seen = new Set();
    for (const span of document.querySelectorAll(
      '.fragments-highlight-editor pre [class^="hljs-"]',
    )) {
      if (seen.has(span.className)) continue;
      seen.add(span.className);
      push(`syntax ${span.className}`, rgba(getComputedStyle(span).color), backdrop(span), 4.5);
    }
    if (seen.size < 5) missing("syntax colours rendered", 4.5);
  }
  if (surface === "global") {
    edge("global results border", ".fragments-global-results");
    text("global results label", ".fragments-global-results-label");
    text("global result detail", ".fragments-global-result-detail");
    text("global placeholder", ".fragments-global-search input", "::placeholder");
    fieldEdge("global field edge", ".fragments-global-search");
  }
  if (surface === "palette") {
    edge("palette border", ".fragments-palette");
    text("palette placeholder", ".fragments-palette input", "::placeholder");
  }
  if (surface === "dialog") {
    edge("dialog border", ".fragments-small-dialog");
    fieldEdge("dialog field edge", ".fragments-small-dialog input");
  }
  if (surface === "recovered") edge("recovered banner border", ".fragments-recovered");
  return rows;
}

// The OKLCH hue and chroma of the app's accent and of the theme's
// --interactive-accent.
export function accentHues() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 1;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  const host = document.querySelector(".fragments-app");
  const oklch = (variable) => {
    const probe = document.createElement("span");
    probe.style.color = `var(${variable})`;
    host.append(probe);
    context.clearRect(0, 0, 1, 1);
    context.fillStyle = getComputedStyle(probe).color;
    probe.remove();
    context.fillRect(0, 0, 1, 1);
    const [r, g, b] = [...context.getImageData(0, 0, 1, 1).data]
      .slice(0, 3)
      .map((v) => v / 255)
      .map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
    const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
    const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
    const a = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
    const bb = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
    return { hue: ((Math.atan2(bb, a) * 180) / Math.PI + 360) % 360, chroma: Math.hypot(a, bb) };
  };
  return { accent: oklch("--frag-accent"), interactive: oklch("--interactive-accent") };
}

// [Obsidian theme, accent setting ("" for the default), CSS variables a
// simulated community theme sets on the body].
export const THEMES = {
  "default dark": ["obsidian", "", {}],
  "default light": ["moonstone", "", {}],
  "dark, yellow accent": ["obsidian", "#ffd400", {}],
  "light, yellow accent": ["moonstone", "#ffd400", {}],
  "dark, navy accent": ["obsidian", "#1e3a8a", {}],
  "light, white accent": ["moonstone", "#ffffff", {}],
  sepia: [
    "moonstone",
    "",
    {
      "--background-primary": "#f4ecd8",
      "--background-primary-alt": "#efe5cc",
      "--background-secondary": "#e9dfc4",
      "--text-normal": "#3b2f1e",
      "--text-muted": "#5e4f38",
      "--text-faint": "#a08e6e",
      "--text-accent": "#b8860b",
      "--interactive-accent": "#8b4513",
      "--background-modifier-border": "#d6c7a1",
      "--background-modifier-form-field": "#fbf6ea",
      "--background-modifier-hover": "rgba(92, 64, 20, 0.08)",
    },
  ],
  "nord-like dark": [
    "obsidian",
    "",
    {
      "--background-primary": "#2e3440",
      "--background-primary-alt": "#3b4252",
      "--background-secondary": "#272c36",
      "--text-normal": "#eceff4",
      "--text-muted": "#c0c8d6",
      "--text-faint": "#7b8394",
      "--text-accent": "#88c0d0",
      "--interactive-accent": "#5e81ac",
      "--background-modifier-border": "#434c5e",
      "--background-modifier-form-field": "#353c4a",
    },
  ],
  "light, interactive accent only": [
    "moonstone",
    "",
    { "--interactive-accent": "#e11d48", "--interactive-accent-hover": "#be123c" },
  ],
  "dark, interactive accent only": [
    "obsidian",
    "",
    { "--interactive-accent": "#e11d48", "--interactive-accent-hover": "#be123c" },
  ],
  "off-white": [
    "moonstone",
    "",
    {
      "--background-primary": "#dcdcdc",
      "--background-primary-alt": "#d2d2d2",
      "--background-secondary": "#cfcfcf",
      "--text-normal": "#1a1a1a",
      "--text-muted": "#3d3d3d",
      "--text-faint": "#6e6e6e",
    },
  ],
  "off-black": [
    "obsidian",
    "",
    {
      "--background-primary": "#3a3a3a",
      "--background-primary-alt": "#404040",
      "--background-secondary": "#333333",
      "--text-normal": "#f2f2f2",
      "--text-muted": "#cfcfcf",
      "--text-faint": "#9a9a9a",
    },
  ],
};
