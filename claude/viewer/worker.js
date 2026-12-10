// Feeds the popped-out map off the extension host's main thread. Its reads are synchronous, each
// one over /mnt/c takes milliseconds, and the extension host is shared by every extension, the
// Claude panel included, so they must not run there.
//
// In:  {map}    true: feed the map from the start of the newest session; false: stop
// Out: {map}    the map's events since the last message, and the session when it changed
//      {error}  a failed tick, for the extension host log

const { parentPort } = require("worker_threads");
const { MapFeed } = require("./mapfeed");

let feed = null; // the popped-out map's MapFeed, while it is open

function tick() {
  if (!feed) return;
  try {
    const { session, events } = feed.tick();
    if (session || events.length) parentPort.postMessage({ map: { session, events } });
  } catch (e) {
    parentPort.postMessage({ error: String((e && e.stack) || e) });
  }
}

parentPort.on("message", (m) => {
  // A fresh feed replays the session from its start, for a page that just (re)loaded.
  if ("map" in m) feed = m.map ? new MapFeed() : null;
  tick();
});
setInterval(tick, 1000);
