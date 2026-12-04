import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ["cheerio", "ffmpeg-static"],
  // Ship the ffmpeg-static binary with the audio pipeline functions (music decode, MP3 encode).
  outputFileTracingIncludes: {
    "/api/cron/daily-publish": ["./node_modules/ffmpeg-static/ffmpeg"],
    "/api/cron/flash-worker": ["./node_modules/ffmpeg-static/ffmpeg"],
    "/api/admin/daily": ["./node_modules/ffmpeg-static/ffmpeg"],
  },
};

export default nextConfig;
