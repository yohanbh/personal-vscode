// "Personal: Glass Wallpaper": the Glass look's wallpapers in a list that shows each one as you
// move through it, with your own pictures under them and a way to add more. Choosing one writes
// its colours (glass.js customizations()) into the user settings under "[Look: Glass]", which
// recolours the panes, the code and the Claude chat and switches the picture, all without a
// reload. Escape puts back what was there.
//
// Your own pictures are kept in the extension's global storage (wallpapers/custom-NN.jpg and
// custom.json with their palettes) and copied into VS Code's folder beside the built-in ones.

const vscode = require("vscode");
const fs = require("fs");
const path = require("path");
const glass = require("./glass");
const installer = require("./install");

const SETTINGS = ["workbench.colorCustomizations", "editor.tokenColorCustomizations", "editor.semanticTokenColorCustomizations"];
const NEXT_SLOT = "glass.nextSlot"; // globalState: where the search for a free slot starts
const FIRST = () => glass.builtins()[0]; // Dusk hills: the theme's own colours

const config = () => vscode.workspace.getConfiguration();
const storeDir = (context) => path.join(context.globalStorageUri.fsPath, "wallpapers");
const codeOf = (entry) => (entry.slot ? glass.idColor(entry.slot, true) : glass.idColor(entry.id));

function customs(context) {
  try {
    return JSON.parse(fs.readFileSync(path.join(storeDir(context), "custom.json"), "utf8"));
  } catch {
    return [];
  }
}
function saveCustoms(context, list) {
  fs.mkdirSync(storeDir(context), { recursive: true });
  fs.writeFileSync(path.join(storeDir(context), "custom.json"), JSON.stringify(list, null, 1));
}

// Your pictures into VS Code's folder. install.js replaces that folder whenever it installs, so
// looks.js calls this after every install too.
function syncCustom(context) {
  installer.syncWallpapers(vscode.env.appRoot, customs(context).map((c) => path.join(storeDir(context), glass.customFile(c.slot))));
}

// The Glass entries of the three settings, in SETTINGS order; undefined where there is none.
const glassValues = () => SETTINGS.map((k) => config().inspect(k)?.globalValue?.[glass.SCOPE]);

async function writeGlass(values) {
  for (let i = 0; i < SETTINGS.length; i++) {
    const all = { ...(config().inspect(SETTINGS[i])?.globalValue || {}) };
    if (values[i] === undefined) {
      if (!(glass.SCOPE in all)) continue;
      delete all[glass.SCOPE];
    } else {
      all[glass.SCOPE] = values[i];
    }
    await config().update(SETTINGS[i], Object.keys(all).length ? all : undefined, vscode.ConfigurationTarget.Global);
  }
}

// The first wallpaper is the theme as it ships, so choosing it just clears the Glass entries.
const apply = (entry) => {
  if (!entry.slot && entry.id === FIRST().id) return writeGlass([undefined, undefined, undefined]);
  const values = glass.customizations(entry);
  return writeGlass(SETTINGS.map((k) => values[k]));
};
const currentCode = () => glassValues()[0]?.["personalVscode.glassWallpaper"] || codeOf(FIRST());
const clearGlass = () => writeGlass([undefined, undefined, undefined]);

// The settings hold the colours glass.js made when the wallpaper was picked. Make them again, so
// an update that changes the looks' colours reaches the wallpaper already chosen too.
const canon = (v) => (Array.isArray(v) ? v.map(canon) : v && typeof v === "object"
  ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, canon(v[k])])) : v);
async function refreshGlass(context) {
  const saved = glassValues();
  const code = saved[0]?.["personalVscode.glassWallpaper"];
  const entry = code && [...glass.builtins(), ...customs(context)].find((e) => codeOf(e) === code);
  if (!entry) return;
  const values = glass.customizations(entry);
  const fresh = SETTINGS.map((k) => values[k]);
  if (JSON.stringify(canon(fresh)) !== JSON.stringify(canon(saved))) await writeGlass(fresh);
}

// A slot no picture uses, starting after the last one handed out: a slot freed this session is
// not reused at once, since the window may still hold its old picture.
function freeSlot(context, list) {
  const used = new Set(list.map((c) => c.slot));
  const start = context.globalState.get(NEXT_SLOT, 1);
  for (let k = 0; k < glass.CUSTOM_SLOTS; k++) {
    const slot = ((start - 1 + k) % glass.CUSTOM_SLOTS) + 1;
    if (!used.has(slot)) {
      context.globalState.update(NEXT_SLOT, (slot % glass.CUSTOM_SLOTS) + 1);
      return slot;
    }
  }
  return 0;
}

