const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

class Signal {
  constructor(value) { this.value = value; }
  peek() { return this.value; }
}
const flush = () => new Promise(resolve => setImmediate(resolve));
function setup(getSubagentTranscript) {
  const window = {};
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', 'claude', 'panel-helper.js'), 'utf8'), {
    window, setTimeout: () => 1, clearTimeout() {},
  });
  const session = {
    agentMapAgents: new Signal(new Map()), sessionId: new Signal('session'),
    messages: new Signal([]), backgroundTasks: new Signal(new Map()), getSubagentTranscript,
  };
  const tree = agents => window.__ccTree(session, agents.map(agent => ({ agent, children: [] })));
  return { window, session, tree };
}
const agent = { taskId: 'agent-a', status: 'finished', startTime: 1700000000000, endTime: 1700000008000, usage: { toolUses: 2 } };

test('foreground tasks are excluded without fetching agent transcripts', async () => {
  let reads = 0;
  const { tree, window, session } = setup(async () => { reads++; return { frames: [] }; });
  window.__ccTaskFrame(session, { subtype: 'task_started', task_id: 'foreground', task_type: 'local_bash', parent_task_id: agent.taskId });
  for (let i = 0; i < 50; i++) assert.equal(tree([agent])[0].ccTasks, undefined);
  await flush();
  assert.equal(reads, 0);
  assert.equal(window.__ccTaskPick('foreground'), null);
});

test('background tasks remain under their parent after completion and open their task card', async () => {
  const { tree, window, session } = setup(async () => ({ frames: [] }));
  window.__ccTaskFrame(session, { subtype: 'task_started', task_id: 'job', task_type: 'local_bash', parent_task_id: agent.taskId });
  window.__ccTaskFrame(session, { subtype: 'background_tasks_changed', tasks: [{ task_id: 'job', task_type: 'local_bash', parent_task_id: agent.taskId }] });
  session.backgroundTasks.value.set('job', {});
  let tasks = tree([agent])[0].ccTasks;
  assert.equal(tasks.length, 1);
  assert.equal(tasks[0].taskId, 'job');
  assert.equal(tasks[0].status, 'working');
  assert.equal(window.__ccTaskPick('job').kind, 'task');
  window.__ccTaskFrame(session, { subtype: 'task_notification', task_id: 'job', status: 'completed' });
  session.backgroundTasks.value.clear();
  window.__ccTaskFrame(session, { subtype: 'background_tasks_changed', tasks: [] });
  tasks = tree([agent])[0].ccTasks;
  assert.equal(tasks.length, 1);
  assert.equal(tasks[0].status, 'finished');
  assert.equal(window.__ccTaskPick('job').kind, 'task');
  await flush();
});
