import { describe, it, expect, vi } from "vitest";
import { generateKeyPairSync, sign } from "node:crypto";
import { execFile } from "node:child_process";
import { createServer } from "node:http";
import { promisify } from "node:util";
import { mkdtemp, mkdir, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { nextDelay, watchWindowsStop, windowsStopFile } from "../src/supervisor.js";
import { launchAgentPlist, serviceFileBytes, servicePlan, systemdUnit, windowsTaskXml } from "../src/service.js";
import { appDataDir } from "../src/paths.js";
import { canonical, describeRelease, installUpdate, pruneVersions, readPointer, rollback, verifyRelease, writePointer } from "../src/update.js";
import { DEFAULT_CONFIG, loadConfig, saveConfig } from "../src/config.js";
import { layout } from "../src/paths.js";

const tmp = () => mkdtemp(join(tmpdir(), "sinkur-launcher-test-"));
const keys = () => {
  const { publicKey, privateKey } = generateKeyPairSync("ed25519");
  return { pub: publicKey.export({ type: "spki", format: "pem" }).toString(), priv: privateKey };
};
async function makeRelease(dir: string, version: string, priv?: ReturnType<typeof keys>["priv"]) {
  await mkdir(join(dir, "apps/launcher"), { recursive: true });
  await writeFile(join(dir, "apps/launcher/package.json"), JSON.stringify({ version }));
  await mkdir(join(dir, "node_modules/.pnpm/pkg@1/node_modules/pkg"), { recursive: true });
  await writeFile(join(dir, "node_modules/.pnpm/pkg@1/node_modules/pkg/index.js"), "module.exports = 1;\n");
  await symlink(".pnpm/pkg@1/node_modules/pkg", join(dir, "node_modules/pkg"));
  const r = await describeRelease(dir, version);
  const body = priv ? { ...r, signature: sign(null, Buffer.from(canonical(r)), priv).toString("base64") } : r;
  await writeFile(join(dir, "release.json"), JSON.stringify(body));
  return r;
}

describe("supervisor", () => {
  it("reports a responding app and exits cleanly after the login probe", async () => {
    const dir = await tmp();
    const server = createServer((req, res) => {
      res.writeHead(req.url === "/login" ? 200 : 404);
      res.end("Sign in");
    });
    try {
      await new Promise<void>((resolve, reject) => {
        server.once("error", reject);
        server.listen(0, "127.0.0.1", resolve);
      });
      const address = server.address();
      if (!address || typeof address === "string") throw new Error("Missing test port");
      const url = "http://localhost:" + address.port;
      await writeFile(layout(dir).lockFile, JSON.stringify({
        pid: process.pid, url, version: "test", startedAt: new Date().toISOString(),
      }));
      const { stdout } = await promisify(execFile)(process.execPath, ["bin/sinkur.mjs", "status"], {
        env: { ...process.env, SINKUR_DATA_DIR: dir }, timeout: 10000, windowsHide: true,
      });
      expect(stdout).toContain("(responding)");
    } finally {
      server.close();
      await rm(dir, { recursive: true, force: true });
    }
  }, 15000);

  it("honors only the current Windows stop request and shuts down once", async () => {
    const dir = await tmp();
    const lock = join(dir, "sinkur.lock");
    const request = windowsStopFile(lock, { pid: 42, startedAt: "2026-01-02T00:00:00Z" });
    const stale = windowsStopFile(lock, { pid: 42, startedAt: "2026-01-01T00:00:00Z" });
    const shutdown = vi.fn();
    vi.useFakeTimers();
    try {
      await writeFile(stale, "");
      watchWindowsStop(request, shutdown);
      vi.advanceTimersByTime(1000);
      expect(shutdown).not.toHaveBeenCalled();
      await writeFile(request, "");
      vi.advanceTimersByTime(2000);
      expect(shutdown).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("doubles up to 30 s and resets after a minute of uptime", () => {
    expect(nextDelay(0, 100)).toBe(1_000);
    expect(nextDelay(1_000, 100)).toBe(2_000);
    expect(nextDelay(16_000, 100)).toBe(30_000);
    expect(nextDelay(30_000, 100)).toBe(30_000);
    expect(nextDelay(30_000, 61_000)).toBe(1_000);
  });
});

describe("data folder and config", () => {
  it("follows each platform's convention and honors SINKUR_DATA_DIR", () => {
    expect(appDataDir({ APPDATA: "D:\\Roaming" }, "win32", "C:\\Users\\a")).toBe("D:\\Roaming\\Sinkur");
    expect(appDataDir({}, "win32", "C:\\Users\\a")).toBe("C:\\Users\\a\\AppData\\Roaming\\Sinkur");
    expect(appDataDir({}, "darwin", "/Users/a")).toBe("/Users/a/Library/Application Support/Sinkur");
    expect(appDataDir({}, "linux", "/home/a")).toBe("/home/a/.local/share/sinkur");
    expect(appDataDir({ SINKUR_DATA_DIR: "/x" }, "linux", "/home/a")).toBe("/x");
  });
  it("defaults to loopback-only, keeps unknown fields out and merges saved values", async () => {
    const d = await tmp();
    try {
      const l = layout(d);
      expect((await loadConfig(l)).lan).toBe(false);
      await saveConfig(l, { ...DEFAULT_CONFIG, tenantId: "t1", ports: { ...DEFAULT_CONFIG.ports, web: 5000 } });
      const c = await loadConfig(l);
      expect(c.tenantId).toBe("t1");
      expect(c.ports).toEqual({ web: 5000, api: 4310, pg: 4320 });
    } finally {
      await rm(d, { recursive: true, force: true });
    }
  });
});

describe("background start files", () => {
  const spec = { nodePath: "/opt/sinkur/node", entry: "/opt/sinkur/sinkur.mjs", dataDir: "/Users/a & b/Sinkur", logDir: "/Users/a & b/Sinkur/logs" };
  it("macOS LaunchAgent runs start at login, restarts on failure and escapes paths", () => {
    const p = launchAgentPlist(spec);
    expect(p).toContain("<string>start</string>");
    expect(p).toContain("<key>RunAtLoad</key><true/>");
    expect(p).toContain("/Users/a &amp; b/Sinkur");
    expect(p).not.toContain("a & b");
    expect(p).toContain("/Users/a &amp; b/Sinkur/logs/service.log");
    expect(servicePlan("darwin", spec, "/Users/a", 501).enable[0]).toEqual(["launchctl", "bootstrap", "gui/501", "/Users/a/Library/LaunchAgents/app.sinkur.local.plist"]);
  });
  it("systemd user unit quotes paths", () => {
    const u = systemdUnit({ ...spec, dataDir: '/home/a "x"' });
    expect(u).toContain('ExecStart="/opt/sinkur/node" "/opt/sinkur/sinkur.mjs" start');
    expect(u).toContain('Environment=SINKUR_DATA_DIR="/home/a \\"x\\""');
    expect(u).toContain("Restart=on-failure");
    expect(servicePlan("linux", spec, "/home/a").path).toBe("/home/a/.config/systemd/user/sinkur.service");
  });
  it("Windows task starts at logon, hidden, least privilege, restarting on failure", () => {
    const x = windowsTaskXml({ ...spec, nodePath: "C:\\Sinkur\\node.exe", entry: "C:\\Sinkur\\sinkur.mjs" });
    expect(x).toContain("<LogonTrigger>");
    expect(x).toContain("<RunLevel>LeastPrivilege</RunLevel>");
    expect(x).toContain("<Hidden>true</Hidden>");
    expect(x).toContain("<RestartOnFailure>");
    const plan = servicePlan("win32", { ...spec, dataDir: "C:\\Sinkur" });
    expect(plan.enable[0]).toEqual(expect.arrayContaining(["schtasks", "/Create", "C:\\Sinkur\\sinkur-task.xml"]));
    expect(serviceFileBytes("win32", x).toString("utf16le")).toBe("\uFEFF" + x);
  });
});

describe("release verification", () => {
  it("accepts a correctly signed release, links included", async () => {
    const d = await tmp();
    const k = keys();
    try {
      await makeRelease(d, "1.0.0", k.priv);
      const v = await verifyRelease(d, { publicKey: k.pub });
      expect(v.ok && v.signed).toBe(true);
      expect(v.ok && v.release.files["node_modules/pkg"]).toBe("link:.pnpm/pkg@1/node_modules/pkg");
    } finally {
      await rm(d, { recursive: true, force: true });
    }
  });
  it("refuses tampering, extra files, wrong keys, unsafe links and unsigned releases", async () => {
    const k = keys();
    const cases: [string, (d: string) => Promise<unknown>, RegExp, object?][] = [
      ["tampered", (d) => writeFile(join(d, "node_modules/.pnpm/pkg@1/node_modules/pkg/index.js"), "evil"), /checksum/],
      ["extra", (d) => writeFile(join(d, "extra.js"), "x"), /Unlisted/],
      ["wrong key", async () => undefined, /signature is not valid/, { publicKey: keys().pub }],
      ["unsigned", async (d) => { const j = JSON.parse(await readFile(join(d, "release.json"), "utf8")); delete j.signature; await writeFile(join(d, "release.json"), JSON.stringify(j)); }, /not signed/],
      ["link swapped", async (d) => { await rm(join(d, "node_modules/pkg")); await symlink("/etc", join(d, "node_modules/pkg")); }, /outside the release|checksum/],
    ];
    for (const [name, mutate, error, opts] of cases) {
      const d = await tmp();
      try {
        await makeRelease(d, "1.0.0", k.priv);
        await mutate(d);
        const v = await verifyRelease(d, { publicKey: k.pub, ...opts });
        expect(v.ok, name).toBe(false);
        if (!v.ok) expect(v.error, name).toMatch(error);
      } finally {
        await rm(d, { recursive: true, force: true });
      }
    }
  });
  it("allows an unsigned release only when explicitly allowed", async () => {
    const d = await tmp();
    try {
      await makeRelease(d, "1.0.0");
      expect((await verifyRelease(d)).ok).toBe(false);
      expect((await verifyRelease(d, { allowUnsigned: true })).ok).toBe(true);
    } finally {
      await rm(d, { recursive: true, force: true });
    }
  });
});

describe("update and rollback", () => {
  async function installed() {
    const root = await tmp();
    await mkdir(join(root, "versions/1.0.0"), { recursive: true });
    await writePointer(root, { version: "1.0.0", previous: null });
    const rel = await tmp();
    const release = await makeRelease(rel, "1.1.0");
    return { root, rel, release };
  }
  it("backs up, switches and keeps the previous version for rollback", async () => {
    const { root, rel, release } = await installed();
    const calls: string[] = [];
    const out = await installUpdate(root, rel, release, { backup: async () => (calls.push("backup"), "b.sinkurbackup"), stop: async () => void calls.push("stop"), startAndCheck: async (v) => void calls.push(`start ${v}`) });
    expect(out).toMatchObject({ status: "updated", version: "1.1.0", previous: "1.0.0", backup: "b.sinkurbackup" });
    expect(calls).toEqual(["backup", "stop", "start 1.1.0"]);
    expect(await readPointer(root)).toEqual({ version: "1.1.0", previous: "1.0.0" });
    expect(existsSync(join(root, "versions/1.1.0/node_modules/pkg/index.js"))).toBe(true);
    expect(await rollback(root, { stop: async () => undefined, startAndCheck: async () => undefined })).toBe("1.0.0");
    expect(await readPointer(root)).toEqual({ version: "1.0.0", previous: "1.1.0" });
  });
  it("goes back automatically when the new version does not start", async () => {
    const { root, rel, release } = await installed();
    const started: string[] = [];
    const out = await installUpdate(root, rel, release, {
      backup: async () => null,
      stop: async () => undefined,
      startAndCheck: async (v) => {
        started.push(v);
        if (v === "1.1.0") throw new Error("web app keeps stopping");
      },
    });
    expect(out).toMatchObject({ status: "rolled_back", version: "1.0.0", error: "web app keeps stopping" });
    expect(started).toEqual(["1.1.0", "1.0.0"]);
    expect(await readPointer(root)).toEqual({ version: "1.0.0", previous: null });
  });
  it("refuses a rollback with nothing to go back to, and prunes all but two versions", async () => {
    const { root } = await installed();
    await expect(rollback(root, { stop: async () => undefined, startAndCheck: async () => undefined })).rejects.toThrow(/no earlier version/);
    for (const v of ["0.9.0", "1.1.0"]) await mkdir(join(root, "versions", v), { recursive: true });
    await writePointer(root, { version: "1.1.0", previous: "1.0.0" });
    expect(await pruneVersions(root)).toEqual(["0.9.0"]);
  });
});

describe("shipped publisher settings", async () => {
  const { parseBuildEnv } = await import("../src/env.js");
  it("reads only known settings", () => {
    expect(parseBuildEnv('SINKUR_GOOGLE_CLIENT_ID="abc.apps"\n# note\nDATABASE_URL=postgres://evil\nSINKUR_MICROSOFT_CLIENT_ID = 123 \nPATH=/evil')).toEqual({ SINKUR_GOOGLE_CLIENT_ID: "abc.apps", SINKUR_MICROSOFT_CLIENT_ID: "123" });
  });
});
