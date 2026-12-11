# personal_vscode

My own VS Code, as one extension (`yohanbh.personal-vscode`): its look, and my adjustments
to Claude Code.

| Folder | What it is |
| --- | --- |
| `extension.js`, `package.json` | The extension. `extension.js` starts each part. |
| `looks/` | Four switchable looks (below): colour themes, plus shapes and fonts put into VS Code. |
| `claude/patch-panel.js`, `claude/panel-helper.js` | Patches to the Claude Code panel (below). |
| `claude/viewer/` | The Claude maps (below). Runs inside the extension. |
| `tests/` | `node --test tests/panel-task-tree.test.js` |

Install or update the extension:

```sh
npx @vscode/vsce package --no-dependencies --skip-license
code --install-extension personal-vscode-0.2.0.vsix
```

## Looks

Four looks to switch between with **Personal: Switch Look** (Command Palette), or by picking
one of the `Look:` themes in the ordinary theme picker:

| Look | What it changes |
| --- | --- |
| Console | Thin frames with titles cut into the line, monospace everywhere, inverted selection, a bracketed status bar |
| Pixel | Pixel fonts, notched pixel-art frames, a dithered tab strip, square status slots |
| Glass | A wallpaper behind the window (24 to choose from, or your own), frosted rounded panes over it, the status bar as floating pills; the colours follow the wallpaper |
| Cyberdeck | A grid, corner brackets, `NAV // EXPLORER`-style labels, angled status compartments, scanlines |

**How it works.** A colour theme can only set colours, so each look is a theme
(`looks/themes/`, written by `node looks/make-themes.js`) plus rules in `looks/css/`.
`looks/install.js` copies those rules, the fonts and the wallpaper into VS Code's own folder
and links them from `workbench.html`. Every rule is scoped to its theme's class on the window,
so nothing changes unless a look is active, and switching is instant. Switching also sets the
editor and terminal font; the fonts from before the first look come back with **Off**.

**VS Code's checksum.** VS Code checks `workbench.html` against `product.json` and would
call the installation corrupt, so the installer updates that checksum too. VS Code reads it
only at startup: after the first install, close and reopen VS Code rather than reloading. The
same goes for later updates of the looks, since VS Code keeps the stylesheet it loaded until it
closes; the extension says so when it installs one.

**After a VS Code update** the files are replaced; the extension notices at startup while a
look is in use and installs them again. `node looks/install.js --status` reports the state,
`--restore` (or **Personal: Remove Looks from VS Code**) puts VS Code's files back.

**Versions.** The installed files, in VS Code and in the Claude chat, carry the version of the
extension that put them there. An older version never replaces a later one's: after you
install an update, the old copy keeps running until the window reloads, and switching looks
meanwhile would otherwise put its older styles back. `node looks/install.js --force` installs
over a later version's files anyway.

**Fonts.** IBM Plex Mono, Pixelify Sans, Silkscreen, Departure Mono, Inter, JetBrains Mono and
Oxanium, all under the SIL Open Font License (`looks/fonts/OFL.txt`), fetched by
`node looks/fetch-fonts.js`.

**The Claude chat** is a separate page inside VS Code that the rules above do not reach, so
each look has a second set of rules for it in `looks/chat/`: the same fonts, and the look's
own shapes for the message bubbles, timeline dots, code blocks and input box. In Claude's old
look (`claudeCode.newLook` off) every look also keeps the messages to the input box's column
(`looks/chat/all.css`), where Claude would run them the full width of the chat. They are
appended to the Claude extension's `webview/newLook.css` and `webview/index.css` between
`/* pv-looks:start */` and `/* pv-looks:end */`, with the fonts copied to `webview/pv-looks/`.
Each rule is scoped to the chat page's theme name (`data-vscode-theme-id="Look: Console"` and
so on), so the chat is unchanged under any other theme. A Claude Code update installs into a
new folder without them; the panel patcher below adds them whenever it runs (the patch watcher
runs it after each update), and so does the extension at startup while a look is in use.
`node claude/patch-panel.js --revert` and **Personal: Remove Looks from VS Code** take them
out again. A reload of the window shows a change.

### Glass wallpapers

**Personal: Glass Wallpaper** lists Glass's wallpapers: 12 drawn scenes and 12 photos, and any
pictures of your own. Moving through the list shows each one straight away; Enter keeps it,
Escape goes back. **Add your own pictures…** takes JPEG, PNG, WebP, HEIC and the other formats
Windows can read; the trash button beside one of yours removes it.

