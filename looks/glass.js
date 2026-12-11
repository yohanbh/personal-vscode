// The Glass look's wallpapers, and the colours that follow them. Each wallpaper carries a palette
// taken from the picture; choosing one writes that palette into the user's colour customisations
// for "Look: Glass" (customizations() below), so the panes' tint, the accents, the syntax colours
// and the Claude chat all change with it, live.
//
// The picture is chosen by a colour too. personalVscode.glassWallpaper (contributed in
// package.json) holds a code, #0000nn for built-in wallpaper nn and #0001nn for the user's own
// slot nn, and wallpaperCss() writes one rule per code that shows its picture when the colour
// says so (a container style query on the --vscode-personalVscode-glassWallpaper variable VS Code
// sets on the window). Changing the customisation therefore changes the picture without a reload.
//
// No vscode here: install.js and make-wallpapers.js use it too.

const fs = require("fs");
const path = require("path");
const { execFile } = require("child_process");
const { theme } = require("./palette");

const THEME = "Look: Glass";
const SCOPE = `[${THEME}]`; // the key colour customisations for one theme sit under
const CLASS = "yohanbh-personal-vscode-looks-themes-glass-json"; // the theme's class on the window
const LIST = path.join(__dirname, "wallpaper", "wallpapers.json");
const CUSTOM_SLOTS = 40; // the user's own images: rules exist for this many
const COLOR_KEYS = ["glassWallpaper", "glassInk", "glassTint", "glassTintDeep", "glassAccent", "glassAccent2"];

const builtins = () => JSON.parse(fs.readFileSync(LIST, "utf8"));
const hex2 = (n) => Math.round(Math.max(0, Math.min(255, n))).toString(16).padStart(2, "0");
const idColor = (n, custom) => `#00${custom ? "01" : "00"}${hex2(n)}`;
const customFile = (slot) => `custom-${String(slot).padStart(2, "0")}.jpg`;

// ---- Colour arithmetic ------------------------------------------------------------------------

const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
const toHex = ([r, g, b]) => `#${hex2(r)}${hex2(g)}${hex2(b)}`;
const alpha = (hex, a) => hex.slice(0, 7) + hex2(a * 255);

function rgb2hsl([r, g, b]) {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2, d = max - min;
  if (!d) return [0, 0, l];
  const s = d / (1 - Math.abs(2 * l - 1));
  const h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [(h * 60 + 360) % 360, s, l];
}

function hsl(h, s, l) {
  h = ((h % 360) + 360) % 360;
  const c = (1 - Math.abs(2 * l - 1)) * s, x = c * (1 - Math.abs(((h / 60) % 2) - 1)), m = l - c / 2;
  const [r, g, b] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  return toHex([(r + m) * 255, (g + m) * 255, (b + m) * 255]);
}