async function addPictures(context) {
  const uris = await vscode.window.showOpenDialog({
    canSelectMany: true, openLabel: "Add", title: "Add pictures to the Glass look",
    filters: { Pictures: ["jpg", "jpeg", "jfif", "png", "webp", "bmp", "gif", "tif", "tiff", "heic", "avif"] },
  });
  if (!uris?.length) return;
  const list = customs(context);
  const added = [];
  await vscode.window.withProgress({ location: vscode.ProgressLocation.Notification, title: "Adding to the Glass look" }, async (progress) => {
    for (const uri of uris) {
      const slot = freeSlot(context, list);
      if (!slot) {
        vscode.window.showWarningMessage(`The Glass look keeps up to ${glass.CUSTOM_SLOTS} of your own pictures. Remove one to add more.`);
        break;
      }
      progress.report({ message: path.basename(uri.fsPath) });
      fs.mkdirSync(storeDir(context), { recursive: true });
      try {
        const { pixels } = await glass.readImage(uri.fsPath, path.join(storeDir(context), glass.customFile(slot)), { maxWidth: 3840, quality: 85 });
        const entry = { slot, name: path.parse(uri.fsPath).name, from: uri.fsPath, ...glass.paletteFromPixels(pixels) };
        list.push(entry);
        added.push(entry);
        saveCustoms(context, list);
      } catch (e) {
        vscode.window.showErrorMessage(`Couldn't add ${path.basename(uri.fsPath)}: ${e.message}`);
      }
    }
  });
  if (!added.length) return;
  syncCustom(context);
  const last = added[added.length - 1];
  await apply(last);
  const names = added.map((e) => e.name).join(", ");
  vscode.window.showInformationMessage(`Added ${names} to the Glass look, which now shows ${last.name}.`);
}

function removePicture(context, entry) {
  saveCustoms(context, customs(context).filter((c) => c.slot !== entry.slot));
  fs.rmSync(path.join(storeDir(context), glass.customFile(entry.slot)), { force: true });
  syncCustom(context);
}

async function pickWallpaper(context, ensureInstalled) {
  if (config().get("workbench.colorTheme") !== glass.THEME) {
    // looks.js sees the theme change and installs the looks and sets the fonts.
    await config().update("workbench.colorTheme", glass.THEME, vscode.ConfigurationTarget.Global);
  } else {
    await ensureInstalled();
  }
  syncCustom(context);

  let before = glassValues();
  const qp = vscode.window.createQuickPick();
  qp.title = "Glass Wallpaper";
  qp.placeholder = "Move through the list to see each one; Enter keeps it, Escape goes back";
  const ADD = { label: "$(add) Add your own pictures…", add: true, alwaysShow: true };
  const trash = { iconPath: new vscode.ThemeIcon("trash"), tooltip: "Remove this picture" };
  const sep = (label) => ({ label, kind: vscode.QuickPickItemKind.Separator });
  const build = () => {
    const now = currentCode();
    const item = (entry) => ({ label: entry.name, description: codeOf(entry) === now ? "current" : "", entry, buttons: entry.slot ? [trash] : [] });
    const list = glass.builtins(), mine = customs(context);
    return [
      ADD,
      sep("Drawn"), ...list.filter((w) => w.kind === "drawn").map(item),
      sep("Photos"), ...list.filter((w) => w.kind !== "drawn").map(item),
      ...(mine.length ? [sep("Your pictures"), ...mine.map(item)] : []),
    ];
  };
  qp.items = build();
  const current = qp.items.find((i) => i.entry && codeOf(i.entry) === currentCode());
  if (current) qp.activeItems = [current];

  // Each preview waits a moment, so holding an arrow key doesn't write the settings for every row
  // passed; writes are queued so they never overlap.
  let shown = currentCode(), timer, queue = Promise.resolve(), done = false;
  const enqueue = (fn) => (queue = queue.then(fn).catch((e) => vscode.window.showErrorMessage(`Glass wallpaper: ${e.message}`)));
  qp.onDidChangeActive(([i]) => {
    clearTimeout(timer);
    if (!i?.entry || codeOf(i.entry) === shown) return;
    timer = setTimeout(() => {
      shown = codeOf(i.entry);
      enqueue(() => apply(i.entry));
    }, 150);
  });
  qp.onDidAccept(async () => {
    const i = qp.activeItems[0];
    if (!i) return;
    clearTimeout(timer);
    done = true;
    qp.busy = true;
    if (i.add) {
      await enqueue(() => writeGlass(before));
      qp.hide();
      await addPictures(context);
      return;
    }
    await enqueue(() => apply(i.entry));
    qp.hide();
  });
  qp.onDidTriggerItemButton(async ({ item }) => {
    const gone = codeOf(item.entry);
    removePicture(context, item.entry);
    // Never go back to, or stay on, a picture that is gone.
    if (before[0]?.["personalVscode.glassWallpaper"] === gone) before = [undefined, undefined, undefined];
    if (shown === gone) {
      shown = codeOf(FIRST());
      await enqueue(() => apply(FIRST()));
    }
    qp.items = build();
  });
  qp.onDidHide(async () => {
    clearTimeout(timer);
    if (!done) await enqueue(() => writeGlass(before));
    qp.dispose();
  });
  qp.show();
}

module.exports = { pickWallpaper, syncCustom, clearGlass, refreshGlass };
