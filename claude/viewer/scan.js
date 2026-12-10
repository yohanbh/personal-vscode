// Finds Claude Code's transcripts and reads them as they are appended to. mapfeed.js uses it to
// feed the popped-out map. It only reads. The file formats are described in
// HANDOFF-subagent-viewer.md.

const fs = require("fs");
const os = require("os");
const path = require("path");
const child_process = require("child_process");

const list = (dir) => {
  try {
    return fs.readdirSync(dir);
  } catch {
    return [];
  }
};
const stat = (file) => {
  try {
    return fs.statSync(file);
  } catch {
    return null;
  }
};

// Every place transcripts can live: this user's home, plus the other side of WSL. From WSL that
// is each Windows user's home under /mnt/c; from Windows it is each home in each running distro.
// A stopped distro is left alone, since reading its files would boot it.
function projectRoots() {
  const homes = [os.homedir()];
  if (fs.existsSync("/mnt/c/Users")) {
    homes.push(...list("/mnt/c/Users").map((u) => path.join("/mnt/c/Users", u)));
  }
  if (process.platform === "win32") {
    for (const distro of runningDistros()) {
      const home = `\\\\wsl.localhost\\${distro}\\home`;
      homes.push(...list(home).map((u) => path.join(home, u)));
    }
  }
  const roots = homes.map((h) => path.join(h, ".claude", "projects"));
  return [...new Set(roots)].filter((r) => stat(r)?.isDirectory());
}

function runningDistros() {
  try {
    const out = child_process.execFileSync("wsl.exe", ["-l", "-q", "--running"], { timeout: 3000 });
    // wsl.exe writes UTF-16.
    return out.toString("utf16le").replace(/\0/g, "").split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
  } catch {
    return [];
  }
}

// Reads a JSONL file that is appended to while we watch it. It keeps a byte offset so each call
// parses only the lines added since the last one, and holds back a half-written last line until
// its newline lands. Splitting on the newline byte is safe: it never occurs inside a multi-byte
// UTF-8 character.
class Tail {
  constructor(file) {
    this.file = file;
    this.offset = 0;
    this.rest = Buffer.alloc(0);
  }

  read(size = stat(this.file)?.size ?? -1) {
    if (size < 0) return [];
    if (size < this.offset) {
      // The file was replaced; start over.
      this.offset = 0;
      this.rest = Buffer.alloc(0);
    }
    if (size === this.offset) return [];
    const buf = Buffer.alloc(size - this.offset);
    let n;
    let fd;
    try {
      fd = fs.openSync(this.file, "r");
      n = fs.readSync(fd, buf, 0, buf.length, this.offset);
    } catch {
      return [];
    } finally {
      if (fd !== undefined) fs.closeSync(fd);
    }
    this.offset += n;
    const data = Buffer.concat([this.rest, buf.subarray(0, n)]);
    const end = data.lastIndexOf(10) + 1;
    // Copied, so a few held-back bytes do not keep a whole 10 MB read alive.
    this.rest = Buffer.from(data.subarray(end));
    const lines = [];
    for (const line of data.subarray(0, end).toString("utf8").split("\n")) {
      if (!line) continue;
      try {
        lines.push(JSON.parse(line));
      } catch {}
    }
    return lines;
  }
}

module.exports = { Tail, projectRoots };
