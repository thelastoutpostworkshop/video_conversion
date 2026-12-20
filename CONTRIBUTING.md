# Contributing

Thanks for contributing to Video Conversion Studio.

## Before You Start

- Use Node.js 22.12 or newer (CI uses Node.js 22)
- Install dependencies with `npm install` or `npm ci`
- Electron development and packaging reuse native `ffmpeg`, `ffprobe`, and `ffplay` from `PATH` when available. On macOS, packaging downloads standalone tools by default so releases do not depend on Homebrew libraries. Set `VIDEO_CONVERSION_FFMPEG_USE_PATH=1` to use local macOS tools during development.

## Development Setup

Run the web app:

```sh
npm run dev
```

Run the desktop app in development:

```sh
npm run electron:dev
```

## Build And Verification

Run this before opening a pull request:

```sh
npm run build
```

`npm run build` runs typecheck first, so this is the minimum validation step for changes in this repo.

Run `npm test` to check FFmpeg ZIP extraction. The tests use local fixtures and work offline without an FFmpeg installation.

If you are changing Electron packaging or desktop runtime behavior, also test:

```sh
npm run electron:build
```

## Contribution Guidelines

- Keep changes focused
- Prefer small pull requests
- Update docs when behavior changes
- Do not commit generated release artifacts unless they are explicitly needed

## Pull Requests

- Branch from `main`
- Describe the user-facing change clearly
- Include manual test notes when relevant
- Mention platform-specific testing for Electron changes

## GitHub Pages

The web app is deployed with GitHub Actions from the built `dist/` output, not from the repository source tree. If you change deployment behavior, verify the Pages workflow still builds with the correct `VITE_BASE_PATH`.
