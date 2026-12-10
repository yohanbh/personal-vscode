# Handoff: live subagent viewer for the Claude Code VS Code panel

October 5, 2026. Written for whoever builds this next in this repo (`personal_vscode`, formerly `claude_time`). Read `README.md`,
`claude/patch-panel.js` (formerly `patch-claude-timer.js`) and `claude/panel-helper.js` first: this extends that project and uses its patching approach.

## Goal

While Claude works, the panel should show every subagent that is running or recently finished, each with a live view
of its transcript. That means its label, phase, state, last tool, tokens, elapsed time, and the transcript itself.

This used to look visible because plain Agent-tool subagents show up in the panel's own subagent rows. Agents started by
the **Workflow tool** never do. That is how "ultracode" and dynamic workflows run agents, and it is why they "disappeared".
Typing `/workflows` in the panel returns "/workflows isn't available in this environment"; that reply is recorded in the
session transcript.

## Two kinds of subagents, two data sources

| | Plain Agent-tool subagent | Workflow agent (ultracode / Workflow tool) |
| --- | --- | --- |
| How it starts | the model calls the `Agent` tool | a workflow script calls `agent()` in a background runtime |
| What the panel knows | per-agent state in the session signals (below) | one background task with `task_type: "local_workflow"`; nothing per agent |
| Transcript | `~/.claude/projects/<proj>/<session>/subagents/agent-<agentId>.jsonl` | `.../<session>/subagents/workflows/wf_<runId>/agent-<agentId>.jsonl` |
| Hooks (`SubagentStart`/`SubagentStop`) | documented to fire | reported not to fire (unverified, see Open questions) |

So the viewer needs both:

1. **Panel-side.** For Agent-tool subagents, read the session signals that already exist in the webview bundle.
2. **Host-side.** For workflow agents, read files on disk. The webview cannot read files, so this part needs code with
   Node `fs` access: a small companion extension (recommended) or a patch to the extension host.

## What already exists in the panel bundle (extension 2.1.289)

These strings were found in `webview/index.js.orig`. How they behave together is a reading of minified code: verify
before relying on it.

**Session signals, next to the `busy`, `messages` and `backgroundTaskIds` signals the timer already uses:**

- `subagentTasks = signal(new Map)`. Entries are keyed by task id:
  `{taskId, description, prompt, subagentType, isBackgrounded, startTime, status, usage:{totalTokens, toolUses, durationMs}, summary, recentTools}`
- `agentMapAgents`, `runningAgentCalls`, `mainAgentCalls`, `subagentSpawnToolUseIds`, `backgroundTasks`, `backgroundTaskIds`
- `handleBackgroundTasksChanged` counts tasks whose `task_type` is `"local_agent"` or `"local_workflow"`. Its label map is
  `{local_agent: "subagent", local_workflow: "workflow", local_bash: "shell", ...}`.

**Transcripts on demand:**

- Session method `async getSubagentTranscript(...)` returns `{frames}`. It sends the connection request
  `{type: "get_subagent_transcript", ...}`.
- Related requests: `get_task_output` and `stop_subagent`.
- The built-in read-only transcript/subagent viewer is the `args[9]` / `readOnly` path that `__ccTurnLabel` skips.

**Also present:** `ultracodeEnabled` / `setUltracode`, labelled "Run dynamic workflows on every task (this session only)".

**Already wired by the timer patches:**

- `window.__ccTurnTimer(session)` receives the live session object.
- `window.__ccFrame(session, frame)` sees every CLI frame first.
- `window.__ccJsx` is the JSX factory.
- `[data-cc-timer]` is a DOM anchor in the spinner row.

## On-disk formats (verified on Windows, 2.1.289, entrypoint `claude-vscode`)

### Layout

```
~/.claude/projects/<proj>/                           <proj> e.g. c--dev-ValheimMods-Runebourne
  <sessionId>.jsonl                                  main transcript (can reach 200 MB)
  <sessionId>/subagents/agent-<agentId>.jsonl        plain Agent-tool subagent
  <sessionId>/subagents/agent-<agentId>.meta.json
  <sessionId>/subagents/workflows/wf_<runId>/journal.jsonl
  <sessionId>/subagents/workflows/wf_<runId>/agent-<agentId>.jsonl
  <sessionId>/subagents/workflows/wf_<runId>/agent-<agentId>.meta.json
  <sessionId>/workflows/scripts/<name>-wf_<runId>.js
  <sessionId>/workflows/wf_<runId>.json              run summary: written ONLY when the run ends
<tmp>/claude/<proj>/<processSessionId>/tasks/<taskId>.output   empty until the task ends
```

