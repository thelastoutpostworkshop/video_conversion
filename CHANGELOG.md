# Changelog

## 1.3.14
- Replaced the built-in Maker Tools page with a link to the [Maker Tools website](https://thelastoutpostworkshop.github.io/makertools/) in Resources.
- Replaced `extract-zip` with `yauzl` 3.4.0 because an [unpatched vulnerability in `extract-zip`](https://github.com/advisories/GHSA-7pqw-9j4j-h8q3) could let a malicious FFmpeg ZIP overwrite files outside the extraction directory during desktop builds.
- Desktop builds now reject FFmpeg ZIP archives with unsafe paths, symbolic links, or duplicate tool names.
- Added offline tests for FFmpeg ZIP extraction. Run them with `npm test`.
- Updated the desktop app to Electron 45.8.2 and Electron Packager 20.3.1.
- Updated the web app to Vue 3.5.48 and Vuetify 4.4.1.
- Updated Vite to 8.4.4, along with its Vue plugin, Sass, concurrently, vue-tsc, and the Node.js type definitions. TypeScript remains at 6.0.3.

## 1.3.13
- Added ESPImageServer to Maker Tools with a preview image, a link to its GitHub repository, and a video tutorial.
- Updated the desktop runtime to Electron 45.4.1.
- Updated the web app to Vue 3.5.46 and Vuetify 4.3.4.
- Updated Vite to 8.3.8, along with its Vue plugin, Sass, concurrently, vue-tsc, and the Node.js type definitions. TypeScript remains at 6.0.3.

## 1.3.12
- Fixed AVI audio playing too fast on the JC4827W543 player by exporting the mono mix on both stereo channels in web and desktop conversions ([#13](https://github.com/thelastoutpostworkshop/video_conversion/issues/13)).
- Updated dependencies while keeping TypeScript at 6.0.3. The Electron 45 desktop build requires macOS 13 or newer.
- Removed the unused `latest` dependency and corrected typechecking to check both the app and Vite configuration.
- Fixed macOS Intel packaging after the previous FFmpeg download endpoint returned HTTP 410.

## 1.3.10
- fixed tutorial link.
- Added a PayPal donation link to Resources.

## 1.3.9
- Added ESP Pinout Explorer to Maker Tools.

## 1.3.8
- Added the Guition ESP32-S3-4848S040 4.0-inch board to the catalog ([#8](https://github.com/thelastoutpostworkshop/video_conversion/issues/8)).

## 1.3.7
- Package standalone FFmpeg tools for macOS desktop builds instead of Homebrew-linked executables.

## 1.3.6
- Added Waveshare ESP32-S3-Touch-LCD-3.5 to the board catalog.

## 1.3.5
- Added Waveshare ESP32-S3-Touch-LCD-2 to the board catalog.
- Added Waveshare ESP32-S3-Touch-LCD-2.1B to the board catalog.

## 1.3.3
- Added a Maker Tools page to the Resources section.

## 1.3.1
- Added the video player for Waveshare ESP32-S3 3.16" board

## 1.3.0
- Added the option of saving GIF into C header
