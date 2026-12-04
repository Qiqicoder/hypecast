import type { NextConfig } from "next";

const COVER_FONTS = ["./assets/fonts/*.ttf"];
// sharp's prebuilt binary + libvips shared library (linux x64, glibc and musl).
const SHARP_BINARIES = ["./node_modules/@img/sharp-linux*/**/*", "./node_modules/@img/sharp-libvips-linux*/**/*"];

const nextConfig: NextConfig = {
  serverExternalPackages: ["cheerio", "ffmpeg-static", "sharp", "fontkit"],
  // Ship the ffmpeg-static binary with the audio pipeline functions (music decode, MP3 encode).
  // Cover fonts (OFL) and sharp binaries ship with the functions that render or serve v4 covers.
  outputFileTracingIncludes: {
    "/api/cron/daily-publish": ["./node_modules/ffmpeg-static/ffmpeg", ...COVER_FONTS, ...SHARP_BINARIES],
    "/api/cron/flash-worker": ["./node_modules/ffmpeg-static/ffmpeg"],
    "/api/admin/daily": ["./node_modules/ffmpeg-static/ffmpeg", ...COVER_FONTS, ...SHARP_BINARIES],
    "/api/covers/[id]": [...COVER_FONTS, ...SHARP_BINARIES],
  },
};

export default nextConfig;
