import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import type { NextConfig } from "next";

function loadRepoRootEnv() {
  const envPath = path.join(__dirname, "../..", ".env");
  if (!existsSync(envPath)) return;
  for (const line of readFileSync(envPath, "utf8").split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq <= 0) continue;
    const key = trimmed.slice(0, eq).trim();
    const value = trimmed.slice(eq + 1).trim();
    if (process.env[key] === undefined) process.env[key] = value;
  }
}

loadRepoRootEnv();

const nextConfig: NextConfig = {
  // Keep the browser's host on login redirects. Normalizing 127.0.0.1 to
  // localhost puts the new session cookie on a different origin.
  skipMiddlewareUrlNormalize: true,
  transpilePackages: [],
};

export default nextConfig;
