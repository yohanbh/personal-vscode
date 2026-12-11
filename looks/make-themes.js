#!/usr/bin/env node
// Writes the four looks' colour themes (looks/themes/<id>.json) from one palette each. The
// colours live here; the shapes, fonts and textures are in looks/css/. After changing a palette:
//
//   node looks/make-themes.js

const fs = require("fs");
const path = require("path");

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

function theme(p) {
  const solid = p.solid || p.panel;
  const colors = {
    "foreground": p.fg, "descriptionForeground": p.dim, "disabledForeground": p.dim, "errorForeground": p.err,
    "focusBorder": p.accent, "contrastBorder": "#00000000", "icon.foreground": p.dim, "selection.background": p.sel,
    "widget.border": p.line, "widget.shadow": "#00000066", "sash.hoverBorder": p.accent, "textLink.foreground": p.accent2, "textLink.activeForeground": p.accent,
    "window.activeBorder": p.line, "window.inactiveBorder": p.line,
    "titleBar.activeBackground": p.titleBar || p.status, "titleBar.activeForeground": p.fg, "titleBar.inactiveBackground": p.titleBar || p.status, "titleBar.inactiveForeground": p.dim, "titleBar.border": "#00000000",
    "commandCenter.background": p.raised, "commandCenter.foreground": p.dim, "commandCenter.activeBackground": p.hover, "commandCenter.border": p.line, "commandCenter.activeBorder": p.accent,
    "menubar.selectionBackground": p.hover, "menu.background": solid, "menu.foreground": p.fg, "menu.selectionBackground": p.accent, "menu.selectionForeground": p.onAccent, "menu.border": p.line, "menu.separatorBackground": p.line,
    "activityBar.background": p.panel, "activityBar.foreground": p.fg,
    "sideBar.background": p.panel, "sideBar.foreground": p.fg, "sideBar.border": "#00000000", "sideBarTitle.foreground": p.dim,
    "sideBarSectionHeader.background": "#00000000", "sideBarSectionHeader.foreground": p.dim, "sideBarSectionHeader.border": "#00000000",
    "list.activeSelectionBackground": p.sel, "list.activeSelectionForeground": p.selFg, "list.activeSelectionIconForeground": p.selFg,
    "list.inactiveSelectionBackground": p.selDim, "list.inactiveSelectionForeground": p.fg, "list.hoverBackground": p.hover, "list.hoverForeground": p.fg,
    "list.focusOutline": "#00000000", "list.inactiveFocusOutline": "#00000000", "list.highlightForeground": p.accent, "list.errorForeground": p.err, "list.warningForeground": p.accent2,
    "tree.indentGuidesStroke": p.line, "tree.inactiveIndentGuidesStroke": p.line,
    "editorGroupHeader.tabsBackground": "#00000000", "editorGroupHeader.tabsBorder": "#00000000", "editorGroupHeader.noTabsBackground": "#00000000", "editorGroup.border": "#00000000", "editorGroup.dropBackground": p.selDim,
    "tab.activeBackground": p.bg, "tab.inactiveBackground": "#00000000", "tab.unfocusedActiveBackground": p.bg, "tab.activeForeground": p.fg, "tab.inactiveForeground": p.dim,
    "tab.unfocusedActiveForeground": p.fg, "tab.unfocusedInactiveForeground": p.dim, "tab.border": "#00000000", "tab.activeBorder": "#00000000", "tab.activeBorderTop": p.accent, "tab.unfocusedActiveBorderTop": p.line, "tab.hoverBackground": p.hover,
    "breadcrumb.foreground": p.dim, "breadcrumb.focusForeground": p.fg, "breadcrumb.activeSelectionForeground": p.accent, "breadcrumbPicker.background": solid,
    "editor.background": p.bg, "editor.foreground": p.fg, "editorLineNumber.foreground": p.com, "editorLineNumber.activeForeground": p.accent,
    "editorCursor.foreground": p.accent, "editor.selectionBackground": p.sel === p.accent ? p.accent + "44" : p.sel, "editor.inactiveSelectionBackground": p.selDim,
    "editor.lineHighlightBackground": p.lineHl, "editor.lineHighlightBorder": "#00000000", "editor.findMatchBackground": p.accent2 + "55", "editor.findMatchHighlightBackground": p.accent2 + "2a",
    "editorIndentGuide.background1": p.line, "editorIndentGuide.activeBackground1": p.dim, "editorWhitespace.foreground": p.line, "editorRuler.foreground": p.line,
    "editorBracketMatch.background": p.accent + "22", "editorBracketMatch.border": p.accent + "88",
    "editorWidget.background": solid, "editorWidget.border": p.line, "editorSuggestWidget.background": solid, "editorSuggestWidget.border": p.line, "editorSuggestWidget.selectedBackground": p.accent, "editorSuggestWidget.selectedForeground": p.onAccent,
    "editorHoverWidget.background": solid, "editorHoverWidget.border": p.line, "editorGutter.background": "#00000000",
    "editorError.foreground": p.err, "editorWarning.foreground": p.accent2, "editorInfo.foreground": p.fn,
    "minimap.background": "#00000000", "scrollbar.shadow": "#00000000", "scrollbarSlider.background": p.dim + "33", "scrollbarSlider.hoverBackground": p.dim + "55", "scrollbarSlider.activeBackground": p.accent + "66",
    "input.background": p.raised, "input.foreground": p.fg, "input.border": p.line, "input.placeholderForeground": p.dim, "inputOption.activeBorder": p.accent,
    "dropdown.background": solid, "dropdown.border": p.line, "dropdown.foreground": p.fg,
    "button.background": p.accent, "button.foreground": p.onAccent, "button.hoverBackground": p.accent + "dd", "button.secondaryBackground": p.raised, "button.secondaryForeground": p.fg,
    "badge.background": p.accent, "badge.foreground": p.onAccent, "activityBarBadge.background": p.accent, "activityBarBadge.foreground": p.onAccent,
    "progressBar.background": p.accent,
    "quickInput.background": solid, "quickInput.foreground": p.fg, "quickInputList.focusBackground": p.accent, "quickInputList.focusForeground": p.onAccent, "quickInputTitle.background": p.raised, "pickerGroup.foreground": p.accent2, "pickerGroup.border": p.line,
    "keybindingLabel.background": p.raised, "keybindingLabel.foreground": p.fg, "keybindingLabel.border": p.line, "keybindingLabel.bottomBorder": p.line,
    "notifications.background": solid, "notifications.foreground": p.fg, "notifications.border": p.line, "notificationCenterHeader.background": p.raised, "notificationToast.border": p.line,
    "panel.background": p.panel, "panel.border": p.line, "panelTitle.activeForeground": p.fg, "panelTitle.inactiveForeground": p.dim, "panelTitle.activeBorder": p.accent,
    "statusBar.background": p.status, "statusBar.foreground": p.statusFg, "statusBar.border": "#00000000", "statusBar.noFolderBackground": p.status, "statusBar.debuggingBackground": p.accent2, "statusBar.debuggingForeground": p.onAccent,
    "statusBarItem.hoverBackground": p.hover, "statusBarItem.remoteBackground": "#00000000", "statusBarItem.remoteForeground": p.statusFg, "statusBarItem.errorBackground": p.err, "statusBarItem.prominentBackground": p.raised,
    "terminal.background": p.bg, "terminal.foreground": p.fg, "terminalCursor.foreground": p.accent, "terminal.selectionBackground": p.accent + "44",
    "terminal.ansiBlack": p.raised, "terminal.ansiRed": p.err, "terminal.ansiGreen": p.str, "terminal.ansiYellow": p.accent2, "terminal.ansiBlue": p.fn, "terminal.ansiMagenta": p.typ, "terminal.ansiCyan": p.accent, "terminal.ansiWhite": p.fg,
    "terminal.ansiBrightBlack": p.dim, "terminal.ansiBrightRed": p.err, "terminal.ansiBrightGreen": p.str, "terminal.ansiBrightYellow": p.accent2, "terminal.ansiBrightBlue": p.fn, "terminal.ansiBrightMagenta": p.typ, "terminal.ansiBrightCyan": p.accent, "terminal.ansiBrightWhite": "#ffffff",
    "gitDecoration.modifiedResourceForeground": p.accent2, "gitDecoration.untrackedResourceForeground": p.str, "gitDecoration.deletedResourceForeground": p.err, "gitDecoration.ignoredResourceForeground": p.com, "gitDecoration.addedResourceForeground": p.str,
    "diffEditor.insertedTextBackground": p.str + "22", "diffEditor.removedTextBackground": p.err + "22",
    "chat.requestBackground": p.raised, "chat.requestBorder": p.line,
  };
  const tok = (scope, foreground, fontStyle) => ({ scope, settings: fontStyle ? { foreground, fontStyle } : { foreground } });
  return {
    $schema: "vscode://schemas/color-theme",
    name: p.label,
    type: "dark",
    semanticHighlighting: true,
    colors,
    tokenColors: [
      tok(["comment", "punctuation.definition.comment"], p.com, "italic"),
      tok(["keyword", "storage", "storage.type", "keyword.control", "keyword.operator.new", "keyword.operator.expression"], p.kw),
      tok(["string", "string.quoted", "string.template", "punctuation.definition.string"], p.str),
      tok(["constant.numeric", "constant.language", "constant.character", "support.constant"], p.num),
      tok(["entity.name.function", "support.function", "meta.function-call entity.name.function", "variable.function"], p.fn),
      tok(["entity.name.type", "entity.name.class", "support.type", "support.class", "entity.other.inherited-class", "support.variable"], p.typ),
      tok(["variable", "variable.other", "variable.parameter", "meta.definition.variable"], p.vari),
      tok(["entity.name.tag", "markup.heading"], p.kw),
      tok(["entity.other.attribute-name", "support.type.property-name", "meta.object-literal.key"], p.fn),
      tok(["keyword.operator", "punctuation", "meta.brace"], p.dim),
      tok(["markup.bold"], p.accent2, "bold"),
      tok(["markup.italic"], p.typ, "italic"),
      tok(["markup.inline.raw", "markup.fenced_code"], p.str),
      tok(["invalid"], p.err),
    ],
    semanticTokenColors: { "function": p.fn, "method": p.fn, "class": p.typ, "type": p.typ, "interface": p.typ, "parameter": p.vari, "property": p.vari, "variable.readonly": p.num, "namespace": p.typ },
  };
}

const dir = path.join(__dirname, "themes");
fs.mkdirSync(dir, { recursive: true });
for (const [id, p] of Object.entries(LOOKS)) {
  fs.writeFileSync(path.join(dir, `${id}.json`), JSON.stringify(theme(p), null, 2) + "\n");
  console.log(`looks/themes/${id}.json`);
}
