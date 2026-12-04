import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ["cheerio", "ffmpeg-static"],
};

export default nextConfig;
