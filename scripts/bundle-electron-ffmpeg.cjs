const { execFileSync } = require("node:child_process");
const fsSync = require("node:fs");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const { pipeline } = require("node:stream/promises");
const { Readable } = require("node:stream");
const { extractFfmpegArchive } = require("./ffmpeg-archive.cjs");

const projectRootDir = path.resolve(__dirname, "..");
const bundlePlatformDir = path.join(
  projectRootDir,
  "vendor",
  "ffmpeg",
  `${process.platform}-${process.arch}`
);
const toolNames = ["ffmpeg", "ffprobe", "ffplay"];
const executableSuffix = process.platform === "win32" ? ".exe" : "";
const pathResolverCommand = process.platform === "win32" ? "where.exe" : "which";
const platformKey = `${process.platform}-${process.arch}`;
const forceDownload = process.env.VIDEO_CONVERSION_FFMPEG_FORCE_DOWNLOAD === "1";
const usePathTools = process.env.VIDEO_CONVERSION_FFMPEG_USE_PATH === "1";
// Homebrew's macOS binaries link to versioned libraries in its Cellar. Copying
// just those executables into an app bundle makes the shipped app depend on
// the builder's Homebrew installation. Prefer the standalone release archives
// on macOS; developers can opt into PATH tools for local development.
const preferDownload = forceDownload || (process.platform === "darwin" && !usePathTools);

const downloadSourcesByPlatform = {
  "win32-x64": {
    type: "archive",
    description: "Gyan.dev Windows release essentials ZIP",
    url: "https://www.gyan.dev/ffmpeg/builds/ffmpeg-release-essentials.zip",
  },
  "linux-x64": {
    type: "per-tool",
    description: "Martin Riedl Linux amd64 release ZIPs",
    tools: {
      ffmpeg: "https://ffmpeg.martin-riedl.de/redirect/latest/linux/amd64/release/ffmpeg.zip",
      ffprobe: "https://ffmpeg.martin-riedl.de/redirect/latest/linux/amd64/release/ffprobe.zip",
      ffplay: "https://ffmpeg.martin-riedl.de/redirect/latest/linux/amd64/release/ffplay.zip",
    },
  },
  "linux-arm64": {
    type: "per-tool",
    description: "Martin Riedl Linux arm64 release ZIPs",
    tools: {
      ffmpeg: "https://ffmpeg.martin-riedl.de/redirect/latest/linux/arm64/release/ffmpeg.zip",
      ffprobe: "https://ffmpeg.martin-riedl.de/redirect/latest/linux/arm64/release/ffprobe.zip",
      ffplay: "https://ffmpeg.martin-riedl.de/redirect/latest/linux/arm64/release/ffplay.zip",
    },
  },
  "darwin-x64": {
    type: "per-tool",
    description: "Martin Riedl macOS amd64 release ZIPs",
    tools: {
      ffmpeg: "https://ffmpeg.martin-riedl.de/redirect/latest/macos/amd64/release/ffmpeg.zip",
      ffprobe: "https://ffmpeg.martin-riedl.de/redirect/latest/macos/amd64/release/ffprobe.zip",
      ffplay: "https://ffmpeg.martin-riedl.de/redirect/latest/macos/amd64/release/ffplay.zip",
    },
  },
  "darwin-arm64": {
    type: "per-tool",
    description: "Martin Riedl macOS arm64 release ZIPs",
    tools: {
      ffmpeg: "https://ffmpeg.martin-riedl.de/redirect/latest/macos/arm64/release/ffmpeg.zip",
      ffprobe: "https://ffmpeg.martin-riedl.de/redirect/latest/macos/arm64/release/ffprobe.zip",
      ffplay: "https://ffmpeg.martin-riedl.de/redirect/latest/macos/arm64/release/ffplay.zip",
    },
  },
};

