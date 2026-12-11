#!/usr/bin/env node
// Writes the four looks' colour themes (looks/themes/<id>.json) from one palette each, through
// palette.js. The colours live here; the shapes, fonts and textures are in looks/css/. After
// changing a palette:
//
//   node looks/make-themes.js

const fs = require("fs");
const path = require("path");
const { theme } = require("./palette");

const LOOKS = {
  console: {
    label: "Look: Console",
    bg: "#0f1411", panel: "#0f1411", raised: "#18201b", fg: "#dae2d2", dim: "#8b9c8d", line: "#3a4a3f",
    accent: "#ace1a1", accent2: "#e3c47b", onAccent: "#0f1411", sel: "#ace1a1", selFg: "#0f1411", selDim: "#24302a",
    hover: "#1a231d", status: "#0f1411", statusFg: "#8b9c8d", lineHl: "#161e19",
    kw: "#ace1a1", str: "#e3c47b", fn: "#9ccbe0", num: "#e39b7b", com: "#6f8273", typ: "#c7b4e0", vari: "#dae2d2", err: "#e37b7b",
  },
  pixel: {
    label: "Look: Pixel",
    bg: "#141c1a", panel: "#1d2925", raised: "#273631", fg: "#d4deb8", dim: "#8fa08a", line: "#273631",
    accent: "#abb764", accent2: "#e79969", onAccent: "#141c1a", sel: "#273631", selFg: "#d4deb8", selDim: "#222f2b",
    hover: "#222f2b", status: "#141c1a", statusFg: "#d4deb8", lineHl: "#18221f",
    kw: "#abb764", str: "#e2c77f", fn: "#86bfc4", num: "#e79969", com: "#6c7e69", typ: "#c9a6d8", vari: "#d4deb8", err: "#e76f69",
  },
  glass: {
    label: "Look: Glass",
    // Panes are see-through: looks/css/glass.css puts a wallpaper behind them and blurs it.
    bg: "#0a162299", panel: "#10202e8c", raised: "#ffffff14", fg: "#e8f2f7", dim: "#a9c3d0", line: "#ffffff24",
    accent: "#f2b98d", accent2: "#a8d5e7", onAccent: "#10202e", sel: "#a8d5e72e", selFg: "#e8f2f7", selDim: "#a8d5e71a",
    hover: "#ffffff12", status: "#00000000", statusFg: "#c8dce6", lineHl: "#ffffff0a",
    kw: "#c7a6ff", str: "#b6e3a8", fn: "#8fd3f0", num: "#f2b98d", com: "#7f9aa8", typ: "#f5d98f", vari: "#e8f2f7", err: "#ff8f8f",
    solid: "#10202e", titleBar: "#0d1f33",
  },
  cyberdeck: {
    label: "Look: Cyberdeck",
    bg: "#0a131b", panel: "#0d1a24", raised: "#12242f", fg: "#d1e4eb", dim: "#7193a0", line: "#264a54",
    accent: "#6fe2de", accent2: "#f0915c", onAccent: "#0a131b", sel: "#6fe2de2e", selFg: "#6fe2de", selDim: "#6fe2de17",
    hover: "#6fe2de12", status: "#0a131b", statusFg: "#d1e4eb", lineHl: "#6fe2de0a",
    kw: "#6fe2de", str: "#f0c674", fn: "#8ab4ff", num: "#f0915c", com: "#557582", typ: "#c39bff", vari: "#d1e4eb", err: "#ff6b6b",
  },
};

module.exports = { LOOKS }; // make-wallpapers.js takes the first Glass wallpaper's palette from here

if (require.main === module) {
  const dir = path.join(__dirname, "themes");
  fs.mkdirSync(dir, { recursive: true });
  for (const [id, p] of Object.entries(LOOKS)) {
    fs.writeFileSync(path.join(dir, `${id}.json`), JSON.stringify(theme(p), null, 2) + "\n");
    console.log(`looks/themes/${id}.json`);
  }
}
