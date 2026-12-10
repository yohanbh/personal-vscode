// The Claude maps: the live map of the newest Claude Code session in a window of its own, and the
// agent map terminal app. The live map is fed from the transcripts on disk by mapfeed.js, in a
// worker thread (see worker.js), so nothing here depends on the Claude Code extension's internals,
// and its updates cannot break it.

const vscode = require("vscode");
const crypto = require("crypto");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { Worker } = require("worker_threads");

function activate(context) {
  const worker = new Worker(path.join(__dirname, "worker.js"));
  worker.on("message", (m) => {
    if (m.map) mapPanel?.webview.postMessage(m.map);
    if (m.error) console.error(`[claude-map] ${m.error}`);
  });
  worker.on("error", (e) => console.error("[claude-map]", e));

  // The live map of the newest Claude Code session, drawn with lot-map's own code (see mapview.js),
  // in a window of its own that can go on another monitor.
  let mapPanel;
  const popOutMap = async () => {
    if (mapPanel) return mapPanel.reveal();
    const root = vscode.Uri.file(__dirname);
    mapPanel = vscode.window.createWebviewPanel("claudeMap", "Claude Map", vscode.ViewColumn.Active, {
      enableScripts: true,
      retainContextWhenHidden: true,
      localResourceRoots: [root],
    });
    const nonce = crypto.randomBytes(16).toString("hex");
    mapPanel.webview.html = fs
      .readFileSync(path.join(__dirname, "map.html"), "utf8")
      .replace(/\{\{nonce\}\}/g, nonce)
      .replace(/\{\{csp\}\}/g, mapPanel.webview.cspSource)
      .replace(/\{\{view\}\}/g, mapPanel.webview.asWebviewUri(vscode.Uri.joinPath(root, "mapview.js")).toString());
    // The page may load again (moving it to another window can reload it); each time it is ready,
    // the worker replays the session to it from the start.
    mapPanel.webview.onDidReceiveMessage((m) => {
      if (!m.ready) return;
      mapPanel.webview.postMessage({ contextWindow: vscode.workspace.getConfiguration("claudeMap").get("contextWindow") });
      worker.postMessage({ map: true });
    });
    mapPanel.onDidDispose(() => {
      mapPanel = undefined;
      worker.postMessage({ map: false });
    });
    await vscode.commands.executeCommand("workbench.action.moveEditorToNewWindow");
  };

  // agent map (https://github.com/yohanbh/agentmap): a terminal app showing the board, agents and
  // tokens of every Claude session. Like the map above, it opens in a window of its own. Here it is
  // the Linux build in ~/.cargo/bin, so on Windows it runs inside WSL.
  let agentMap;
  const openAgentMap = async () => {
    if (agentMap) return agentMap.show();
    const bin = path.join(os.homedir(), ".cargo", "bin", "agentmap");
    if (process.platform !== "win32" && !fs.existsSync(bin)) {
      return vscode.window.showErrorMessage("agent map isn't installed. Run: cargo install --git https://github.com/yohanbh/agentmap");
    }
    // Made in the terminal panel, then moved with the terminal's own command, which moves the
    // active terminal and nothing else. (Moving the active editor instead can catch whichever
    // editor still has focus, and a terminal already in the editor area cannot be moved this way.)
    agentMap = vscode.window.createTerminal({
      name: "agent map",
      iconPath: new vscode.ThemeIcon("type-hierarchy"),
      location: vscode.TerminalLocation.Panel,
      ...(process.platform === "win32" ? { shellPath: "wsl.exe", shellArgs: ["~/.cargo/bin/agentmap"] } : { shellPath: bin }),
    });
    agentMap.show();
    for (let i = 0; i < 40 && vscode.window.activeTerminal !== agentMap; i++) await new Promise((r) => setTimeout(r, 50));
    if (vscode.window.activeTerminal === agentMap) await vscode.commands.executeCommand("workbench.action.terminal.moveIntoNewWindow");
  };
  // agent map's pages switch with Ctrl+1 and Ctrl+2, which VS Code keeps for its editor groups.
  // While agent map's terminal has focus, the keybindings in package.json send them on, as the
  // terminal would with the kitty keyboard protocol; this keeps their condition up to date.
  const focused = () => vscode.commands.executeCommand("setContext", "claudeMap.agentMapFocused", agentMap !== undefined && vscode.window.activeTerminal === agentMap);

  context.subscriptions.push(
    vscode.commands.registerCommand("claudeMap.popOut", popOutMap),
    vscode.commands.registerCommand("claudeMap.agentMap", openAgentMap),
    vscode.window.onDidCloseTerminal((t) => {
      if (t === agentMap) agentMap = undefined;
      focused();
    }),
    vscode.window.onDidChangeActiveTerminal(focused),
    { dispose: () => worker.terminate() },
  );
}

module.exports = { activate };