const resolveChocolateyShimTarget = (toolName, candidatePath) => {
  if (process.platform !== "win32") {
    return null;
  }

  const normalizedCandidatePath = path.normalize(candidatePath);
  const lowerCandidatePath = normalizedCandidatePath.toLowerCase();
  const chocolateyRoot =
    process.env.ChocolateyInstall && process.env.ChocolateyInstall.trim()
      ? path.normalize(process.env.ChocolateyInstall)
      : "C:\\ProgramData\\Chocolatey";
  const chocolateyBinDir = path.join(chocolateyRoot, "bin").toLowerCase();

  if (!lowerCandidatePath.startsWith(chocolateyBinDir)) {
    return null;
  }

  const packagedToolPath = path.join(
    chocolateyRoot,
    "lib",
    "ffmpeg",
    "tools",
    "ffmpeg",
    "bin",
    `${toolName}${executableSuffix}`
  );
  return fsSync.existsSync(packagedToolPath) ? packagedToolPath : null;
};

const resolveRealExecutablePath = (toolName, candidatePath) => {
  const chocolateyToolPath = resolveChocolateyShimTarget(toolName, candidatePath);
  if (chocolateyToolPath) {
    return chocolateyToolPath;
  }

  try {
    return fsSync.realpathSync.native(candidatePath);
  } catch {
    return candidatePath;
  }
};

const resolveExecutablePath = (toolName) => {
  let output = "";
  try {
    output = execFileSync(pathResolverCommand, [toolName], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    });
  } catch (error) {
    const details =
      error instanceof Error && typeof error.message === "string" && error.message.trim()
        ? error.message
        : "Command lookup failed.";
    throw new Error(`Unable to find ${toolName}${executableSuffix} on PATH. ${details}`);
  }

  const matches = output
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  const resolvedMatches = matches.map((candidatePath) =>
    resolveRealExecutablePath(toolName, candidatePath)
  );
  const resolvedPath = resolvedMatches[0];
  if (!resolvedPath) {
    throw new Error(`Unable to find ${toolName}${executableSuffix} on PATH.`);
  }
  return resolvedPath;
};

const downloadFile = async (url, targetPath) => {
  const response = await fetch(url, {
    redirect: "follow",
    headers: {
      "user-agent": "video-conversion-studio/ffmpeg-bootstrap",
    },
  });

  if (!response.ok || !response.body) {
    throw new Error(`Download failed for ${url} (${response.status} ${response.statusText}).`);
  }

  await fs.mkdir(path.dirname(targetPath), { recursive: true });
  await pipeline(Readable.fromWeb(response.body), fsSync.createWriteStream(targetPath));
};

const getExistingBundledToolPaths = () => {
  const toolPaths = Object.fromEntries(
    toolNames.map((toolName) => [toolName, path.join(bundlePlatformDir, `${toolName}${executableSuffix}`)])
  );
  const hasAllTools = toolNames.every((toolName) => fsSync.existsSync(toolPaths[toolName]));
  return hasAllTools ? toolPaths : null;
};

const prepareDownloadedToolSet = async (tempRootDir) => {
  const downloadSource = downloadSourcesByPlatform[platformKey];
  if (!downloadSource) {
    throw new Error(`Automatic FFmpeg bootstrap is not configured for ${platformKey}.`);
  }

  if (downloadSource.type === "archive") {
    const archivePath = path.join(tempRootDir, "ffmpeg-tools.zip");
    const extractDir = path.join(tempRootDir, "archive");
    await downloadFile(downloadSource.url, archivePath);
    const toolPaths = await extractFfmpegArchive(archivePath, extractDir, {
      tools: toolNames,
    });

    return {
      sourceType: "download",
      sourceDetails: {
        platform: platformKey,
        description: downloadSource.description,
        url: downloadSource.url,
      },
      toolPaths,
    };
  }

  if (downloadSource.type === "per-tool") {
    const toolPaths = {};

    for (const toolName of toolNames) {
      const archivePath = path.join(tempRootDir, `${toolName}.zip`);
      const extractDir = path.join(tempRootDir, toolName);
      await downloadFile(downloadSource.tools[toolName], archivePath);
      const extracted = await extractFfmpegArchive(archivePath, extractDir, {
        tools: [toolName],
      });
      toolPaths[toolName] = extracted[toolName];
    }

    return {
      sourceType: "download",
      sourceDetails: {
        platform: platformKey,
        description: downloadSource.description,
        urls: downloadSource.tools,
      },
      toolPaths,
    };
  }

  throw new Error(`Unsupported download source type: ${downloadSource.type}`);
};

