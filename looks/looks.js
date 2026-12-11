// The looks: four colour themes, each with its own shapes and fonts. The shapes and fonts live in
// stylesheets that install.js puts into VS Code itself and into the Claude chat (a theme can only
// set colours); this part keeps them installed and switches between the looks.
//
// A look is chosen by its colour theme, so "Personal: Switch Look" and the ordinary theme picker
// both work. Switching also sets the code font, which a theme cannot; the fonts in use before the
// first look are kept and put back when a theme that is not a look is chosen.
//
// Glass also has wallpapers to choose from, each recolouring the look to match (glass-picker.js).

const vscode = require("vscode");
const installer = require("./install");
const picker = require("./glass-picker");

const LOOKS = [
  { theme: "Look: Console", label: "Console", detail: "Text-mode frames, monospace everywhere, inverted selection", font: "'IBM Plex Mono', Consolas, monospace" },
  { theme: "Look: Pixel", label: "Pixel", detail: "Pixel fonts, notched pixel frames, HUD status slots", font: "'Departure Mono', Consolas, monospace" },
  { theme: "Look: Glass", label: "Glass", detail: "Frosted panes over a wallpaper (Personal: Glass Wallpaper picks it), floating status pills", font: "'JetBrains Mono', Consolas, monospace" },
  { theme: "Look: Cyberdeck", label: "Cyberdeck", detail: "Grid, corner brackets, labelled panels, scanlines", font: "'JetBrains Mono', Consolas, monospace" },
];
const FONT_KEYS = ["editor.fontFamily", "terminal.integrated.fontFamily"];
const BEFORE = "looks.before"; // globalState: { theme, fonts } from before the first look

const config = () => vscode.workspace.getConfiguration();
const lookOf = (theme) => LOOKS.find((l) => l.theme === theme);
const userValue = (key) => config().inspect(key)?.globalValue;
let extContext; // set in activate

// The Claude extension's webview folder, where the chat's styles go (see install.js).
const claudeWebview = () => {
  const ext = vscode.extensions.getExtension("Anthropic.claude-code");
  return ext && require("path").join(ext.extensionPath, "webview");
};

// Puts the stylesheets into VS Code and into the Claude chat when they are missing (first use,
// or an update of either) or older than this extension's copy, and says what it takes to see them.
async function ensureInstalled() {
  const app = vscode.env.appRoot;
  let result, chat;
  try {
    result = installer.install(app);
    if (extContext) picker.syncCustom(extContext); // your own Glass pictures, which install() does not keep
    const webview = claudeWebview();
    chat = webview ? installer.installChat(webview) : { changed: false };
  } catch (e) {
    vscode.window.showErrorMessage(`Couldn't install the looks: ${e.message}`);
    return;
  }
  if (!result.changed && !chat.changed) return;
  if (result.changed) {
    // VS Code keeps the stylesheet it loaded until it closes, so a window reload still shows the
    // old one. After the first install a reload would also warn that the installation is
    // corrupt: VS Code reads workbench.html's checksum only at startup.
    vscode.window.showInformationMessage(result.status === "missing"
      ? "The looks are installed into VS Code. Close and reopen VS Code to see them."
      : "The looks were updated. Close and reopen VS Code to see the change.");
  } else {
    // Only the Claude chat's styles changed, and the chat reloads its own.
    // Not awaited: whatever asked for the install (the wallpaper list, say) carries on meanwhile.
    vscode.window.showInformationMessage("The Claude chat's looks were updated. Reload the window to see the change.", "Reload Window").then((pick) => {
      if (pick) vscode.commands.executeCommand("workbench.action.reloadWindow");
    });
  }
}

async function applyFonts(look, state) {
  if (!state.get(BEFORE)) {
    await state.update(BEFORE, { theme: userValue("workbench.colorTheme"), fonts: Object.fromEntries(FONT_KEYS.map((k) => [k, userValue(k)])) });
  }
  for (const k of FONT_KEYS) {
    if (userValue(k) !== look.font) await config().update(k, look.font, vscode.ConfigurationTarget.Global);
  }
}

async function restoreFonts(state) {
  const before = state.get(BEFORE);
  if (!before) return;
  for (const k of FONT_KEYS) await config().update(k, before.fonts[k], vscode.ConfigurationTarget.Global);
  await state.update(BEFORE, undefined);
}

async function switchLook(state) {
  const current = config().get("workbench.colorTheme");
  const before = state.get(BEFORE);
  const items = LOOKS.map((l) => ({ label: l.label, description: l.theme === current ? "current" : "", detail: l.detail, look: l }));
  if (lookOf(current)) items.push({ label: "Off", detail: `Back to ${before?.theme || "the default theme"} and your own fonts`, off: true });
  const pick = await vscode.window.showQuickPick(items, { title: "Switch Look", placeHolder: "Pick a look" });
  if (!pick) return;
  if (pick.off) {
    const theme = before?.theme;
    await restoreFonts(state);
    await config().update("workbench.colorTheme", theme, vscode.ConfigurationTarget.Global);
    return;
  }
  await ensureInstalled();
  await applyFonts(pick.look, state);
  await config().update("workbench.colorTheme", pick.look.theme, vscode.ConfigurationTarget.Global);
}

function activate(context) {
  extContext = context;
  const state = context.globalState;
  context.subscriptions.push(
    vscode.commands.registerCommand("personalVscode.switchLook", () => switchLook(state)),
    vscode.commands.registerCommand("personalVscode.glassWallpaper", () => picker.pickWallpaper(context, ensureInstalled)),
    vscode.commands.registerCommand("personalVscode.removeLooks", async () => {
      const ok = await vscode.window.showWarningMessage("Take the looks back out of VS Code and the Claude chat? Their own files are restored; the themes stay listed but lose their shapes and fonts.", { modal: true }, "Remove");
      if (!ok) return;
      installer.restore(vscode.env.appRoot);
      const webview = claudeWebview();
      if (webview) installer.restoreChat(webview);
      await picker.clearGlass(); // the Glass wallpaper's colours in the settings
      if (lookOf(config().get("workbench.colorTheme"))) {
        const theme = state.get(BEFORE)?.theme;
        await restoreFonts(state);
        await config().update("workbench.colorTheme", theme, vscode.ConfigurationTarget.Global);
      }
      vscode.window.showInformationMessage("The looks are removed. Close and reopen VS Code to finish.");
    }),
    // A look picked through the ordinary theme picker gets its fonts too; leaving the looks puts
    // the earlier fonts back.
    vscode.workspace.onDidChangeConfiguration(async (e) => {
      if (!e.affectsConfiguration("workbench.colorTheme")) return;
      const look = lookOf(config().get("workbench.colorTheme"));
      if (look) {
        await ensureInstalled();
        await applyFonts(look, state);
      } else {
        await restoreFonts(state);
      }
    }),
  );
  // After a VS Code update the stylesheet is gone; put it back while a look is in use.
  if (lookOf(config().get("workbench.colorTheme"))) ensureInstalled();
  picker.refreshGlass(context).catch((e) => console.error("Couldn't refresh the Glass wallpaper's colours:", e));
}

module.exports = { activate };