- **Ids.** agentId is `a` plus 16 hex characters. runId is `wf_xxxxxxxx-xxx`. A workflow taskId is `w` plus 8 characters.
- **Windows paths.** On Windows these live under `C:\Users\<user>\.claude\...`. From WSL they are under `/mnt/c/Users/<user>/.claude/...`.
- **WSL sessions.** A WSL-side Claude session writes under the WSL home instead, so watch both roots.

### `agent-<id>.meta.json` (written when the agent starts)

```json
{"agentType":"workflow-subagent","description":"build:S1_from_B","workflowPhase":"Build","spawnDepth":1,"requestShape":"foreground","requestNonInteractive":true}
{"agentType":"general-purpose","description":"Very rare tamed animal sounds","toolUseId":"toolu_01Bv2...","spawnDepth":1,"requestShape":"background","requestNonInteractive":true}
```

For plain agents, `toolUseId` equals the `tool_use.id` of the `Agent` call in the main transcript.

### `journal.jsonl` (workflow agent index; three record types only; no timestamps)

```json
{"type":"launched"}
{"type":"started","key":"v2:0e2c...","agentId":"aede96a4e1ec2e6fc","label":"build:S1_from_B","phase":"Build"}
{"type":"result","key":"v2:4823...","agentId":"a66d36d1226e6dca9","result":{...}}
```

- **Label and phase** come from `started`. `result` carries only `agentId`, `key` and `result`.
- **The `result` value** is an object when the agent had a schema, otherwise a string. A string may begin with a
  `[harness: ...]` notice.
- **Agent state:** `started` without `result` means running; both means done. A failed agent has never been observed.
- **Run state:** the run has ended when `workflows/wf_<runId>.json` exists (`"status":"completed"`), when the task's
  `.output` file is non-empty, or when a `<task-notification>` appears in the main transcript.

### `workflows/wf_<runId>.json` (end of run only)

It holds `workflowProgress[]` with per-agent `state`, `model`, `tokens`, `toolCalls`, `durationMs`, `lastToolName`,
`lastToolSummary`, `promptPreview` and `resultPreview`, plus phases, `startTime` and `totalTokens`. It is the richest
source, but it does not exist while the run is going. During a run, derive the same fields from the agent transcripts.

### `agent-<id>.jsonl` lines

- **Every line** has `type` (`user` / `assistant` / `attachment`), `uuid`, `parentUuid`, `isSidechain: true`, `agentId`,
  `timestamp` (ISO UTC), `sessionId` (the parent session), `version` and `entrypoint`.
- **Line 1** is the prompt: `user` with `parentUuid: null`.
- **Assistant blocks** are written one per line, sharing `message.id`. `message.stop_reason` is set only on the last line
  of a reply (`"tool_use"` or `"end_turn"`). Thinking blocks are empty (`"thinking": ""`), so there is nothing to show.
- **A tool call** looks like `{"type":"tool_use","id":"toolu_...","name":"Bash","input":{"command":"...","description":"..."}}`.
- **A tool result** arrives as a `user` line with
  `message.content:[{"type":"tool_result","tool_use_id":"...","content":<string|blocks>,"is_error":false}]`. Blocks can
  include base64 **images**, which is why running files reach 10 MB. Skip `image` blocks.
- **Last activity** is the newest `tool_use` (name plus `input.description`) and the newest `timestamp`.
- **How an agent ends:**
  - A schema workflow agent ends with a `StructuredOutput` tool_use, then a `structured_output` attachment.
  - A text workflow agent ends with assistant text and `stop_reason: "end_turn"`.
  - A plain background agent ends with a `SubagentHandback` tool_use.
- **Tokens:** sum `message.usage` over unique `message.id` values, since lines that share an id repeat it.

### Linking runs to the session (main transcript)

- **Launch.** The `Workflow` tool_result line carries
  `toolUseResult:{status:"async_launched", taskId, taskType:"local_workflow", workflowName, runId, transcriptDir, scriptPath}`.
- **End.** The main transcript gets a `{"type":"queue-operation","operation":"enqueue","content":"<task-notification>..."}`
  line with `<task-id>`, `<output-file>` and `<status>completed</status>`.
- **Plain background agents** use the same shape: `toolUseResult.agentId` at launch, and a task-notification whose
  task-id is the agentId.

### Gotchas

- **Live appends.** Files are appended live, and appends were seen ending on `\n`. A reader can still catch half a line:
  keep a byte offset per file and hold back any text after the last newline.
- **Path casing.** `scriptPath` uses `C--dev-...` while the folder on disk is `c--dev-...`. Compare paths case-insensitively.
- **Task folder session id.** The temp `tasks/` folder can use a different session id from the transcript (seen after
  `/clear`). Take it from `<output-file>`; never rebuild it.