const luminance = (rgb) => {
  const [r, g, b] = rgb.map((v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const hueGap = (a, b) => { const d = Math.abs(a - b) % 360; return d > 180 ? 360 - d : d; };

// ---- A palette from a picture -----------------------------------------------------------------

// The picture's main colours: k-means over the sample, started from the pixel nearest the mean
// and then each pixel farthest from the centres so far, so the result is the same every time.
function clusters(px, k) {
  const d2 = (a, b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;
  const mean = [0, 1, 2].map((c) => px.reduce((s, p) => s + p[c], 0) / px.length);
  let centres = [px.reduce((best, p) => (d2(p, mean) < d2(best, mean) ? p : best))];
  const near = px.map((p) => d2(p, centres[0]));
  while (centres.length < k) {
    let far = 0;
    for (let i = 1; i < px.length; i++) if (near[i] > near[far]) far = i;
    if (!near[far]) break;
    centres.push(px[far]);
    for (let i = 0; i < px.length; i++) near[i] = Math.min(near[i], d2(px[i], px[far]));
  }
  centres = centres.map((c) => [...c]);
  const assign = new Array(px.length).fill(0);
  for (let round = 0; round < 15; round++) {
    for (let i = 0; i < px.length; i++) {
      let best = 0, bestD = Infinity;
      for (let j = 0; j < centres.length; j++) { const d = d2(px[i], centres[j]); if (d < bestD) { bestD = d; best = j; } }
      assign[i] = best;
    }
    const sums = centres.map(() => [0, 0, 0, 0]);
    px.forEach((p, i) => { const s = sums[assign[i]]; s[0] += p[0]; s[1] += p[1]; s[2] += p[2]; s[3]++; });
    centres = sums.map((s, j) => (s[3] ? [s[0] / s[3], s[1] / s[3], s[2] / s[3]] : centres[j]));
  }
  const counts = centres.map(() => 0);
  assign.forEach((a) => counts[a]++);
  return centres
    .map((rgb, j) => {
      const [h, s, l] = rgb2hsl(rgb);
      return { rgb, weight: counts[j] / px.length, h, s, l, chroma: (Math.max(...rgb) - Math.min(...rgb)) / 255 };
    })
    .filter((c) => c.weight > 0)
    .sort((a, b) => b.weight - a.weight);
}

// pixels: BGRA bytes, as image.ps1 prints them. Returns { p, glass }: p is the theme palette
// (palette.js), glass the colours looks/css/glass.css and looks/chat/glass.css use.
function paletteFromPixels(pixels) {
  const px = [];
  for (let i = 0; i + 3 < pixels.length; i += 4) px.push([pixels[i + 2], pixels[i + 1], pixels[i]]);
  // The brighter half of the picture, averaged: what the text must stand out against.
  const bright = [...px].sort((a, b) => luminance(b) - luminance(a)).slice(0, Math.ceil(px.length / 2));
  const mean = [0, 1, 2].map((c) => bright.reduce((s, p) => s + p[c], 0) / bright.length);
  const cs = clusters(px, 12);

  // The panes take the hue of the picture's shadows.
  const shadeScore = (c) => c.weight * (0.25 + c.chroma) * (c.l < 0.5 ? 1 : 0.3);
  const shade = [...cs].sort((a, b) => shadeScore(b) - shadeScore(a))[0];
  let inkH = shade.h, inkS = shade.s;
  if (shade.chroma < 0.05) {
    const tinted = cs.filter((c) => c.chroma >= 0.08).sort((a, b) => b.weight - a.weight)[0];
    [inkH, inkS] = tinted ? [tinted.h, 0.25] : [inkH, 0.1];
  }
  inkS = clamp(inkS * 0.8, 0.12, 0.45);

  // The accents are its most vivid colours that cover a fair part of it; the syntax colours
  // take their hues and, where the picture has too few, hues spaced away from those.
  const vivid = cs
    .filter((c) => c.chroma >= 0.12 && c.l > 0.12 && c.l < 0.95)
    .sort((a, b) => b.chroma ** 1.2 * (0.15 + Math.sqrt(b.weight)) - a.chroma ** 1.2 * (0.15 + Math.sqrt(a.weight)));
  const hues = [];
  for (const c of vivid) if (hues.every((h) => hueGap(h.h, c.h) >= 35)) hues.push({ h: c.h, s: c.s });
  if (!hues.length) hues.push({ h: inkH + 30, s: 0.6 });
  // A picture with one vivid colour: the second accent is its shadow colour, lightened.
  if (hues.length < 2) hues.push({ h: hueGap(hues[0].h, inkH) >= 25 ? inkH : inkH + 40, s: Math.max(inkS, 0.45) });
  while (hues.length < 5) {
    let best = 0, bestGap = -1;
    for (let h = 0; h < 360; h += 5) {
      const gap = Math.min(...hues.map((x) => hueGap(x.h, h)));
      if (gap > bestGap) { bestGap = gap; best = h; }
    }
    hues.push({ h: best, s: 0.6 });
  }
  return finish({ inkH, inkS, hues, mean });
}

function finish({ inkH, inkS, hues, mean }) {
  const [a, b, c, d, e] = hues;
  const ink = hsl(inkH, inkS, 0.11);
  const deep = hsl(inkH, inkS, 0.075);
  const accent = hsl(a.h, clamp(a.s, 0.55, 0.85), 0.72);
  const accent2 = hsl(b.h, clamp(b.s, 0.45, 0.75), 0.78);
  const fg = hsl(inkH, 0.35, 0.93);
  const p = {
    label: THEME,
    bg: deep + "99", panel: ink + "8c", raised: "#ffffff14", fg, dim: hsl(inkH, 0.25, 0.75), line: "#ffffff24",
    accent, accent2, onAccent: ink, sel: accent2 + "2e", selFg: fg, selDim: accent2 + "1a",
    hover: "#ffffff12", status: "#00000000", statusFg: hsl(inkH, 0.3, 0.85), lineHl: "#ffffff0a",
    kw: hsl(c.h, 0.75, 0.8), str: hsl(d.h, 0.6, 0.76), fn: hsl(b.h, 0.7, 0.75), num: accent, com: hsl(inkH, 0.16, 0.58),
    typ: hsl(e.h, 0.75, 0.78), vari: fg, err: "#ff8f8f",
    solid: ink, titleBar: hsl(inkH, inkS, 0.15),
  };
  // Brighter pictures get thicker glass: the least tint that keeps the text at 7:1 against the
  // picture's brighter half seen through it.
  const inkRgb = [1, 3, 5].map((i) => parseInt(ink.slice(i, i + 2), 16));
  const fgLum = luminance([1, 3, 5].map((i) => parseInt(fg.slice(i, i + 2), 16)));
  let tint = 0.38;
  while (tint < 0.85 && (fgLum + 0.05) / (luminance(mean.map((v, i) => v + (inkRgb[i] - v) * tint)) + 0.05) < 7) tint += 0.01;
  const glass = { ink, tint: alpha(ink, tint), tintDeep: alpha(deep, Math.min(tint + 0.1, 0.88)), accent, accent2 };
  return { p, glass };
}

// Reads a picture through image.ps1 (Windows' own decoders), and writes it as a JPEG to out when
// given. Resolves to { width, height, pixels } with pixels a small BGRA sample.
function readImage(file, out, { maxWidth = 3840, quality = 85 } = {}) {
  const args = ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", path.join(__dirname, "image.ps1"), "-In", file, "-MaxWidth", String(maxWidth), "-Quality", String(quality)];
  if (out) args.push("-Out", out);
  return new Promise((resolve, reject) => {
    execFile("powershell.exe", args, { windowsHide: true, maxBuffer: 64 << 20 }, (err, stdout, stderr) => {
      if (err) return reject(new Error((stderr || err.message).trim().split(/\r?\n/)[0]));
      try {
        const r = JSON.parse(stdout);
        resolve({ width: r.width, height: r.height, pixels: Buffer.from(r.pixels, "base64") });
      } catch (e) {
        reject(new Error(`could not read ${path.basename(file)}: ${e.message}`));
      }
    });
  });
}

// ---- What a wallpaper sets --------------------------------------------------------------------

// entry: { id | slot, p, glass }. The values for the three settings, under SCOPE.
function customizations(entry) {
  const t = theme(entry.p);
  const own = {
    glassWallpaper: entry.slot ? idColor(entry.slot, true) : idColor(entry.id),
    glassInk: entry.glass.ink, glassTint: entry.glass.tint, glassTintDeep: entry.glass.tintDeep,
    glassAccent: entry.glass.accent, glassAccent2: entry.glass.accent2,
  };
  const colors = { ...t.colors };
  for (const k of COLOR_KEYS) colors[`personalVscode.${k}`] = own[k];
  return {
    "workbench.colorCustomizations": colors,
    "editor.tokenColorCustomizations": { textMateRules: t.tokenColors },
    "editor.semanticTokenColorCustomizations": { enabled: true, rules: t.semanticTokenColors },
  };
}

// The rules that show each wallpaper, for looks.css. The pictures sit in wallpaper/ beside it.
function wallpaperCss() {
  const sel = `.monaco-workbench.${CLASS}:is(*, #pv) > .monaco-grid-view`;
  const rule = (code, file) => `@container style(--vscode-personalVscode-glassWallpaper: ${code}) { ${sel} { background-image: url("wallpaper/${file}") !important; } }`;
  const lines = builtins().map((w) => rule(idColor(w.id), w.file));
  for (let slot = 1; slot <= CUSTOM_SLOTS; slot++) lines.push(rule(idColor(slot, true), customFile(slot)));
  return `/* Glass wallpapers, picked by the personalVscode.glassWallpaper colour (looks/glass.js). */\n${lines.join("\n")}\n`;
}

module.exports = {
  THEME, SCOPE, CUSTOM_SLOTS, COLOR_KEYS,
  builtins, idColor, customFile, paletteFromPixels, finish, readImage, customizations, wallpaperCss,
};
