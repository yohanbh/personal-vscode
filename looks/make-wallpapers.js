#!/usr/bin/env node
// Writes the Glass look's built-in wallpapers into looks/wallpaper/ and their list,
// wallpapers.json, with each one's palette (looks/glass.js). The drawn ones are SVG scenes made
// here from seeded random numbers, so a run gives the same pictures; they are kept in
// looks/wallpaper-src/ and rendered to JPEG with Edge. The photos are fetched from Unsplash
// (Unsplash License, see looks/wallpaper/CREDITS.md). Palettes come from the pictures themselves.
//
//   node looks/make-wallpapers.js            everything (photos already there are kept)
//   node looks/make-wallpapers.js --drawn    only rewrite the SVGs
//
// Ids are fixed: a wallpaper keeps its id for good, since users' settings name it by id.

const fs = require("fs");
const os = require("os");
const path = require("path");
const { execFileSync } = require("child_process");
const glass = require("./glass");
const { LOOKS } = require("./make-themes");

const OUT = path.join(__dirname, "wallpaper"); // what ships: the pictures and their list
const SRC = path.join(__dirname, "wallpaper-src"); // the drawn scenes as SVG
const W = 1920, H = 1080;

// ---- Drawing helpers --------------------------------------------------------------------------

function rng(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const f = (n) => Math.round(n * 10) / 10;
const lerp = (a, b, t) => a + (b - a) * t;
const mixHex = (a, b, t) => {
  const pa = [1, 3, 5].map((i) => parseInt(a.slice(i, i + 2), 16)), pb = [1, 3, 5].map((i) => parseInt(b.slice(i, i + 2), 16));
  return "#" + pa.map((v, i) => Math.round(lerp(v, pb[i], t)).toString(16).padStart(2, "0")).join("");
};
const stops = (list) => list.map(([o, c, a = 1]) => `<stop offset="${o}" stop-color="${c}"${a !== 1 ? ` stop-opacity="${a}"` : ""}/>`).join("");
const vgrad = (id, list, attrs = "") => `<linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"${attrs}>${stops(list)}</linearGradient>`;
const radial = (id, list) => `<radialGradient id="${id}">${stops(list)}</radialGradient>`;
const blur = (id, sd) => `<filter id="${id}" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="${sd}"/></filter>`;
const grain = (id, amount = 0.07) =>
  `<filter id="${id}" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="2" seed="4" stitchTiles="stitch"/><feColorMatrix type="matrix" values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 ${amount * 9} -${amount * 4}"/></filter>`;

// A ridge line across the picture by midpoint displacement: rough near 0.5 gives mountains,
// lower gives rolling hills.
function ridge(r, { y, amp, rough = 0.55, steps = 7 }) {
  let pts = [[-60, y + (r() - 0.5) * amp], [W + 60, y + (r() - 0.5) * amp]];
  let a = amp;
  for (let i = 0; i < steps; i++) {
    const next = [];
    for (let j = 0; j < pts.length - 1; j++) next.push(pts[j], [(pts[j][0] + pts[j + 1][0]) / 2, (pts[j][1] + pts[j + 1][1]) / 2 + (r() - 0.5) * a]);
    next.push(pts[pts.length - 1]);
    pts = next;
    a *= rough;
  }
  return pts;
}
// A mountain range: distinct peaks (each a slope down from its summit), roughened by a ridge.
function range(r, { base, peaks, hMin, hMax, slope = [0.5, 1.1], rough = 40 }) {
  const tops = Array.from({ length: peaks }, () => [lerp(-100, W + 100, r()), lerp(hMin, hMax, r()), lerp(slope[0], slope[1], r())]);
  const noise = ridge(r, { y: 0, amp: rough, rough: 0.62, steps: 8 });
  return noise.map(([x, n]) => [x, Math.min(base + 40, base - Math.max(0, ...tops.map(([px, h, s]) => h - Math.abs(x - px) * s)) + n)]);
}
const yAt = (pts, x) => {
  for (let i = 0; i < pts.length - 1; i++) if (pts[i + 1][0] >= x) return lerp(pts[i][1], pts[i + 1][1], (x - pts[i][0]) / (pts[i + 1][0] - pts[i][0]));
  return pts[pts.length - 1][1];
};
const line = (pts) => pts.map(([x, y], i) => `${i ? "L" : "M"}${f(x)} ${f(y)}`).join("");
// A smooth curve through the points (Catmull-Rom as cubic Béziers).
function curve(pts) {
  let d = `M${f(pts[0][0])} ${f(pts[0][1])}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] || pts[i], p1 = pts[i], p2 = pts[i + 1], p3 = pts[i + 2] || p2;
    d += `C${f(p1[0] + (p2[0] - p0[0]) / 6)} ${f(p1[1] + (p2[1] - p0[1]) / 6)} ${f(p2[0] - (p3[0] - p1[0]) / 6)} ${f(p2[1] - (p3[1] - p1[1]) / 6)} ${f(p2[0])} ${f(p2[1])}`;
  }
  return d;
}
const closeDown = (d, bottom = H + 20) => `${d}L${W + 60} ${bottom}L-60 ${bottom}Z`;
const wavy = (r, y, amp, n) => Array.from({ length: n + 1 }, (_, i) => [-60 + ((W + 120) * i) / n, y + (r() - 0.5) * amp]);

function stars(r, n, { top = 0, bottom = H, color = "#ffffff", big = 0.02 } = {}) {
  let out = "";
  for (let i = 0; i < n; i++) {
    const b = r() < big;
    out += `<circle cx="${f(r() * W)}" cy="${f(lerp(top, bottom, r() ** 1.3))}" r="${f(b ? 1.6 + r() * 1.2 : 0.4 + r() ** 3 * 1.3)}" opacity="${f(0.25 + r() * 0.75)}"/>`;
  }
  return `<g fill="${color}">${out}</g>`;
}

// A pine's silhouette: stacked tiers, narrowing to the tip.
function pine(r, x, y, h) {
  const w = h * (0.2 + r() * 0.06), tiers = 5 + Math.floor(r() * 3);
  let d = "";
  for (let i = 0; i < tiers; i++) {
    const t = i / tiers, yb = y - h * t * 0.86, half = w * (1 - t) + 2, top = y - h * Math.min(1, (i + 1.7) / tiers) * 0.98;
    d += `M${f(x - half)} ${f(yb)}L${f(x + (r() - 0.5) * 2)} ${f(top)}L${f(x + half)} ${f(yb)}Z`;
  }
  return d + `M${f(x - 1.5)} ${f(y + 4)}L${f(x - 1.5)} ${f(y - h * 0.1)}L${f(x + 1.5)} ${f(y - h * 0.1)}L${f(x + 1.5)} ${f(y + 4)}Z`;
}
function forest(r, pts, { gap, h, jitter = 0.35 }) {
  let d = "";
  for (let x = -20; x < W + 20; x += gap * (0.6 + r() * 0.8)) d += pine(r, x, yAt(pts, x) + 6, h * (1 - jitter + r() * jitter * 2));
  return d;
}

const svg = (defs, body) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid slice">\n<defs>${defs}</defs>\n${body}\n</svg>\n`;

// ---- The drawn scenes -------------------------------------------------------------------------

const SCENES = {
  aurora() {
    const r = rng(11);
    const horizon = 860;
    const curtain = (y, amp, height, seed) => {
      const rr = rng(seed);
      const bottom = wavy(rr, y, amp, 9);
      const top = bottom.map(([x, yy]) => [x, yy - height * (0.7 + rr() * 0.5)]).reverse();
      return `${curve(bottom)}L${f(top[0][0])} ${f(top[0][1])}${curve(top).slice(curve(top).indexOf("C"))}Z`;
    };
    const ridgeFar = ridge(r, { y: 770, amp: 220, rough: 0.52 });
    const ridgeNear = ridge(r, { y: 850, amp: 70, rough: 0.5 });
    const sky = `<rect width="${W}" height="${H}" fill="url(#sky)"/>${stars(r, 320, { bottom: 760 })}
      <g mask="url(#fadeTop)"><g filter="url(#glow)" opacity="0.9"><path d="${curtain(470, 240, 380, 5)}" fill="url(#green)"/><path d="${curtain(400, 160, 240, 9)}" fill="url(#violet)" opacity="0.55"/></g>
      <g filter="url(#streaks)"><path d="${curtain(470, 240, 380, 5)}" fill="url(#green)"/><path d="${curtain(560, 160, 260, 21)}" fill="url(#green)" opacity="0.6"/></g></g>`;
    return svg(
      vgrad("sky", [[0, "#02060f"], [0.55, "#071b2b"], [1, "#0d3340"]]) +
        vgrad("green", [[0, "#8a6cff", 0], [0.2, "#8a6cff", 0], [0.5, "#7e7cff", 0.25], [0.75, "#45e6a6", 0.7], [0.93, "#c4ffe6", 0.95], [1, "#c4ffe6", 0]]) +
        vgrad("violet", [[0, "#ff6fd8", 0], [0.35, "#ff6fd8", 0], [0.7, "#b07bff", 0.4], [1, "#6ff2c2", 0]]) +
        vgrad("water", [[0, "#000000", 0.35], [1, "#000000", 0.85]]) +
        blur("glow", 26) +
        `<linearGradient id="fadeTopG" gradientUnits="userSpaceOnUse" x1="0" y1="40" x2="0" y2="420"><stop offset="0" stop-color="#000"/><stop offset="1" stop-color="#fff"/></linearGradient><mask id="fadeTop"><rect width="${W}" height="${H}" fill="url(#fadeTopG)"/></mask>` +
        `<filter id="streaks" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency="0.018 0.0007" numOctaves="2" seed="7" result="n"/><feColorMatrix in="n" type="matrix" values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 2.2 -0.55" result="m"/><feComposite in="SourceGraphic" in2="m" operator="in"/><feGaussianBlur stdDeviation="2.5"/></filter>` +
        `<clipPath id="lake"><rect y="${horizon}" width="${W}" height="${H - horizon}"/></clipPath><g id="skyall">${sky}</g>`,
      `<use href="#skyall"/>
      <path d="${closeDown(line(ridgeFar))}" fill="#061520"/>
      <path d="${closeDown(line(ridgeNear))}" fill="#040d14"/>
      <path d="${forest(r, ridgeNear, { gap: 22, h: 44 })}" fill="#030a10"/>
      <g clip-path="url(#lake)"><use href="#skyall" transform="matrix(1 0 0 -1 0 ${2 * horizon})" opacity="0.55"/><rect y="${horizon}" width="${W}" height="${H - horizon}" fill="url(#water)"/>
      ${Array.from({ length: 40 }, () => { const y = lerp(horizon + 6, H, r() ** 0.8), x = r() * W; return `<rect x="${f(x)}" y="${f(y)}" width="${f(60 + r() * 260)}" height="1.2" fill="#c4ffe6" opacity="${f(0.05 + r() * 0.12)}"/>`; }).join("")}</g>
      <rect y="${horizon - 2}" width="${W}" height="3" fill="#000" opacity="0.5"/>`
    );
  },

  dunes() {
    const r = rng(23);
    const colors = ["#e0876a", "#c0636a", "#93466a", "#65305a", "#3d1d42", "#251230"];
    let body = `<rect width="${W}" height="${H}" fill="url(#sky)"/><circle cx="1280" cy="610" r="430" fill="url(#sunglow)"/><circle cx="1280" cy="610" r="118" fill="#ffe8c4"/>
      <rect y="560" width="${W}" height="120" fill="url(#haze)"/>`;
    colors.forEach((c, i) => {
      const y = 640 + i * 78 + i * i * 4;
      const pts = wavy(r, y, 90 + i * 30, 5 + (i % 2));
      const d = closeDown(curve(pts));
      body += `<linearGradient id="d${i}" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="${mixHex(c, "#1a0c24", 0.35)}"/><stop offset="0.62" stop-color="${c}"/><stop offset="1" stop-color="${mixHex(c, "#ffc98f", 0.28)}"/></linearGradient>
        <path d="${d}" fill="url(#d${i})"/><path d="${curve(pts)}" fill="none" stroke="${mixHex(c, "#ffd9a8", 0.45)}" stroke-width="${f(1.5 + i * 0.6)}" opacity="0.55"/>`;
    });
    return svg(
      vgrad("sky", [[0, "#24173f"], [0.35, "#5e2f6b"], [0.62, "#c9616a"], [0.8, "#f19861"], [1, "#f7c77a"]]) +
        radial("sunglow", [[0, "#fff1d6", 0.9], [0.3, "#ffc98f", 0.45], [1, "#ff9a6b", 0]]) +
        vgrad("haze", [[0, "#ffe2b8", 0], [0.5, "#ffe2b8", 0.25], [1, "#ffe2b8", 0]]),
      body
    );
  },

  tide() {
    const r = rng(37);
    const horizon = 600, sunX = 760;
    let glints = "";
    for (let i = 0; i < 260; i++) {
      const t = r() ** 1.6, y = lerp(horizon + 4, H, t), spread = 30 + t * 420;
      const x = sunX + (r() + r() + r() - 1.5) * spread, w = 6 + t * 70 * r();
      glints += `<rect x="${f(x - w / 2)}" y="${f(y)}" width="${f(w)}" height="${f(1 + t * 2.5)}" rx="1" opacity="${f((1 - t) * 0.7 + 0.1)}"/>`;
    }
    let waves = "";
    for (let i = 0; i < 120; i++) {
      const t = r() ** 1.4, y = lerp(horizon + 8, H, t), x = r() * W, w = 80 + t * 500 * r();
      waves += `<path d="M${f(x)} ${f(y)}q${f(w / 2)} ${f(-3 - t * 6)} ${f(w)} 0" opacity="${f(0.05 + r() * 0.1)}"/>`;
    }
    const clouds = Array.from({ length: 9 }, () => `<ellipse cx="${f(r() * W)}" cy="${f(120 + r() * 380)}" rx="${f(160 + r() * 380)}" ry="${f(10 + r() * 22)}" fill="${r() < 0.5 ? "#f6b0c0" : "#c9b4f0"}" opacity="${f(0.25 + r() * 0.35)}"/>`).join("");
    const island = ridge(r, { y: horizon - 18, amp: 40, rough: 0.5, steps: 6 });
    return svg(
      vgrad("sky", [[0, "#1a2140"], [0.42, "#46467f"], [0.75, "#d9919f"], [1, "#ffd3a0"]]) +
        vgrad("sea", [[0, "#9a86b0"], [0.12, "#56548a"], [0.5, "#2b2f5c"], [1, "#121732"]]) +
        radial("sunglow", [[0, "#fff4dc", 0.95], [0.25, "#ffd1a3", 0.5], [1, "#ff9fae", 0]]) +
        blur("soft", 10) +
        `<clipPath id="isl"><rect x="0" width="620" height="${horizon}"/></clipPath>`,
      `<rect width="${W}" height="${horizon}" fill="url(#sky)"/><g filter="url(#soft)">${clouds}</g>
      <circle cx="${sunX}" cy="${horizon}" r="360" fill="url(#sunglow)"/><circle cx="${sunX}" cy="${horizon}" r="64" fill="#fff3dc"/>
      <path d="${closeDown(line(island), horizon + 1)}" fill="#3a3769" clip-path="url(#isl)"/>
      <rect y="${horizon}" width="${W}" height="${H - horizon}" fill="url(#sea)"/>
      <g fill="none" stroke="#ffffff" stroke-width="1.5">${waves}</g><g fill="#ffe6c4">${glints}</g>`
    );
  },

  neon() {
    const r = rng(41);
    const horizon = 1000;
    const layer = (n, minH, maxH, minW, maxW, color, windows) => {
      let d = "", lit = "";
      for (let x = -20; x < W + 20; ) {
        const w = lerp(minW, maxW, r()), h = lerp(minH, maxH, r() ** 1.4), top = horizon - h;
        d += `M${f(x)} ${horizon + 80}V${f(top)}H${f(x + w)}V${horizon + 80}Z`;
        if (r() < 0.3) d += `M${f(x + w / 2 - 1)} ${f(top)}v${f(-20 - r() * 60)}h2v${f(20 + r() * 60)}Z`;
        if (windows) {
          for (let wy = top + 14; wy < horizon - 10; wy += 16) for (let wx = x + 8; wx < x + w - 10; wx += 13) {
            if (r() < 0.13) lit += `<rect x="${f(wx)}" y="${f(wy)}" width="6" height="8" fill="${["#5ef2ff", "#ff5edb", "#ffd36e", "#c8b6ff"][Math.floor(r() * 4)]}" opacity="${f(0.5 + r() * 0.5)}"/>`;
          }
        }
        x += w + r() * n;
      }
      return `<path d="${d}" fill="${color}"/>${lit}`;
    };
    return svg(
      vgrad("sky", [[0, "#06021a"], [0.45, "#1c0838"], [0.78, "#4b0f5f"], [1, "#b02a74"]]) +
        radial("moonglow", [[0, "#ffd6ec", 0.6], [1, "#ffd6ec", 0]]) +
        radial("haze", [[0, "#ff4fa0", 0.55], [1, "#ff4fa0", 0]]) +
        vgrad("fade", [[0, "#3a1458", 0], [1, "#3a1458", 0.9]]),
      `<rect width="${W}" height="${H}" fill="url(#sky)"/>${stars(r, 140, { bottom: 600 })}
      <circle cx="520" cy="250" r="260" fill="url(#moonglow)"/><circle cx="520" cy="250" r="66" fill="#ffe3f1"/>
      <ellipse cx="${W / 2}" cy="${horizon - 40}" rx="1300" ry="320" fill="url(#haze)"/>
      ${layer(10, 160, 380, 50, 120, "#3b1560", false)}<rect y="${horizon - 380}" width="${W}" height="380" fill="url(#fade)" opacity="0.5"/>
      ${layer(30, 220, 520, 60, 140, "#1f0a3a", true)}
      ${layer(70, 300, 700, 80, 190, "#0c0420", true)}
      <rect y="${horizon}" width="${W}" height="${H - horizon}" fill="#07020f"/><rect y="${horizon}" width="${W}" height="2" fill="#ff5edb" opacity="0.6"/>`
    );
  },

  nebula() {
    const r = rng(53);
    const blobs = [
      [720, 420, 760, 360, -15, "#5b2bd9", 0.6], [1260, 600, 560, 300, 20, "#ff3d8b", 0.5], [480, 760, 520, 260, 10, "#1fb5c9", 0.4],
      [1120, 400, 300, 170, 0, "#ffb35c", 0.3], [1620, 300, 360, 220, -30, "#7b5cff", 0.4],
    ].map(([cx, cy, rx, ry, rot, c, o]) => `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" transform="rotate(${rot} ${cx} ${cy})" fill="${c}" opacity="${o}"/>`).join("");
    let bright = "";
    for (let i = 0; i < 26; i++) bright += `<circle cx="${f(r() * W)}" cy="${f(r() * H)}" r="${f(8 + r() * 18)}" fill="url(#star)"/>`;
    return svg(
      blur("cloud", 80) + radial("star", [[0, "#ffffff", 1], [0.12, "#e8f0ff", 0.8], [1, "#9fb8ff", 0]]) +
        `<filter id="dust" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency="0.0028" numOctaves="3" seed="12"/><feColorMatrix type="matrix" values="0 0 0 0 1  0 0 0 0 0.86  0 0 0 0 0.95  0 0 0 2.4 -1.05"/></filter>` +
        `<filter id="lane" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency="0.0045 0.003" numOctaves="3" seed="31"/><feColorMatrix type="matrix" values="0 0 0 0 0.02  0 0 0 0 0.01  0 0 0 0 0.05  0 0 0 2.8 -1.5"/></filter>`,
      `<rect width="${W}" height="${H}" fill="#05030d"/><g filter="url(#cloud)">${blobs}</g>
      <rect width="${W}" height="${H}" filter="url(#dust)" opacity="0.35" style="mix-blend-mode:screen"/>
      <rect width="${W}" height="${H}" filter="url(#lane)" opacity="0.75"/>
      ${stars(r, 900, { big: 0.01 })}${bright}`
    );
  },

  pines() {
    const r = rng(67);
    let body = `<rect width="${W}" height="${H}" fill="url(#sky)"/><circle cx="1500" cy="140" r="520" fill="url(#sun)"/>`;
    const layers = 6;
    for (let i = 0; i < layers; i++) {
      const t = i / (layers - 1);
      const pts = ridge(r, { y: lerp(560, 990, t ** 1.2), amp: lerp(90, 160, t), rough: 0.5, steps: 6 });
      const color = mixHex("#a7bdb6", "#10201c", t ** 0.8);
      body += `<path d="${closeDown(line(pts))}${forest(r, pts, { gap: lerp(12, 46, t), h: lerp(46, 380, t ** 1.5) })}" fill="${color}"/>`;
      if (i < layers - 1) body += `<rect y="${f(lerp(520, 900, t ** 1.2))}" width="${W}" height="${f(lerp(140, 220, t))}" fill="url(#fog)" filter="url(#soft)" opacity="${f(lerp(0.7, 0.35, t))}"/>`;
    }
    return svg(
      vgrad("sky", [[0, "#b3c8cb"], [0.55, "#dbe4dd"], [1, "#eef0e4"]]) + radial("sun", [[0, "#fff4dc", 0.9], [1, "#fff4dc", 0]]) +
        vgrad("fog", [[0, "#eef2ea", 0], [0.5, "#eef2ea", 0.85], [1, "#eef2ea", 0]]) + blur("soft", 14),
      body
    );
  },

  bloom() {
    const blobs = [[1420, 300, 440, "#ff6fb5"], [480, 340, 520, "#7b5cff"], [900, 860, 470, "#3a9fff"], [1660, 900, 320, "#ffb36b"], [180, 960, 320, "#c04dff"], [1000, 480, 240, "#ff8fd0"]];
    return svg(
      blur("b", 130) + grain("g", 0.06),
      `<rect width="${W}" height="${H}" fill="#160f2e"/><g filter="url(#b)">${blobs.map(([x, y, rr, c]) => `<circle cx="${x}" cy="${y}" r="${rr}" fill="${c}" opacity="0.85"/>`).join("")}</g>
      <rect width="${W}" height="${H}" filter="url(#g)" style="mix-blend-mode:overlay"/>`
    );
  },

  ember() {
    const r = rng(79);
    const bands = ["#5c0f2e", "#a4163c", "#e2403a", "#ff7a3d", "#ffb347", "#ffd27a"];
    let body = `<rect width="${W}" height="${H}" fill="url(#ground)"/>`, defs = vgrad("ground", [[0, "#2a0814"], [1, "#12040a"]]);
    bands.forEach((c, i) => {
      const pts = wavy(r, 150 + i * 135, 300, 4);
      defs += vgrad(`e${i}`, [[0, mixHex(c, "#fff0d0", 0.25)], [0.18, c], [1, mixHex(c, "#12040a", 0.55)]]);
      body += `<path d="${closeDown(curve(pts))}" fill="url(#e${i})" filter="url(#s)"/><path d="${curve(pts)}" fill="none" stroke="${mixHex(c, "#fff0d0", 0.6)}" stroke-width="6" opacity="0.3" filter="url(#h)"/>`;
    });
    return svg(defs + blur("s", 14) + blur("h", 8) + grain("g", 0.05), `${body}<rect width="${W}" height="${H}" filter="url(#g)" style="mix-blend-mode:overlay"/>`);
  },

  lagoon() {
    const blobs = [[400, 260, 480, "#00c2a8"], [1500, 220, 420, "#2bd9fe"], [1100, 760, 520, "#1b6ca8"], [260, 900, 360, "#7cf29c"], [1750, 860, 300, "#3ae8d0"], [900, 330, 260, "#0a8fb0"]];
    return svg(
      blur("b", 120) + grain("g", 0.06),
      `<rect width="${W}" height="${H}" fill="#03161f"/><g filter="url(#b)">${blobs.map(([x, y, rr, c]) => `<circle cx="${x}" cy="${y}" r="${rr}" fill="${c}" opacity="0.8"/>`).join("")}</g>
      <rect width="${W}" height="${H}" filter="url(#g)" style="mix-blend-mode:overlay"/>`
    );
  },

  peaks() {
    const r = rng(83);
    let body = `<rect width="${W}" height="${H}" fill="url(#sky)"/>${stars(r, 340, { bottom: 700 })}<circle cx="1450" cy="230" r="330" fill="url(#halo)"/><circle cx="1450" cy="230" r="54" fill="#eef3ff"/>`;
    let defs = vgrad("sky", [[0, "#060c1c"], [0.6, "#15254a"], [1, "#2c4270"]]) + radial("halo", [[0, "#dfe8ff", 0.4], [1, "#dfe8ff", 0]]) +
      vgrad("mist", [[0, "#9fb3d9", 0], [0.5, "#9fb3d9", 0.35], [1, "#9fb3d9", 0]]) + blur("soft", 16);
    [[700, 5, 260, 520, "#33476d", "#dbe5f4"], [820, 6, 160, 380, "#203152", "#b7c7e2"], [920, 7, 90, 240, "#121d33", "#7f93b6"]].forEach(([base, peaks, hMin, hMax, rock, snow], i) => {
      const pts = range(r, { base, peaks, hMin, hMax, rough: 34 - i * 6 });
      const top = Math.min(...pts.map((p) => p[1]));
      defs += `<linearGradient id="m${i}" gradientUnits="userSpaceOnUse" x1="0" y1="${f(top)}" x2="0" y2="${f(base)}"><stop offset="0" stop-color="${snow}"/><stop offset="0.28" stop-color="${mixHex(snow, rock, 0.45)}"/><stop offset="0.6" stop-color="${rock}"/></linearGradient>`;
      body += `<path d="${closeDown(line(pts))}" fill="url(#m${i})"/><rect y="${base - 60}" width="${W}" height="140" fill="url(#mist)" filter="url(#soft)" opacity="0.4"/>`;
    });
    const near = ridge(r, { y: 960, amp: 80, rough: 0.5, steps: 6 });
    body += `<path d="${closeDown(line(near))}${forest(r, near, { gap: 26, h: 120 })}" fill="#070d18"/>`;
    return svg(defs, body);
  },

  retrowave() {
    const r = rng(97);
    const horizon = 640, cx = W / 2;
    let grid = "";
    for (let k = 1; k < 26; k++) { const y = horizon + (k * k * 0.7); if (y > H) break; grid += `M0 ${f(y)}H${W}`; }
    for (let i = -24; i <= 24; i++) grid += `M${f(cx + i * 22)} ${horizon}L${f(cx + i * 260)} ${H + 40}`;
    let bars = "";
    for (let k = 0; k < 7; k++) { const y = 470 + k * 34, h = 3 + k * 2.6; bars += `<rect x="0" y="${f(y)}" width="${W}" height="${f(h)}" fill="#000"/>`; }
    // Mountains either side of the sun, sinking to the horizon towards the middle.
    const pts = ridge(r, { y: horizon - 90, amp: 170, rough: 0.55, steps: 6 });
    const left = pts.filter(([x]) => x < cx - 360).map(([x, y]) => [x, Math.min(horizon, y + Math.max(0, x - (cx - 760)) * 0.3)]);
    const right = pts.filter(([x]) => x > cx + 360).map(([x, y]) => [x, Math.min(horizon, y + Math.max(0, cx + 760 - x) * 0.3)]);
    const mPath = (side, list) => `M${side < 0 ? -60 : cx + 360} ${horizon}${line(list).replace(/^M/, "L")}L${side < 0 ? cx - 360 : W + 60} ${horizon}Z`;
    return svg(
      vgrad("sky", [[0, "#0b0221"], [0.5, "#2b0b4e"], [0.82, "#7c1b6f"], [1, "#ff4f8b"]]) +
        vgrad("sun", [[0, "#ffe259"], [0.55, "#ff8a4c"], [1, "#ff2f92"]]) +
        vgrad("ground", [[0, "#2a0640"], [1, "#0b0118"]]) + blur("glow", 6) + blur("haze", 40) +
        `<mask id="bars"><rect width="${W}" height="${H}" fill="#fff"/>${bars}</mask>`,
      `<rect width="${W}" height="${horizon}" fill="url(#sky)"/>${stars(r, 160, { bottom: 420 })}
      <circle cx="${cx}" cy="${horizon - 120}" r="300" fill="#ff4f8b" opacity="0.35" filter="url(#haze)"/>
      <circle cx="${cx}" cy="${horizon - 120}" r="230" fill="url(#sun)" mask="url(#bars)"/>
      <path d="${mPath(-1, left)}${mPath(1, right)}" fill="#1a0533" stroke="#ff5fb8" stroke-width="2" stroke-opacity="0.6"/>
      <rect y="${horizon}" width="${W}" height="${H - horizon}" fill="url(#ground)"/>
      <path d="${grid}" stroke="#ff3fb4" stroke-width="5" opacity="0.35" filter="url(#glow)"/><path d="${grid}" stroke="#ff7ad1" stroke-width="1.6" opacity="0.85"/>
      <rect y="${horizon - 2}" width="${W}" height="4" fill="#ffd1f0" opacity="0.8" filter="url(#glow)"/>`
    );
  },
};

// ---- The list ---------------------------------------------------------------------------------

const DRAWN = [
  { id: 1, key: "dusk", name: "Dusk hills" }, // the first wallpaper, drawn by hand; its palette is the Glass theme's own
  { id: 2, key: "aurora", name: "Aurora lake" },
  { id: 3, key: "dunes", name: "Dunes at sunset" },
  { id: 4, key: "tide", name: "Tide at dawn" },
  { id: 5, key: "neon", name: "Neon skyline" },
  { id: 6, key: "nebula", name: "Nebula" },
  { id: 7, key: "pines", name: "Pines in fog" },
  { id: 8, key: "bloom", name: "Bloom" },
  { id: 9, key: "ember", name: "Ember" },
  { id: 10, key: "lagoon", name: "Lagoon" },
  { id: 11, key: "peaks", name: "Moonlit peaks" },
  { id: 12, key: "retrowave", name: "Retrowave" },
];
const PHOTOS = [
  { id: 13, key: "milky-way", name: "Milky Way", unsplash: "1419242902214-272b3f66ee7a" },
  { id: 14, key: "deep-space", name: "Deep space", unsplash: "1462331940025-496dfbfc7564" },
  { id: 15, key: "northern-lights", name: "Northern lights", unsplash: "1483347756197-71ef80e95f73" },
  { id: 16, key: "glacier-lake", name: "Glacier lake", unsplash: "1493246507139-91e8fad9978e" },
  { id: 17, key: "lone-tree", name: "Lone tree", unsplash: "1494500764479-0c8f2919a3d8" },
  { id: 18, key: "golden-haze", name: "Golden haze", unsplash: "1500964757637-c85e8a162699" },
  { id: 19, key: "above-clouds", name: "Above the clouds", unsplash: "1506905925346-21bda4d32df4" },
  { id: 20, key: "neon-street", name: "Neon street", unsplash: "1519608487953-e999c86e7455" },
  { id: 21, key: "night-peaks", name: "Night peaks", unsplash: "1519681393784-d120267933ba" },
  { id: 22, key: "lavender", name: "Lavender", unsplash: "1532274402911-5a369e4c4bb5" },
  { id: 23, key: "canyon", name: "Canyon", unsplash: "1509316785289-025f5b846b35" },
  { id: 24, key: "misty-pines", name: "Misty pines", unsplash: "1418065460487-3e41a6c84dc5" },
];

const EDGE = ["C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe", "C:/Program Files/Microsoft/Edge/Application/msedge.exe"].find((p) => fs.existsSync(p));

// A drawn scene as Edge renders it, at 2560x1440. Shipped as a picture, not as the SVG: VS Code
// would redraw the SVG's blurs and noise at every size the window passes through.
function render(svgFile, png, profile) {
  if (!EDGE) throw new Error("Edge is needed to render the drawn wallpapers");
  const args = ["--headless=new", "--disable-gpu", "--hide-scrollbars", "--no-first-run", "--no-default-browser-check", `--user-data-dir=${profile}`,
    `--window-size=${W},${H}`, "--force-device-scale-factor=1.3333334", `--screenshot=${png}`, "file:///" + svgFile.replace(/\\/g, "/")];
  for (let attempt = 1; ; attempt++) {
    try {
      execFileSync(EDGE, args, { stdio: "ignore", timeout: 90000 });
      if (fs.existsSync(png)) return;
    } catch (e) {
      if (attempt >= 3) throw new Error(`Edge could not render ${path.basename(svgFile)}: ${e.message}`);
    }
  }
}

async function main() {
  fs.mkdirSync(OUT, { recursive: true });
  fs.mkdirSync(SRC, { recursive: true });
  for (const [key, draw] of Object.entries(SCENES)) fs.writeFileSync(path.join(SRC, `${key}.svg`), draw());
  console.log(`drew ${Object.keys(SCENES).length} scenes`);
  if (process.argv.includes("--drawn")) return;

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "pv-wallpapers-"));
  const list = [];
  try {
    for (const w of DRAWN) {
      const file = `${w.key}.jpg`, png = path.join(tmp, `${w.key}.png`);
      render(path.join(SRC, `${w.key}.svg`), png, path.join(tmp, "edge"));
      const { pixels } = await glass.readImage(png, path.join(OUT, file), { maxWidth: 2560, quality: 85 });
      // Dusk keeps the Glass theme's hand-picked palette, so the look is unchanged by default.
      const pal = w.id === 1
        ? { p: LOOKS.glass, glass: { ink: "#10202e", tint: "#10202e66", tintDeep: "#0a162280", accent: LOOKS.glass.accent, accent2: LOOKS.glass.accent2 } }
        : glass.paletteFromPixels(pixels);
      list.push({ id: w.id, key: w.key, name: w.name, kind: "drawn", file, ...pal });
      console.log(`drawn  ${w.id}  ${w.name}`);
    }
    for (const w of PHOTOS) {
      const file = `${w.key}.jpg`, dest = path.join(OUT, file);
      // Fetched at full quality and saved smaller: behind frosted glass, detail barely shows.
      let pixels;
      if (!fs.existsSync(dest)) {
        const res = await fetch(`https://images.unsplash.com/photo-${w.unsplash}?w=2560&q=92&fm=jpg`, { signal: AbortSignal.timeout(60000) });
        if (!res.ok) throw new Error(`${w.name}: ${res.status}`);
        const raw = path.join(tmp, file);
        fs.writeFileSync(raw, Buffer.from(await res.arrayBuffer()));
        pixels = (await glass.readImage(raw, dest, { maxWidth: 2560, quality: 72 })).pixels;
      } else {
        pixels = (await glass.readImage(dest)).pixels;
      }
      list.push({ id: w.id, key: w.key, name: w.name, kind: "photo", file, source: `https://images.unsplash.com/photo-${w.unsplash}`, ...glass.paletteFromPixels(pixels) });
      console.log(`photo  ${w.id}  ${w.name}`);
    }
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
  fs.writeFileSync(path.join(OUT, "wallpapers.json"), JSON.stringify(list, null, 1) + "\n");
  fs.writeFileSync(
    path.join(OUT, "CREDITS.md"),
    `# Glass wallpapers\n\nThe drawn wallpapers are made for this repository by \`looks/make-wallpapers.js\`, from the SVG scenes it writes to \`looks/wallpaper-src/\`.\n\n` +
      `The photos are from [Unsplash](https://unsplash.com), under the [Unsplash License](https://unsplash.com/license):\n\n` +
      PHOTOS.map((w) => `- ${w.name} (\`${w.key}.jpg\`): https://images.unsplash.com/photo-${w.unsplash}`).join("\n") + "\n"
  );
  console.log(`wrote wallpapers.json (${list.length})`);
}

main().catch((e) => { console.error(e.message); process.exit(1); });
