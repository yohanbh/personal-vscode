#!/usr/bin/env node
// Downloads the fonts the looks use into looks/fonts/, as Latin-subset woff2 files from Google
// Fonts, plus Departure Mono from its GitHub release. All are under the SIL Open Font License
// (looks/fonts/OFL.txt). Run it again only to change or update the fonts:
//
//   node looks/fetch-fonts.js

const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");
const os = require("os");

const OUT = path.join(__dirname, "fonts");
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36";

// family on Google Fonts -> the styles to fetch ("400", "600", "400i", ...)
const GOOGLE = {
  "IBM Plex Mono": ["400", "400i", "600"],
  "Pixelify Sans": ["400", "600"],
  "Silkscreen": ["400"],
  "Inter": ["400", "500", "600"],
  "JetBrains Mono": ["400", "400i", "700"],
  "Oxanium": ["400", "600"],
};
const DEPARTURE = "https://github.com/rektdeckard/departure-mono/releases/download/v1.500/DepartureMono-1.500.zip";

async function google(family, style) {
  const italic = style.endsWith("i") ? 1 : 0;
  const weight = style.replace("i", "");
  const url = `https://fonts.googleapis.com/css2?family=${family.replace(/ /g, "+")}:ital,wght@${italic},${weight}&display=swap`;
  const css = await (await fetch(url, { headers: { "User-Agent": UA } })).text();
  // The response has one @font-face per subset, each after a /* subset */ comment.
  const latin = css.split("/* ").find((b) => b.startsWith("latin */"));
  const src = latin && latin.match(/url\((https:[^)]+\.woff2)\)/);
  if (!src) throw new Error(`no latin woff2 for ${family} ${style}`);
  const file = `${family.replace(/ /g, "")}-${style}.woff2`;
  fs.writeFileSync(path.join(OUT, file), Buffer.from(await (await fetch(src[1])).arrayBuffer()));
  return file;
}

async function departure() {
  const zip = path.join(os.tmpdir(), "departure-mono.zip");
  fs.writeFileSync(zip, Buffer.from(await (await fetch(DEPARTURE)).arrayBuffer()));
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "departure-"));
  // Windows' own tar reads zip files; Git Bash's GNU tar would take "C:" for a remote host.
  const tar = process.platform === "win32" ? path.join(process.env.SystemRoot, "System32", "tar.exe") : "tar";
  execFileSync(tar, ["-xf", zip, "-C", dir]);
  const find = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? find(path.join(d, e.name)) : [path.join(d, e.name)]));
  const woff2 = find(dir).find((f) => /DepartureMono-Regular\.woff2$/.test(f));
  if (!woff2) throw new Error("DepartureMono-Regular.woff2 not in the release zip");
  fs.copyFileSync(woff2, path.join(OUT, "DepartureMono-400.woff2"));
  return "DepartureMono-400.woff2";
}

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  for (const [family, styles] of Object.entries(GOOGLE)) for (const s of styles) console.log(await google(family, s));
  console.log(await departure());
})().catch((e) => {
  console.error(String(e));
  process.exit(1);
});
