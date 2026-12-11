#!/usr/bin/env node
// Applies local patches to the Claude Code VS Code panel bundle (webview/index.js).
// Extension updates install into a new folder and drop them, so re-run after each one.
//
//   node claude/patch-panel.js            apply to every install found
//   node claude/patch-panel.js --revert   restore the original bundle (and take the looks' chat styles out)
//
// Each run rebuilds from the pristine index.js.orig backup, so patches never stack.
// The injected code lives in panel-helper.js. See README.md for the rest.

const fs = require("fs");
const os = require("os");
const path = require("path");
const child_process = require("child_process");

const MARKER = "/*cc-local-patches*/";

// The code injected into the panel bundle, kept in its own file so it reads as the
// JavaScript it is. It is prepended verbatim, so the file must stay self-contained and
// must not reference anything from this script.
const TIMER_HELPER = fs.readFileSync(path.join(__dirname, "panel-helper.js"), "utf8");

// One entry per change. `anchor` must match exactly once in the bundle (or exactly
// `count` times, when set); names there are minified and change every release, so
// match by shape and capture them. `prepend` (optional) is code added once to the
// top of the bundle; wrap it in try/catch so a bug in a patch can never stop the
// panel from loading.
const PATCHES = [
  {
    // Live "Working for 1m 2s" in the main chat's spinner row.
    name: "turn-timer",
    // let t0=$.visiblyBusy.value&&!$.permissionRequests.value.length,N5=F("div",{className:f0.spinnerRow,
    // (2.1.281 renamed busy to visiblyBusy here; the helper still subscribes to busy itself.
    // 2.1.332 added &&!$.userDialogRequests.value.length; such checks are kept as they are.
    // 2.1.334 made it the second name of its let: ...,_s=e.visiblyBusy.value&&(np?.gapOf(e)?!1:
    // !e.permissionRequests.value.length)&&!e.userDialogRequests.value.length,nn=g("div",{...)
    anchor: /(let |,)([\w$]+)=([\w$]+)\.(busy|visiblyBusy)\.value(&&[^,;]*?),([\w$]+)=([\w$]+)\("div",\{className:([\w$]+)\.spinnerRow,/g,
    replace: (_m, lead, flag, session, busy, waits, row, jsx, styles) =>
      `${lead}${flag}=(window.__ccTurnTimer&&window.__ccTurnTimer(${session}),${session}.${busy}.value)${waits},${row}=${jsx}("div",{"data-cc-timer":"1",className:${styles}.spinnerRow,`,
    prepend: TIMER_HELPER,
  },
  {
    // Hand the helper the JSX factory, so it can wrap a row in a tooltip element.
    // The JSX runtime ends by naming its exports: Fragment, jsx and jsxs (the same function).
    // ...,B0e={key:!0,ref:!0,__self:!0,__source:!0};K=P0e,u=Jj,g=Jj}
    // (Before 2.1.332 this was `var B1=mL0,F=Mk1,R=Mk1;` at the top level.)
    name: "turn-jsx",
    anchor: /(__self:!0,__source:!0\};(?:var )?[\w$]+=[A-Za-z_$][\w$]*,([\w$]+)=([A-Za-z_$][\w$]*),[\w$]+=\3)(?=[;}])/g,
    replace: (_m, head, jsx) => `${head};window.__ccJsx=${jsx}`,
  },
  {
    // Carry the host's isQueuedCommand flag onto the rendered row. The host sets it when it
    // rebuilds a prompt that was typed mid-turn from the transcript's queued_command
    // attachment, so it is the one marker that survives a reload. The row constructor
    // destructures a fixed option list, so the flag has to be threaded through both the
    // call site and the constructor or it is silently dropped.
    // The reply's API usage rides along the same way, as ccUsage: replayed history keeps it,
    // so turns with no recorded total can still count the main agent's tokens.
    name: "turn-queued",
    // ...,foldedIntoTurn:K=!1,isSynthesizedByLoop:D=!1,model:M,agentSender:P,statusAwayFromPrompt:j=!1}){this.type=$,...
    // (2.1.285 added options after isSynthesizedByLoop, so any trailing ones are kept as they are.)
    anchor: /foldedIntoTurn:([\w$]+)=!1,isSynthesizedByLoop:([\w$]+)=!1((?:,[\w$]+:[\w$]+(?:=![01])?)*)\}\)\{this\.type=([\w$]+),/g,
    replace: (_m, folded, loop, rest, type) =>
      `foldedIntoTurn:${folded}=!1,isSynthesizedByLoop:${loop}=!1${rest},isQueuedCommand:__ccQ=!1,ccUsage:__ccU}){this.isQueuedCommand=__ccQ,this.ccUsage=__ccU,this.type=${type},`,
  },
  {
    // The call site that builds a row from a raw frame: pass the frame's flag and usage through.
    name: "turn-queued-src",
    // return new dZ($.type,z,{uuid:$.uuid,foldedIntoTurn:J,betaMessageId:...
    // (2.1.334 keeps the row first: let m=new fs(e.type,f,{uuid:e.uuid,foldedIntoTurn:t,...)
    anchor: /(return |=)new ([\w$]+)\(([\w$]+)\.type,([\w$]+),\{uuid:\3\.uuid,foldedIntoTurn:([\w$]+),/g,
    replace: (_m, lead, cls, frame, content, folded) =>
      `${lead}new ${cls}(${frame}.type,${content},{uuid:${frame}.uuid,isQueuedCommand:${frame}.isQueuedCommand===!0,ccUsage:${frame}.type==="assistant"?${frame}.message.usage:void 0,foldedIntoTurn:${folded},`,
  },
  {
    // Show the helper every frame from the CLI before the panel handles it. The result frame
    // at the end of each turn carries the session's running token totals, subagents included.
    name: "turn-tokens",
    // processIncomingMessage($){if(this.loadFailed.peek())this.loadOvertaken();...
    anchor: /processIncomingMessage\(([\w$]+)\)\{/g,
    replace: (m, frame) => `${m}window.__ccFrame&&window.__ccFrame(this,${frame});`,
  },
  {
    // "Worked for 1m 51s · 12k out · 1.4M total" under every finished turn in the chat history.
    name: "turn-history",
    // function fx($,J,Z,X,Y=!1,Q,G,z,q,U){let V=U?.readOnly??!1;if(J.isEmpty)return null;
    // (2.1.334: function c_(e,t,n,o,r=!1,a,i,s,l,c){let u=c?.readOnly??!1,p=t.firedPrompt??t;...)
    anchor: /function ([\w$]+)\(([\w$]+),([\w$]+),([\w$]+),([\w$]+),([\w$]+)=!1,([\w$]+),([\w$]+),([\w$]+),([\w$]+),([\w$]+)\)\{let ([\w$]+)=\11\?\.readOnly\?\?!1[,;]/g,
    replace: (m, name) =>
      `function ${name}(...a){let r=${name}__cc(...a);return window.__ccTurnLabel?window.__ccTurnLabel(r,${name}__cc,a):r}` +
      m.replace(`function ${name}(`, () => `function ${name}__cc(`),
    prepend: TIMER_HELPER,
  },
  {
    // Workflow-tool agents in the Agent map. Outside the session class, the places that read
    // the map's agents are all for display: the map itself, the agents pill in the input footer,
    // the check that shows that pill, the count logged when the map opens, and (from 2.1.304)
    // the status line under a backgrounded Agent/SendMessage call in the chat. Each gets the
    // helper's copy with the workflow agents added. The session's own reads (this.agentMapAgents)
    // and any assignment are left alone, so the panel's state never holds them. Another read
    // appearing in an update fails the count, so it gets looked at before it is patched.
    // From 2.1.334 the count also takes the per-turn tally of the chat's Agent calls. Lookups of
    // one agent (.get(...)) and reads passed straight into a call (the subagent-type lookup, the
    // model picker's "Claude is working" check) are not display and are left out.
    // From 2.1.340 the pill and its visibility check pass the agents straight into a call that
    // adds the running workflow agents (agent-map-tasks, below), and the pill gained a read of its
    // own (isForTasks:...agentMapAgents.value.size===0), so the plain reads number five.
    name: "agent-map",
    // let o=t.agentMapAgents.value,r=ge(()=>N8(o,n),[o,n]),...
    // ...,isForTasks:e.agentMapAgents.value.size===0,...
    anchor: /(?<![\w$.(])(?!this\b)([\w$]+)\.agentMapAgents\.value(?!\s*=[^=]|\.get\()/g,
    count: 5,
    replace: (_m, session) => `(window.__ccAgents?window.__ccAgents(${session}):${session}.agentMapAgents.value)`,
    prepend: TIMER_HELPER,
  },
  {
    // The pill and its visibility check read the agents through a function that adds a stand-in
    // "working" entry for each running workflow agent its background task lists (agentIds, from
    // 2.1.340). Hand it the helper's agents instead, so finished and failed workflow agents and
    // the run itself count as they do in the map; the stand-ins share the helper's keys (agentId).
    // Must come after agent-map: its anchor would match the fallback this one writes.
    name: "agent-map-tasks",
    // function A8(e,t){let n=[...t.values()].flatMap((o)=>o.agentIds??[]);return n.length===0?e:...
    // ...n=A8(e.agentMapAgents.value,e.backgroundTasks.value),...  ...,be=A8(t.agentMapAgents.value,nt),
    anchor: (src) => {
      const def = /function ([\w$]+)\(([\w$]+),([\w$]+)\)\{let [\w$]+=\[\.\.\.\3\.values\(\)\]\.flatMap\(\(([\w$]+)\)=>\4\.agentIds\?\?\[\]\);return /.exec(src);
      return def && new RegExp(`(?<![\\w$.])${def[1].replace(/\$/g, "\\$")}\\(([\\w$]+)\\.agentMapAgents\\.value,`, "g");
    },
    count: 2,
    replace: (m, session) =>
      m.replace(`${session}.agentMapAgents.value`, () => `(window.__ccAgents?window.__ccAgents(${session}):${session}.agentMapAgents.value)`),
  },
  {
    // The map's transcript view reads an agent's transcript once and then follows the live rows
    // the panel receives for Agent-tool subagents. A workflow agent's rows never reach the panel,
    // so its entry carries ccRev, which changes while it works: reread when it does...
    name: "agent-map-reread",
    // ...return e.getSubagentTranscript(t.taskId,ne).then(...)...},[e,t.taskId,p]);let b=Cs(e),
    // (Before 2.1.332 the next read was `let A=$.messages.value,`; the anchor now stops at `let`.)
    anchor: /\},\[([\w$]+),([\w$]+)\.taskId,([\w$]+)\]\);let /g,
    replace: (_m, session, agent, retry) =>
      `},[${session},${agent}.taskId,${retry},${agent}.ccRev]);let `,
  },
  {
    // ...and on a reread, ask only for what was added since the last row it has. The panel
    // already does that for its own retries; its first read stays a full one.
    name: "agent-map-reread-from",
    // v=U>0&&!D.current&&H1!==void 0&&typeof n?.uuid==="string"?{count:H1.length,uuid:n.uuid}:void 0,d=j.current.removed;return $.getSubagentTranscript(J.taskId,v)
    anchor: /([\w$]+)=([\w$]+)>0(&&![\w$]+\.current&&[\w$]+!==void 0&&typeof [\w$]+\?\.uuid==="string"\?\{count:[\w$]+\.length,uuid:[\w$]+\.uuid\}:void 0,[\w$]+=[\w$]+\.current\.removed;return [\w$]+\.getSubagentTranscript\(([\w$]+)\.taskId,\1\))/g,
    replace: (_m, from, retry, rest, agent) => `${from}=(${retry}>0||${agent}.ccRev!==void 0)${rest}`,
  },
  {
    // The agents pill in the input footer: count the session's other background tasks (a shell
    // running in the background) beside the agents in its label...
    name: "tasks-pill-label",
    // function D3e({count:e,dot:t,onOpen:n,failed:o=0,words:r}){let i=P4(e),s=F3e(t),a=void 0;
    // (2.1.332 added the props after onOpen; any are allowed. 2.1.334 put other labels first:
    // {let i=a?a.label:w()&&t==="failed"&&o>0?`${AI(o)} failed`:AI(e),s=...; the count's is last.)
    anchor: /(\{count:([\w$]+),dot:[\w$]+,onOpen:[\w$]+(?:,[\w$]+:[\w$]+(?:=[\w$.!]+)?)*\}\)\{let [\w$]+=(?:[^;]*?:)?)([\w$]+)(\(\2\),)/g,
    replace: (_m, head, _count, label, tail) => `${head}(window.__ccPillLabel||${label})${tail}`,
  },
  {
    // ...light its dot while one runs...
    name: "tasks-pill-dot",
    // return u(D3e,{count:Uy(n),dot:FH(n,o),onOpen:t,...{}})   (2.1.332 added the spread)
    // (2.1.334 works the dot out first: r=Hke(n,o);return d(BXt,{count:e1(n),dot:r,onOpen:t,...)
    anchor: /(\{count:[\w$]+\(([\w$]+)\),dot:)([\w$]+(?:\(\2,[\w$]+\))?)(,onOpen:[\w$]+[,}])/g,
    replace: (_m, head, _agents, dot, tail) => `${head}(window.__ccPillDot||((d)=>d))(${dot})${tail}`,
  },
  {
    // ...and show it when only such tasks are running. The label here is the key the footer
    // refits its row on, so it takes the same label.
    // From 2.1.341 the panel shows the pill for running shells, monitors and workflows itself, and
    // labels it "N tasks" while no agent works (Oe below); this still covers any other kind.
    name: "tasks-pill-show",
    // ,ve=k!==void 0&&(mt||Oe!==void 0||be.size>0),Me=b()&&ve?Khe(t):"",rt=ve?Oe?Oe.label+gL(be)+Me:Ux(gL(be))+Me:void 0
    // (2.1.334: ,ft=m!==void 0&&(be?!0:at.size>0),...,dt=ft?be?be.label+e1(at)+Fe:AI(e1(at))+Fe:void 0)
    anchor: /(,([\w$]+)=[\w$]+!==void 0&&\((?:[\w$]+\|\|)?([\w$]+)(?:\?!0:|!==void 0\|\|))([\w$]+)\.size>0\)(,[^;]*?,[\w$]+=\2\?\3\?[^:;]*:)([\w$]+)(\(([\w$]+)\(\4\)\))/g,
    replace: (_m, head, _shown, _words, agents, mid, fmt, tail) =>
      `${head}(${agents}.size>0||window.__ccTasks&&window.__ccTasks()>0))${mid}(window.__ccPillLabel||${fmt})${tail}`,
  },
  {
    // Background tasks in the Agent map's tree, hanging below the row of the agent that started
    // them (the main agent's below the session row): agents branch to the side, tasks hang under.
    // The helper puts each agent's tasks on its node in the tree the map builds from its agents,
    // and redraws when its task records change...
    name: "task-tree",
    // function iNt({session:e,context:t,renderTranscriptRow:n,onClose:i,agents:o,tasks:r}){It();let[s,a]=B(null),l=C8(e.permissionRequests.value),c=Rt(()=>y$e(o),[o]),
    // (2.1.334 passes a cache of the order agents first appeared in, and its state starts with an
    // object: ...{he();let[i,s]=A(oE?.askedAgent(e)?{kind:"agent",...}:null),...,u=ce(()=>Uke(r,c),[r,c]),)
    anchor: /(\{session:([\w$]+),context:[\w$]+,renderTranscriptRow:[\w$]+,onClose:[\w$]+,agents:([\w$]+),tasks:([\w$]+)\}\)\{(?:[^{}]|\{[^{}]*\})*?,[\w$]+=)([\w$]+)\(\(\)=>([\w$]+)\(\3(,[\w$]+)?\),\[\3\7?\]\)/g,
    replace: (_m, head, session, agents, tasks, memo, build, extra = "") =>
      `${head}${memo}(()=>(window.__ccTree||((s,t)=>t))(${session},${build}(${agents}${extra})),[${agents}${extra},${tasks},window.__ccTaskVer?window.__ccTaskVer(${session}):0])`,
  },
  {
    // ...the session row draws the main agent's tasks below itself. The agent row component is
    // the one the next function (each agent's node) uses, found ahead in the bundle...
    name: "task-under-main",
    // k("div",{className:xi.node,children:[m(qRn,{session:e,onClick:()=>a({kind:"main"})}),c.length>0&&m("div",{className:xi.children,children:c.map((h)=>m(lNt,{node:h,waiting:l,
    //   ...}function lNt({node:e,waiting:t,onSelect:n}){return m("div",{className:xi.child,children:k("div",{className:xi.node,children:[m(jRn,{agent:
    // (2.1.334 draws each node through a function made first, and the children through it, or
    // through the new look's Branches: m=(b)=>d($Fe,{node:b,waiting:l,onSelect:...},b.agent.taskId),
    // ...{className:St.node,children:[d(LHt,{session:e,onClick:()=>s({kind:"main"})}),u.length>0&&
    // d("div",{className:St.children,children:WFe&&w()?d(WFe.Branches,{roots:u,...,children:m}):u.map(m)})
    anchor: /(([\w$]+)=\(([\w$]+)\)=>([\w$]+)\(([\w$]+),\{node:\3,waiting:([\w$]+),onSelect:[^]*?\{className:([\w$]+)\.node,children:\[)(\4\([\w$]+,\{session:[\w$]+,onClick:\(\)=>([\w$]+)\(\{kind:"main"\}\)\}\))(?=,([\w$]+)\.length>0&&\4\("div",\{className:\7\.children,[^]*?function \5\(\{node:[\w$]+,waiting:[\w$]+,onSelect:[\w$]+\}\)\{return \4\("div",\{className:\7\.child,children:[\w$]+\("div",\{className:\7\.node,children:\[\4\(([\w$]+),\{agent:)/g,
    replace: (_m, head, _draw, _b, jsx, _node, waiting, cls, row, select, tree, agentRow) =>
      `${head}((__ccR)=>window.__ccUnder?window.__ccUnder(__ccR,${tree}.ccTasks,${jsx},${agentRow},${cls},${waiting},(__ccId)=>${select}({kind:"task",taskId:__ccId}),!0):__ccR)(${row})`,
  },
  {
    // ...each agent's row draws that agent's tasks below itself...
    name: "task-under-agent",
    // function lNt({node:e,waiting:t,onSelect:n}){return m("div",{className:xi.child,children:k("div",{className:xi.node,children:[m(jRn,{agent:e.agent,waiting:t,onClick:()=>n(sNt(e.agent))}),
    anchor: /(\{node:([\w$]+),waiting:([\w$]+),onSelect:([\w$]+)\}\)\{return ([\w$]+)\("div",\{className:([\w$]+)\.child,children:[\w$]+\("div",\{className:\6\.node,children:\[)(\5\(([\w$]+),\{agent:\2\.agent,waiting:\3,onClick:\(\)=>\4\([\w$]+\(\2\.agent\)\)\}\))/g,
    replace: (_m, head, node, waiting, select, jsx, cls, row, agentRow) =>
      `${head}((__ccR)=>window.__ccUnder?window.__ccUnder(__ccR,${node}.ccTasks,${jsx},${agentRow},${cls},${waiting},${select},!1):__ccR)(${row})`,
  },
  {
    // ...a click on a task's row opens the task card, not an agent card...
    name: "task-pick",
    // onSelect:(p)=>a({kind:"agent",key:p})
    anchor: /onSelect:\(([\w$]+)\)=>([\w$]+)\(\{kind:"agent",key:\1\}\)/g,
    replace: (_m, key, select) =>
      `onSelect:(${key})=>${select}(window.__ccTaskPick&&window.__ccTaskPick(${key})||{kind:"agent",key:${key}})`,
  },
  {
    // ...the flat list under the tree keeps only the tasks whose agent is not known yet...
    name: "task-loose",
    // r.size>0&&m(QRn,{tasks:r,onSelect:(h)=>a({kind:"task",taskId:h})})
    anchor: /([\w$]+)\.size>0&&([\w$]+)\(([\w$]+),\{tasks:\1,onSelect:/g,
    replace: (_m, tasks, jsx, list) =>
      `(window.__ccLoose?window.__ccLoose(${tasks}):${tasks}).size>0&&${jsx}(${list},{tasks:window.__ccLoose?window.__ccLoose(${tasks}):${tasks},onSelect:`,
  },
  {
    // ...the card of a task that ended before it was opened still opens (natively it is blank,
    // since the panel forgets a task when it ends)...
    name: "task-card-rec",
    // {session:e,taskId:t,live:n,showOutput:i,onBack:o}){It();let r=K(n);Z(()=>{if(n!==void 0)r.current=n},[n]);let s=n??r.current,
    // (2.1.341 copies the remembered one: let i=n??(a.current&&{...a.current,agentIds:[]}),)
    anchor: /(\{session:[\w$]+,taskId:([\w$]+),live:([\w$]+),showOutput:[\w$]+,onBack:[\w$]+\}\)\{[\w$]+\(\);let ([\w$]+)=[\w$]+\(\3\);[\w$]+\(\(\)=>\{if\(\3!==void 0\)\4\.current=\3\},\[\3\]\);let [\w$]+=\3\?\?(?:\4\.current|\(\4\.current&&\{[^{}]*\}\)))(,)/g,
    replace: (_m, head, taskId, _live, _ref, tail) =>
      `${head}??(window.__ccTaskRec?window.__ccTaskRec(${taskId}):void 0)${tail}`,
  },
  {
    // ...and the card says which agent started the task and shows the command it runs, above
    // the live output the card already has.
    name: "task-card-info",
    // k("div",{className:xi.meta,children:[_," · ",m(hNt,{task:s,endedAt:f})]}),i&&s.taskType==="local_bash"&&m(zae,{session:e,taskId:s.taskId,
    // (2.1.341 escapes the dot, and in the new look shows a shell's command itself:
    // ...children:[y," · ",d(zpe,{task:i,endedAt:h})]}),b()&&i.taskType==="local_bash"?d(ycn,{session:e,toolUseId:i.toolUseId}):null,o&&...
    // There the helper leaves its own copy of the command out.)
    anchor: /(\{className:([\w$]+)\.meta,children:\[[\w$]+," (?:·|\\u00b7) ",[\w$]+\([\w$]+,\{task:([\w$]+),endedAt:[\w$]+\}\)\]\}\),)((?:([\w$]+\(\))&&\3\.taskType==="local_bash"\?[\w$]+\([\w$]+,\{session:[\w$]+,toolUseId:\3\.toolUseId\}\):null,)?[\w$]+&&\3\.taskType==="local_bash"&&([\w$]+)\([\w$]+,\{session:([\w$]+),taskId:\3\.taskId,)/g,
    replace: (_m, head, cls, task, rest, look, jsx, session) =>
      `${head}(window.__ccTaskInfo?window.__ccTaskInfo(${session},${task},${jsx},${cls},${look ? `${look}&&${task}.taskType==="local_bash"` : "!1"}):null),${rest}`,
  },
  {
    // Always show the context-usage ring in the input footer. Natively it hides until the
    // contextUsageThreshold setting (default 50%) is used. It still hides while the window size
    // is unknown (no reply yet in this session and the helper has none remembered), when the
    // computed limit is zero or negative and the ring would read a false 0%.
    name: "context-ring",
    // function vle({usedTokens:e,contextWindow:t,threshold:n,...}){let s=t>0?Math.min(e/t*100,100):0;if(t===0||s<=n)return null;
    // (Before 2.1.332: if(t===0)return null;if(r>=50)return null, with r the percentage left.)
    anchor: /(let ([\w$]+)=([\w$]+)>0\?Math\.min\([\w$]+\/\3\*100,100\):0;)if\(\3===0\|\|\2<=[\w$]+\)return null;/g,
    replace: (_m, head, _pct, limit) => `${head}if(${limit}<=0)return null;`,
  },
  {
    // From 2.1.332 the panel measures the ring against the auto-compact point the CLI reports
    // (contextGaugeFull), so an autoCompactWindow setting is honoured natively. It reads that
    // point only once a live reply arrives, though, so in a new conversation, a resumed one, and
    // every open one after a window reload the ring hid until a reply came in. The helper stands
    // in the last point measured for the session (or any session) until then.
    name: "context-ring-window",
    // u(vle,{usedTokens:e.usageData.value.totalTokens,contextWindow:e.contextGaugeFull.value,
    anchor: /(usedTokens:([\w$]+)\.usageData\.value\.totalTokens,contextWindow:)\2\.contextGaugeFull\.value(?=,)/g,
    replace: (_m, head, session) =>
      `${head}(window.__ccGauge?window.__ccGauge(${session},${session}.contextGaugeFull.value):${session}.contextGaugeFull.value)`,
  },
  {
    // Draw that ring to the real percentage. From 2.1.332 the panel does so below 50% but still
    // picks one of three fixed shapes (50/75/99% used) above it. The helper returns the orange
    // arc and the faint track; without it the native shapes stay.
    name: "context-ring-arc",
    // function yle({percentage:e,className:t}){let n=bFe(e),o=e/100,[r,i]=e<50?[hle(0,o),hle(o+gle,1-gle)]:[yFe[n],vFe[n]];
    anchor: /(\{percentage:([\w$]+),className:[\w$]+\}\)\{let [^;]*?,\[[\w$]+,[\w$]+\]=)(\2<50\?)/g,
    replace: (_m, head, pct, native) =>
      `${head}window.__ccRing?((__ccR)=>[__ccR.arc,__ccR.track])(window.__ccRing(${pct})):${native}`,
  },
  {
    // Clicking the ring opens the "Context usage" dialog, as /context does, instead of
    // compacting. The panel has this from 2.1.334 but passes it only in the new look; this
    // passes it in both. In the old look the dialog has no compact button; /compact still works.
    name: "context-ring-click",
    // ...w()?{onShowContextUsage:(V)=>xt(V??!0)}:void 0
    // (2.1.340 names the handler first: Ie=ye((ee)=>Fo(ee??!0),[]),...,...b()?{onShowContextUsage:Ie}:void 0)
    anchor: /\.\.\.[\w$]+\(\)\?(\{onShowContextUsage:(?:[\w$]+|\([\w$]+\)=>[\w$]+\([\w$]+\?\?!0\))\}):void 0/g,
    replace: (_m, handler) => `...${handler}`,
  },
];

// Every place the extension can be installed: WSL/remote server, a native
// install for this OS user, and (when run from WSL) the Windows-side installs.
function extensionRoots() {
  const roots = [
    path.join(os.homedir(), ".vscode-server", "extensions"),
    path.join(os.homedir(), ".vscode", "extensions"),
  ];
  if (fs.existsSync("/mnt/c/Users")) {
    for (const user of fs.readdirSync("/mnt/c/Users")) {
      roots.push(path.join("/mnt/c/Users", user, ".vscode", "extensions"));
    }
  }
  return roots.filter((r) => {
    try {
      return fs.statSync(r).isDirectory();
    } catch {
      return false;
    }
  });
}

// Newest installed version in each root; older version folders are leftovers.
function bundles() {
  const found = [];
  for (const root of extensionRoots()) {
    const dirs = fs
      .readdirSync(root)
      .filter((d) => d.startsWith("anthropic.claude-code-"))
      .map((d) => path.join(root, d))
      .sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs);
    if (dirs.length) found.push(path.join(dirs[0], "webview", "index.js"));
  }
  if (!found.length) throw new Error("no anthropic.claude-code-* extension found");
  return found;
}

function revert(bundle) {
  const backup = bundle + ".orig";
  if (!fs.existsSync(backup)) return console.log(`not patched  ${bundle}`);
  fs.copyFileSync(backup, bundle);
  fs.unlinkSync(backup);
  console.log(`reverted     ${bundle}`);
}

// Parse the patched source before it goes anywhere near the real bundle. A syntax error here
// would break the panel on next reload, and the panel is often the only way the user talks to
// Claude, so a bad patch must never reach disk. node --check needs a file, and it only treats
// the source as a module when the extension says so, hence the temporary .mjs.
function checkSyntax(source) {
  const tmp = path.join(os.tmpdir(), `cc-patch-check-${process.pid}-${Date.now()}.mjs`);
  try {
    fs.writeFileSync(tmp, source);
    child_process.execFileSync(process.execPath, ["--check", tmp], { stdio: "pipe" });
    return null;
  } catch (e) {
    const err = e && e.stderr ? e.stderr.toString() : String(e && e.message);
    return err
      .split("\n")
      .filter((l) => l.trim() && !/^\s*\^/.test(l) && !l.includes(tmp))
      .map((l) => (l.length > 160 ? l.slice(0, 160) + " …" : l))
      .slice(0, 3)
      .join("\n             ");
  } finally {
    try { fs.unlinkSync(tmp); } catch {}
  }
}

function patch(bundle) {
  const backup = bundle + ".orig";
  if (!fs.existsSync(backup)) {
    if (fs.readFileSync(bundle, "utf8").includes(MARKER)) {
      process.exitCode = 1;
      return console.error(`SKIPPED      ${bundle}\n             patched but index.js.orig is missing; reinstall the extension to get a clean copy`);
    }
    fs.copyFileSync(bundle, backup);
  }

  let out = fs.readFileSync(backup, "utf8");
  let prepend = MARKER;
  const applied = [];
  for (const p of PATCHES) {
    // An anchor can be worked out from the bundle (a name found in one place, matched in another).
    const anchor = typeof p.anchor === "function" ? p.anchor(out) : p.anchor;
    const found = anchor ? [...out.matchAll(anchor)].length : 0;
    const want = [].concat(p.count || 1);
    if (!want.includes(found)) {
      process.exitCode = 1;
      const n = want.join(" or ");
      console.error(`SKIPPED      ${p.name}: expected exactly ${n} anchor${want.some((w) => w > 1) ? "s" : ""}, found ${found}; the bundle changed, this patch needs updating`);
      continue;
    }
    out = out.replace(anchor, p.replace);
    if (p.prepend && !prepend.includes(p.prepend)) prepend += p.prepend;
    applied.push(p.name);
  }

  const patched = prepend + out;
  const error = checkSyntax(patched);
  if (error) {
    process.exitCode = 1;
    return console.error(
      `SKIPPED      ${bundle}\n             patched bundle does not parse, leaving it untouched:\n             ${error}`
    );
  }

  fs.writeFileSync(bundle, patched);
  written++;
  console.log(`patched      ${bundle}  [${applied.join(", ") || "nothing applied"}]`);
}

// The looks' chat styles (looks/chat/) go into the same webview folder, so a Claude Code update,
// which the patch watcher answers by running this script, gets them back too.
const looks = require("../looks/install");
function chat(bundle, undo) {
  const webview = path.dirname(bundle);
  try {
    if (undo) looks.restoreChat(webview);
    else if (looks.installChat(webview).changed) console.log(`looks        ${webview}  [chat styles]`);
  } catch (e) {
    process.exitCode = 1;
    console.error(`SKIPPED      chat styles: ${e.message}`);
  }
}

const undo = process.argv.includes("--revert");
const action = (bundle) => {
  (undo ? revert : patch)(bundle);
  chat(bundle, undo);
};
// Bundles written this run. A skipped patch still lets the others be written, so a failed run
// can have changed something.
let written = 0;
bundles().forEach(action);
if (!process.exitCode) {
  console.log("Reload each VS Code window (Developer: Reload Window) to pick up the change.");
} else if (written) {
  console.error("The patches listed after \"patched\" were applied; the ones marked SKIPPED were not. Fix them and run again.");
} else {
  console.error("Nothing was changed. Fix the errors above and run again.");
}
