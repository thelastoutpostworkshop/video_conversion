const { constants, createWriteStream } = require("node:fs");
const { mkdir } = require("node:fs/promises");
const path = require("node:path");
const { pipeline } = require("node:stream/promises");
const { openPromise } = require("yauzl");

// Windows device names remain reserved even with a file extension.
const isDllName = (name) =>
  /^[a-z0-9_][a-z0-9_.+-]*\.dll$/i.test(name) &&
  !/^(con|prn|aux|nul|com[0-9]|lpt[0-9])\./i.test(name);

const isRegularFile = (entry) => {
  const type = (entry.externalFileAttributes >>> 16) & constants.S_IFMT;
  if (type === constants.S_IFLNK) {
    throw new Error(`Unexpected symbolic link in FFmpeg archive: ${entry.fileName}`);
  }
  // Windows ZIPs may omit Unix mode bits and mark directories with DOS bit 0x10.
  const isDirectory = entry.fileName.endsWith("/") || (entry.externalFileAttributes & 0x10);
  return !isDirectory && (type === 0 || type === constants.S_IFREG);
};

const extractFfmpegArchive = async (
  archivePath,
  targetDir,
  { tools, platform = process.platform }
) => {
  const windows = platform === "win32";
  const suffix = windows ? ".exe" : "";
  const expected = new Map(tools.map((tool) => [tool + suffix, tool]));
  const toolPaths = {};
  const toolDirs = new Set();
  const dlls = [];
  const selected = new Map();

  // Check for conflicts before writing. Never recreate paths from the archive.
  const select = (entry, name) => {
    const key = name.toLowerCase();
    if (selected.has(key)) {
      throw new Error(`Duplicate FFmpeg archive entry for ${name}.`);
    }
    const destination = path.join(targetDir, name);
    selected.set(key, { entry, destination });
    return destination;
  };

  const zip = await openPromise(archivePath, { autoClose: false, strictFileNames: true });
  try {
    for await (const entry of zip.eachEntry()) {
      if (!isRegularFile(entry)) {
        continue;
      }

      const name = path.posix.basename(entry.fileName);
      const tool = expected.get(name.toLowerCase());
      if (tool) {
        toolPaths[tool] = select(entry, tool + suffix);
        toolDirs.add(path.posix.dirname(entry.fileName));
      } else if (windows && isDllName(name)) {
        dlls.push(entry);
      }
    }

    const missing = tools.filter((tool) => !toolPaths[tool]);
    if (missing.length > 0) {
      throw new Error(
        `${path.basename(archivePath)} is missing required tools: ${missing.join(", ")}.`
      );
    }
    for (const entry of dlls) {
      if (toolDirs.has(path.posix.dirname(entry.fileName))) {
        select(entry, path.posix.basename(entry.fileName));
      }
    }

    await mkdir(targetDir);
    for (const { entry, destination } of selected.values()) {
      const source = await zip.openReadStreamPromise(entry);
      await pipeline(source, createWriteStream(destination, { flags: "wx" }));
    }
    return toolPaths;
  } finally {
    zip.close();
  }
};

module.exports = { extractFfmpegArchive };
