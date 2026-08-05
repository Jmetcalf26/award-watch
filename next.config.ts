import { fileURLToPath } from "node:url";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  turbopack: {
    // seats-mcp is a file: dependency symlinked to ../seats.aero-mcp-server,
    // which sits outside this project. Turbopack refuses to resolve outside
    // its root, so the root has to be the parent of both directories.
    root: fileURLToPath(new URL("..", import.meta.url)),
  },
  // Keep the package required at runtime rather than bundled, so
  // SEATS_API_KEY is read from the live process env, not inlined at build.
  serverExternalPackages: ["seats-mcp"],
};

export default nextConfig;
