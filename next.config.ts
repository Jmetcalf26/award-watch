import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // seats-mcp is a symlinked file: dependency. Keeping it external means it is
  // required at runtime rather than bundled, so SEATS_API_KEY is read from the
  // live process env instead of being inlined at build time.
  serverExternalPackages: ["seats-mcp"],
};

export default nextConfig;
