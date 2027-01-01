#!/usr/bin/env node
// Entry point: loads the TypeScript launcher through tsx, the same loader the API runs with.
import { register } from "tsx/esm/api";
register();
await import("../src/cli.ts");
