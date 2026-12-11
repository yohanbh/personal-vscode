// personal-vscode: my VS Code in one extension. Each part lives in its own folder and is
// turned on here; one part failing to start must not stop the others.
//
//   looks/    four switchable looks: themes plus the shapes and fonts install.js puts into VS Code.
//   claude/   Claude Code adjustments: the Claude maps (claude/viewer) run here;
//             the panel patches (claude/patch-panel.js) are applied by the patch watcher.

const parts = [
  ["looks", () => require("./looks/looks")],
  ["claude viewer", () => require("./claude/viewer/extension")],
];

function activate(context) {
  for (const [name, load] of parts) {
    try {
      load().activate(context);
    } catch (e) {
      console.error(`personal-vscode: ${name} failed to start:`, e);
    }
  }
}

module.exports = { activate };
