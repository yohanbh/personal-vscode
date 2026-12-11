// A look's colour theme from its palette: every workbench colour and the syntax colours. Used by
// make-themes.js to write looks/themes/, and by glass.js to recolour the Glass look to match its
// wallpaper while VS Code runs.
//
// The palette's keys: bg panel raised fg dim line accent accent2 onAccent sel selFg selDim hover
// status statusFg lineHl, the syntax colours kw str fn num com typ vari err, and optionally solid
// (menus and pickers, when panel is see-through) and titleBar.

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
    "editorWidget.background": solid, "editorWidget.border": p.line, "editorSuggestWidget.background": solid, "editorSuggestWidget.border": p.line, "editorSuggestWidget.selectedBackground": p.accent, "editorSuggestWidget.selectedForeground": p.onAccent, "editorSuggestWidget.focusHighlightForeground": p.onAccent, "editorSuggestWidget.selectedIconForeground": p.onAccent,
    "editorHoverWidget.background": solid, "editorHoverWidget.border": p.line, "editorGutter.background": "#00000000",
    "editorError.foreground": p.err, "editorWarning.foreground": p.accent2, "editorInfo.foreground": p.fn,
    "minimap.background": "#00000000", "scrollbar.shadow": "#00000000", "scrollbarSlider.background": p.dim + "33", "scrollbarSlider.hoverBackground": p.dim + "55", "scrollbarSlider.activeBackground": p.accent + "66",
    "input.background": p.raised, "input.foreground": p.fg, "input.border": p.line, "input.placeholderForeground": p.dim, "inputOption.activeBorder": p.accent,
    "dropdown.background": solid, "dropdown.border": p.line, "dropdown.foreground": p.fg,
    "button.background": p.accent, "button.foreground": p.onAccent, "button.hoverBackground": p.accent + "dd", "button.secondaryBackground": p.raised, "button.secondaryForeground": p.fg,
    "badge.background": p.accent, "badge.foreground": p.onAccent, "activityBarBadge.background": p.accent, "activityBarBadge.foreground": p.onAccent,
    "progressBar.background": p.accent,
    // The focused row of a picker or the suggest list is filled with the accent, which is also the
    // colour of the letters matching what you typed (and, in some looks, of the selection's icons);
    // on that row they take the row's own colour.
    "quickInput.background": solid, "quickInput.foreground": p.fg, "quickInputList.focusBackground": p.accent, "quickInputList.focusForeground": p.onAccent, "quickInputList.focusHighlightForeground": p.onAccent, "quickInputList.focusIconForeground": p.onAccent, "quickInputTitle.background": p.raised, "pickerGroup.foreground": p.accent2, "pickerGroup.border": p.line,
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

module.exports = { theme };