const bundleToolSet = async ({ sourceType, sourceDetails, toolPaths }) => {
  const bundledToolPaths = {};

  await fs.rm(bundlePlatformDir, { recursive: true, force: true });
  await fs.mkdir(bundlePlatformDir, { recursive: true });

  for (const toolName of toolNames) {
    const sourcePath = toolPaths[toolName];
    const destinationPath = path.join(
      bundlePlatformDir,
      `${toolName}${path.extname(sourcePath) || executableSuffix}`
    );
    await fs.copyFile(sourcePath, destinationPath);
    bundledToolPaths[toolName] = destinationPath;
    if (process.platform !== "win32") {
      await fs.chmod(destinationPath, 0o755);
    }
  }

  if (process.platform === "win32") {
    const toolSourceDirectories = new Set(
      Object.values(toolPaths).map((toolPath) => path.dirname(toolPath))
    );
    for (const sourceDirectory of toolSourceDirectories) {
      const siblingEntries = await fs.readdir(sourceDirectory, {
        withFileTypes: true,
      });
      for (const entry of siblingEntries) {
        if (!entry.isFile() || path.extname(entry.name).toLowerCase() !== ".dll") {
          continue;
        }
        await fs.copyFile(
          path.join(sourceDirectory, entry.name),
          path.join(bundlePlatformDir, entry.name)
        );
      }
    }
  }

  for (const toolName of toolNames) {
    try {
      execFileSync(bundledToolPaths[toolName], ["-version"], {
        stdio: "ignore",
      });
    } catch (error) {
      const details = error instanceof Error && error.message ? ` ${error.message}` : "";
      throw new Error(`Bundled ${toolName}${executableSuffix} could not start.${details}`);
    }
  }

  const manifestPath = path.join(bundlePlatformDir, "manifest.json");
  await fs.writeFile(
    manifestPath,
    `${JSON.stringify(
      {
        platform: process.platform,
        arch: process.arch,
        bundledAt: new Date().toISOString(),
        sourceType,
        source: sourceDetails,
        bundledTools: bundledToolPaths,
        sourceTools: toolPaths,
      },
      null,
      2
    )}\n`,
    "utf8"
  );

  console.log(`[bundle] Electron FFmpeg tools ready in ${bundlePlatformDir}`);
  console.log(`[bundle] source: ${sourceType}`);
  for (const toolName of toolNames) {
    console.log(`[bundle] ${toolName}: ${toolPaths[toolName]}`);
  }
};

const bundleFfmpegTools = async () => {
  if (!preferDownload) {
    try {
      const resolvedToolPaths = Object.fromEntries(
        toolNames.map((toolName) => [toolName, resolveExecutablePath(toolName)])
      );
      await bundleToolSet({
        sourceType: "path",
        sourceDetails: {
          platform: platformKey,
          description: "System PATH",
        },
        toolPaths: resolvedToolPaths,
      });
      return;
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      console.warn(`[bundle] Native FFmpeg tools were not found on PATH. ${reason}`);
    }
  }

  if (!preferDownload) {
    const existingBundledToolPaths = getExistingBundledToolPaths();
    if (existingBundledToolPaths) {
      console.log(`[bundle] Reusing existing bundled FFmpeg tools from ${bundlePlatformDir}`);
      return;
    }
  }

  console.log(`[bundle] Downloading FFmpeg tools for ${platformKey}...`);
  const tempRootDir = await fs.mkdtemp(
    path.join(os.tmpdir(), "video-conversion-studio-ffmpeg-")
  );
  try {
    const downloadedToolSet = await prepareDownloadedToolSet(tempRootDir);
    await bundleToolSet(downloadedToolSet);
  } finally {
    await fs.rm(tempRootDir, { recursive: true, force: true });
  }
};

bundleFfmpegTools().catch((error) => {
  console.error(
    `[bundle] Failed to prepare bundled FFmpeg tools: ${
      error instanceof Error ? error.message : String(error)
    }`
  );
  process.exitCode = 1;
});
