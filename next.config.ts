import type { NextConfig } from "next";

const fastapi = process.env.FASTAPI_URL || "http://127.0.0.1:8000";

const nextConfig: NextConfig = {
  async rewrites() {
    return [
      { source: "/api/prepare", destination: `${fastapi}/api/prepare` },
      { source: "/api/coach", destination: `${fastapi}/api/coach` },
    ];
  },
};

export default nextConfig;