- **Time zones.** Journals have no timestamps. Transcript timestamps are UTC, file mtimes are local, and the summary
  uses epoch ms.

## Recommended design

Three parts, simplest first. Part 1 gives value on its own.

### Part 1: a companion VS Code extension that reads disk (covers workflow agents; no patching)

**Why this first.** Workflow agents exist only on disk, and a normal extension can read disk directly with no minified
anchors to break on updates. Put it in this repo (it now lives in `claude/viewer/`, part of the personal-vscode extension) as a tiny unpackaged extension, loaded with
`code --extensionDevelopmentPath`, or packaged with `vsce`.

**What it does:**

- **Watch** `~/.claude/projects/*/*/subagents/**`. Include the Windows root from WSL and the WSL root from Windows,
  mirroring `extensionRoots()`. Pick the newest session by mtime, or the session of the active panel if you can learn it
  (Part 2).
- **Index workflow runs.** For each run: tail `journal.jsonl` for agents (label, phase, running or done) and the matching
  `.meta.json`. Tail each `agent-*.jsonl` by byte offset for the last tool, the last timestamp, tokens and elapsed time.
- **Index plain agents** from `subagents/agent-*.jsonl` and their meta files.
- **Show** a TreeView (Session → run → phase → agent) with a status icon, the label, elapsed time, tokens and the last
  tool description. Clicking an agent opens a read-only webview, or a generated markdown preview, that renders the
  transcript live. Render user and assistant text, tool calls with descriptions, collapsed tool results, and image
  placeholders.
- **Throttle.** Rebuild the tree at most once a second. Never re-read whole files.

### Part 2: panel-side summary via the existing patcher (covers Agent-tool subagents in the panel itself)

**Dropped (2026-10-05): the panel already has this.** Since at least 2.1.288 the panel ships an **Agent map**.
- **The pill.** An agents pill in the input footer (`onOpenAgentMap`, rendered while `agentMapAgents.size > 0`) shows
  how many agents are working and a status dot.
- **The map.** It opens a modal titled "Agent map": a tree of every Agent-tool subagent with state, elapsed time and
  tokens. Clicking an agent shows its transcript through the panel's own row renderer (`renderTranscriptRow`).
- **Background tasks.** Below the tree, a "background tasks" list from `backgroundTasks` includes a running
  `local_workflow` task, with its output once it ends.

The panel still has nothing per workflow agent, so a list patched in under the spinner would repeat the Agent map and
still show no workflow agents. Part 3 puts them in the Agent map instead. Two findings from checking this:
- **What the signals hold.** `subagentTasks` and `agentMapAgents` are filled only for `task_type: "local_agent"`
  (`handleTaskStarted`). Any other task type, a workflow included, only lands in `backgroundTasks` as one entry
  (`handleBackgroundTasksChanged`).
- **No command links.** The Claude extension's webviews do not set `enableCommandUris` (checked in 2.1.289
  `extension.js`), so a `command:` link from the panel to Part 1's view would not run.

The original plan is kept below for reference.

**What it does:**

- In `claude/panel-helper.js`, subscribe to `session.subagentTasks` and `session.backgroundTasks` from `__ccTurnTimer`, and
  render a compact list under the spinner row (the `[data-cc-timer]` host) or in a collapsible strip.
- Each entry opens the panel's own transcript viewer, or calls `getSubagentTranscript` and renders the frames with the
  panel's message renderer in read-only mode.
- A `local_workflow` task in `backgroundTasks` can show a "workflow running: N agents, see the Subagents view" line that
  links to Part 1's view with a command URI.

**Rules:** keep every rule from `claude/panel-helper.js`. Wrap everything in try/catch, stay display-only, never write to
`session.messages`, and give each new anchor a comment showing the code it matches.

### Part 3: workflow agents in the panel's Agent map (built 2026-10-05)

**Built without touching the host.** The idea above was to patch `extension.js` to watch files and post a new frame
type. Reading the code showed that wasn't needed:
- **The CLI already reports workflow agents.** While a run is going it sends `system`/`task_progress` frames for the
  workflow task with `workflow_progress`: every agent's `agentId`, `label`, `phaseTitle`, `state`
  (`start`/`progress`/`done`/`error`), `model`, `tokens`, `toolCalls`, `durationMs`, `promptPreview` and
  `resultPreview`, the same list `wf_<runId>.json` holds at the end. It sends the whole list at least every 10 s, and at
  once when an agent starts or ends. The host forwards frames whole, and the webview ignores the field.
