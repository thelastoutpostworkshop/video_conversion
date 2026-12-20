const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const { test } = require("node:test");
const { crc32, deflateRawSync } = require("node:zlib");
const { extractFfmpegArchive } = require("./ffmpeg-archive.cjs");

// Make small, deflated ZIPs with explicit Unix file types on every test platform.
const makeZip = (entries) => {
  const files = [];
  const directory = [];
  let offset = 0;
  for (const [name, contents = name, mode = 0o100755] of entries) {
    const filename = Buffer.from(name);
    const data = Buffer.from(contents);
    const compressed = deflateRawSync(data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(8, 8); // Deflate
    local.writeUInt32LE(crc32(data), 14);
    local.writeUInt32LE(compressed.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(filename.length, 26);
    files.push(local, filename, compressed);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50);
    central.writeUInt16LE(0x0314, 4); // Unix, ZIP 2.0
    local.copy(central, 6, 4);
    central.writeUInt32LE(mode * 0x10000, 38);
    central.writeUInt32LE(offset, 42);
    directory.push(central, filename);
    offset += local.length + filename.length + compressed.length;
  }
  const index = Buffer.concat(directory);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(index.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...files, index, end]);
};

const fixture = async (t, entries) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "ffmpeg-archive-test-"));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const zip = path.join(root, "tools.zip");
  const target = path.join(root, "out");
  await fs.writeFile(zip, makeZip(entries));
  return {
    target,
    extract: (platform, tools) => extractFfmpegArchive(zip, target, { platform, tools }),
  };
};

test("extracts only the Windows tools and their DLLs from a nested ZIP", async (t) => {
  const { target, extract } = await fixture(t, [
    ["release/bin/", "", 0o40755],
    ["release/bin/avcodec-62.dll", "library", 0],
    ["release/bin/ffmpeg.exe"],
    ["release/bin/ffprobe.exe"],
    ["release/bin/ffplay.exe"],
    ["release/bin/NUL.dll"],
    ["release/bin/unrelated.exe"],
    ["release/other/unrelated.dll"],
    ["release/README.txt"],
  ]);
  const tools = ["ffmpeg", "ffprobe", "ffplay"];
  const toolPaths = await extract("win32", tools);
  for (const tool of tools) {
    assert.equal(toolPaths[tool], path.join(target, `${tool}.exe`));
    assert.equal(await fs.readFile(toolPaths[tool], "utf8"), `release/bin/${tool}.exe`);
  }
  assert.equal(await fs.readFile(path.join(target, "avcodec-62.dll"), "utf8"), "library");
  assert.deepEqual((await fs.readdir(target)).sort(), [
    "avcodec-62.dll",
    "ffmpeg.exe",
    "ffplay.exe",
    "ffprobe.exe",
  ]);
});

test("extracts a single requested macOS tool without other binaries", async (t) => {
  const { target, extract } = await fixture(t, [
    ["bin/ffmpeg"],
    ["bin/ffprobe"],
    ["bin/other.dll"],
  ]);
  const toolPaths = await extract("darwin", ["ffmpeg"]);
  assert.equal(toolPaths.ffmpeg, path.join(target, "ffmpeg"));
  assert.equal(await fs.readFile(toolPaths.ffmpeg, "utf8"), "bin/ffmpeg");
  assert.deepEqual(await fs.readdir(target), ["ffmpeg"]);
});

for (const [reason, entries, expected] of [
  ["a missing tool", [["ffprobe"]], /missing.*ffmpeg/i],
  ["a symbolic link", [["ffmpeg"], ["alias", "ffmpeg", 0o120777]], /symbolic link/i],
  ["a parent path", [["../ffmpeg"]], /relative path/i],
  ["an absolute path", [["/bin/ffmpeg"]], /absolute path/i],
  ["a Windows drive path", [["C:/bin/ffmpeg"]], /absolute path/i],
  ["duplicate tool names", [["a/ffmpeg"], ["b/FFMPEG"]], /duplicate/i],
]) {
  test(`rejects ${reason}`, async (t) => {
    const { extract, target } = await fixture(t, entries);
    await assert.rejects(extract("linux", ["ffmpeg"]), expected);
    await assert.rejects(fs.access(target), { code: "ENOENT" });
  });
}
