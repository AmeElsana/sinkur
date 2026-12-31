import { existsSync } from "node:fs";
import { appendFile, mkdir } from "node:fs/promises";
import { join } from "node:path";
import EmbeddedPostgres from "embedded-postgres";
import postgres from "postgres";
import type { Config } from "./config.js";
import type { Layout } from "./paths.js";

/**
 * Sinkur's own PostgreSQL 16, stored in the data folder and listening only on 127.0.0.1.
 * Ships as an npm package with per-platform binaries, so no separate database install is needed.
 */
export async function startPostgres(l: Layout, c: Config, secret: string) {
  await mkdir(l.logsDir, { recursive: true, mode: 0o700 });
  const logFile = join(l.logsDir, "postgres.log");
  const write = (m: unknown) => void appendFile(logFile, `${m instanceof Buffer ? m.toString() : String(m)}\n`).catch(() => undefined);
  const pg = new EmbeddedPostgres({
    databaseDir: l.pgDir,
    user: "sinkur",
    password: secret,
    port: c.ports.pg,
    persistent: true,
    authMethod: "scram-sha-256",
    autoRehydrateSymlinks: true,
    // Same settings as the earlier portable launcher, so its data folders open unchanged. No Unix socket: TCP on loopback only.
    initdbFlags: ["--encoding=UTF8", "--locale=C"],
    postgresFlags: ["-c", "listen_addresses=127.0.0.1", "-c", "unix_socket_directories="],
    onLog: write,
    onError: write,
  });
  if (!existsSync(join(l.pgDir, "PG_VERSION"))) await pg.initialise();
  await pg.start();
  const admin = postgres({ host: "127.0.0.1", port: c.ports.pg, user: "sinkur", password: secret, database: "postgres", max: 1, onnotice: () => undefined });
  try {
    const [exists] = await admin`select 1 as ok from pg_database where datname = 'sinkur'`;
    if (!exists) await admin.unsafe("create database sinkur");
  } finally {
    await admin.end();
  }
  return pg;
}

/** Creates the one business an installed copy holds, the first time it starts. Accounts are created on the sign-in screen. */
export async function ensureTenant(url: string, current: string | null): Promise<string> {
  const db = postgres(url, { max: 1, onnotice: () => undefined });
  try {
    if (current) {
      const [row] = await db`select id from tenants where id = ${current}`;
      if (row) return current;
    }
    const [existing] = await db`select id from tenants where slug = 'local' limit 1`;
    if (existing) return (existing as { id: string }).id;
    // A data folder from the earlier portable launcher holds exactly one business (slug "pilot"): adopt it.
    const all = await db`select id from tenants limit 2`;
    if (all.length === 1) return (all[0] as { id: string }).id;
    const [made] = await db`insert into tenants (slug, name) values ('local', 'My business') returning id`;
    return (made as { id: string }).id;
  } finally {
    await db.end();
  }
}