Every wallpaper has a palette taken from the picture, and the whole look follows it: the tint
of the panes, the accents, the syntax colours, the terminal colours and the Claude chat (its
bubbles, buttons and Claude's own orange). Brighter pictures get thicker glass, enough to keep
text at 7:1 contrast against the picture.

**How it works.** `looks/glass.js` takes the palette (k-means over a small copy of the
picture, read by `looks/image.ps1` with Windows' own decoders) and turns it into colours.
Choosing a wallpaper writes those colours into your user settings, under `"[Look: Glass]"` in
`workbench.colorCustomizations`, `editor.tokenColorCustomizations` and
`editor.semanticTokenColorCustomizations`, so they apply only while Glass is the theme. The
picture is chosen by a colour as well: `personalVscode.glassWallpaper` holds a code, and
`looks.css` has a rule for each code that shows its picture (a container style query on the
colour's CSS variable). That is why switching needs no reload. Choosing the first wallpaper,
Dusk hills, takes the Glass entries out of the settings again, and so does **Remove Looks**.

**The pictures.** `node looks/make-wallpapers.js` draws the scenes (as SVG, in
`looks/wallpaper-src/`), renders them with Edge, fetches the photos from Unsplash, and writes
`looks/wallpaper/wallpapers.json` with every palette; `looks/wallpaper/CREDITS.md` lists the
photos' sources (Unsplash License). Your own pictures are kept in the extension's storage
(`%APPDATA%\Code\User\globalStorage\yohanbh.personal-vscode\wallpapers`), saved as JPEG, and
copied into VS Code beside the built-in ones.

## Claude Code panel patches

Not affiliated with or endorsed by Anthropic. It patches a proprietary extension in
place on your own machine.

![Turn duration in the Claude Code panel](docs/both.png)

### What it adds

- `Working for 1m 2s` next to the spinner while a turn runs.
- `Worked for 5m 52s · 12k out · 1.4M total` under every finished turn in the history:
  output tokens, and everything processed (input, cache reads and writes, output), for the
  main agent and its subagents. Turns past an hour read `1h 2m 3s`.
- A hover tooltip on each message showing when it was sent.
- Workflow-tool agents (ultracode, dynamic workflows) in the panel's **Agent map**, the
  agents pill in the input footer. Each run shows as an agent with its agents under it,
  with state, time, tokens and model; open one for its prompt, result and live transcript.
  Natively the map lists only Agent-tool subagents, and a workflow run is one background
  task with nothing per agent.
- Background tasks in the agents pill: `1 task`, or `2 agents · 1 task`, with the dot lit
  while one runs. Natively the pill counts agents only and hides without any, so a shell
  running in the background looks like nothing is happening. The map already lists these
  tasks, so the click needs nothing.
- The Agent map's tree drawn top-down, as an org chart: the session at the top, the agents it
  started side by side beneath it, and theirs beneath them. A tree wider than the window
  scrolls sideways.
- Background tasks in the Agent map's tree, under the card of the agent that started them,
  finished ones included until the window reloads. Clicking one
  opens the panel's own task card with its live output, plus which agent started it and the
  `$ command` it runs. Natively the map lists them flat under the tree, with nothing saying
  who started them, and drops each one when it ends.
- Each parent's background tasks sit in a list showing the total and running counts, collapsed
  until clicked (an opened list stays open until the window reloads). Foreground shell
  commands are excluded.
- The context-usage ring in the input footer, always, drawn to the real percentage.
  Natively it appears only once half the context is used (the `contextUsageThreshold`
  setting) and draws one of three fixed shapes above 50%. It measures against the
  auto-compact point, which the panel only learns once a reply arrives; until then it uses
  the last point measured for that session, or for any session, and stays hidden if there is
  none. Clicking it opens the same "Context usage" breakdown as `/context` instead of
  compacting.

A message typed mid-turn does not split the timer, and reloading the window mid-turn
does not reset it — the running turn's start is recovered from the transcript.

A background task reporting back (a `run_in_background` shell, a Monitor event) continues
the turn that started it rather than opening a new one: the clock picks up from that
turn's time, and the final label covers every stretch, tokens included. The wait itself
is not counted, so a dev server that exits hours later adds only the reply it gets.
Background subagents are different: the clock keeps running while they work.

### Usage

```sh
node claude/patch-panel.js            # apply (and add the looks' chat styles)
node claude/patch-panel.js --revert   # restore (and take them out)
```

Then run **Developer: Reload Window**.

Finds the extension in the remote/WSL server directory, a local install, and — from
WSL — Windows-side installs. Cursor, Windsurf, VSCodium and Insiders builds are not
covered; add their paths to `extensionRoots()` if you need them.

### Caveats

**Extension updates drop the patches.** New versions install into a new folder. The
scheduled task *Claude Code patch watch* (`~/.cc-patch-watch/check.ps1`) looks every
5 minutes, reapplies them, and DMs the result through the ayoy bot; when a patch no
longer fits, the DM carries the script's output.

**Tested against extension 2.1.341** (`linux-x64` and `win32-x64`). Patches are located
by regexes matching the shape of the minified code, so they survive some churn, but not
every release.

**It fails safely.** Each anchor must match exactly once or that patch prints `SKIPPED`
and is left out. The patched bundle is parsed before anything is written; if it does not
parse, nothing is written and the script exits non-zero. Every run rebuilds from a
pristine `index.js.orig`, so patches never stack.

When an anchor breaks, grep the new `webview/index.js` for the code described in the
comment above that anchor and update the regex.

### How it works

Two files. `claude/patch-panel.js` finds the installs and rewrites the bundle;
`panel-helper.js` is the code injected into the panel, kept separate so it reads as
JavaScript rather than one long string.

`PATCHES` holds one entry per edit: a regex `anchor` that must match once (or a set
`count` of times; it can also be a function that works the regex out from the bundle), a `replace` that rewrites it, and optional `prepend`ed code. The
patches wrap the panel's own render function and read its existing state. They never
write to the message array, which carries index bookkeeping, so everything added is
display-only.

Workflow agents come from the CLI's `task_progress` frames, whose `workflow_progress`
lists a run's agents; the panel ignores it, the helper keeps it (and in localStorage, so a
reload keeps finished runs). The map's display reads go through the helper, which adds
those agents to a copy; the panel's own agent state is never written. Their transcripts
load through the panel's existing transcript request, which already finds workflow
agents' files. Runs the panel never saw, such as those from before it was opened, are not
shown.

Background tasks: the CLI's `task_started` and `background_tasks_changed` frames carry
`parent_task_id` (the subagent that launched the task; absent for the main agent and for
workflow agents) and the id of the launching tool call. The panel drops both; the helper
keeps them and adds each task to the tree the map builds. The command comes from that tool
call: the chat's own rows for the main agent, the subagent's transcript otherwise. A
workflow agent's task is matched by finding the call in the transcripts of the workflow
agents running when it started. Lookups run only while the map or a task card is open.

## Claude maps

`claude/viewer/` is the part of the extension that opens two views of Claude Code's agents,
each in a window of its own. Both are in the Command Palette.

**Pop out the map.** `Claude: Pop Out Map` opens [lot-map](https://github.com/alexeyw/lot-map)'s
live map of the newest session, for a second monitor. It is drawn by lot-map's own code,
copied into `claude/viewer/map/` by `node claude/viewer/build-map.js <lot-map checkout>`, and fed
from the transcripts instead of the plugin's hooks. So it lacks what only hooks see: a hook's
refusal is read from the refused call's error, and the context ring is the latest
request's size over `claudeMap.contextWindow` (default 500k tokens). When another session
becomes the newest, the map moves to it once the one shown has been quiet for 15 s (it
looks every 10 s, so within about 25 s).

It patches nothing: it only reads the transcripts under `~/.claude/projects`, so Claude
Code updates do not drop it. It reads them in a worker thread, so slow reads never stall
the extension host the Claude panel shares. `node claude/viewer/mapfeed.js` prints the
newest session's events in the terminal.

**Agent map.** `Claude: Open Agent Map` opens [agent map](https://github.com/yohanbh/agentmap),
a terminal version that covers every session at once. Install it from that repo first.

## License

MIT, see `LICENSE`. Covers this repository's code only. It contains no Anthropic code — it ships
regexes that locate code in an extension you already have installed. The Claude Code
extension is proprietary (© Anthropic PBC) and is not included or redistributed here.