- **The transcript request already finds workflow agents.** `get_subagent_transcript` looks the agent id up by
  walking the session's `subagents/` folder recursively, so it reaches `subagents/workflows/wf_<runId>/`.

**How it works:**
- `__ccFrame` (the `turn-tokens` hook) hands those frames to the helper. It keeps the runs per session, and in
  localStorage (`cc-wf:<sessionId>`, newest 5 runs, 20 sessions). A run ends on its `task_notification` or
  `task_updated`.
- The `agent-map` patch routes the four display reads of `agentMapAgents` (the map, the footer pill, the pill's
  visibility check, the open-map telemetry count) through `window.__ccAgents`. That returns a copy with the run as an
  agent (keyed by the Workflow call's tool use id) and its agents under it (`parentToolUseId`). The session's own
  state is never written.
- The `agent-map-reread` patches let the map's transcript view reread a workflow agent's transcript, incrementally,
  when the entry's `ccRev` changes (at most every 2 s while it works). It needs this because, unlike Agent-tool
  subagents, a workflow agent's live rows never reach the panel.

**Limits:**
- The card's "Tool calls" list is empty for workflow agents (it comes from live rows); the transcript has them.
- Runs the panel never received frames for (before it opened, or another window's session) are not shown. Part 1
  covers those.
- The background tasks list under the map still shows the run as one task too.

## Options considered and set aside

- **Settings hooks (`SubagentStart` / `SubagentStop`).**
  - Their stdin JSON includes `agent_id`, `agent_type` and `transcript_path`, and they could log starts and stops to a
    file for Part 1.
  - But they reportedly do not fire for workflow agents, and they cannot draw UI.
  - Useful at most as an extra signal.
- **Claude Code mods / plugins with panes (`$.ui.open`).**
  - Documented for the terminal and the desktop app.
  - Whether panes render in the VS Code panel is unconfirmed.
  - Worth a quick test, but the patcher already proves the panel route works.

## Steps

1. **Probe the panel.** In a patched build, log `Object.keys(session)` and the contents of `subagentTasks`,
   `backgroundTasks` and `agentMapAgents` (from `__ccTurnTimer`). Do it once with a plain Agent-tool subagent running
   and once with a workflow running. Record what each holds. This settles which agents Part 2 can show. (Not run;
   reading the code answered it, see Part 2.)
2. **Build Part 1's file indexer as a plain Node script first.** `node claude/viewer/scan.js <projectsRoot>` should print
   runs, agents, states and last tools. Check it against a live workflow and a finished one: for a finished run, compare
   with `wf_<runId>.json`.
3. **Wrap it in the companion extension:** TreeView, then the transcript webview, then live tailing.
4. ~~**Add Part 2's panel list** to `PATCHES`.~~ Dropped: the panel's Agent map already covers it (see Part 2).
5. **Document Part 1 in `README.md`**, including that it survives extension updates and that the panel's Agent map
   covers Agent-tool subagents. Done.

## Testing

- Start a plain background subagent and a small workflow (two agents, one of which sleeps) in the same session. The
  view should show both, update the last tool within about 1 s, flip agents to done when their `result` lands, and mark
  the run done when `wf_<runId>.json` appears.
- Test with a large transcript (10 MB or more, with images). The UI must stay responsive and memory flat.
- Test reload-window mid-run: Part 1 should rebuild from disk.
- Test from Windows VS Code with a Windows-side session, and from WSL remote.

## Open questions (unverified)

- Does `SubagentStart` / `SubagentStop` fire for workflow agents? Reportedly no (the workflows docs imply it).
  Test with a logging hook.
- Do Claude Code mod panes render inside the VS Code panel? Not confirmed.
- ~~Does `session.subagentTasks` ever contain workflow agents?~~ No, by reading the code: it only takes
  `local_agent` tasks, and a workflow is one `local_workflow` entry in `backgroundTasks` (see Part 2).
- How does a failed or cancelled workflow agent appear in `journal.jsonl`? Never observed.
- A docs-research agent cited anthropics/claude-code issue #75019 as tracking this VS Code gap. Not checked; confirm
  before quoting it.

## Sources

- This repo: the anchors and helper patterns.
- Read-only inspection of a live session on 2026-10-05: three workflow runs and 91 plain subagent transcripts, on
  Claude Code 2.1.289 with the `claude-vscode` entrypoint.
- Claude Code docs: hooks (`code.claude.com/docs/en/hooks`), sub-agents, workflows and plugins/mods.
- Auto re-patching already exists: WSL cron `*/5 * * * * ~/.local/bin/cc-patch-watch`, plus the Windows scheduled task
  "Claude Code patch watch" running `C:\Users\bhojw\.cc-patch-watch\check.ps1`.
