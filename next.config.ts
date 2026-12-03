import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  allowedDevOrigins: process.env.TIKTOK_REDIRECT_URI
    ? [new URL(process.env.TIKTOK_REDIRECT_URI).hostname]
    : [],
};

export default nextConfig;
