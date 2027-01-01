import { createHash, randomUUID } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import { mkdir, rename, rm, stat, readdir } from "node:fs/promises";
import { join, basename } from "node:path";
import { createGunzip, createGzip } from "node:zlib";
import { createInterface } from "node:readline";
import { once } from "node:events";
import { sql } from "drizzle-orm";
import type { Db } from "@sinkur/db";
import { backupDir } from "./data-dir.js";

/**
 * Backup format (version 1): gzip-compressed NDJSON.
 *   line 1: {"sinkurBackup":1, tenantId, tenantName, createdAt, migrations, tables:{name:[columns]}}
 *   then:   {"t":"<table>","r":{...row as JSON...}}
 *   last:   {"end":true,"rows":N,"sha256":"<hash of every preceding line>"}
 * Rows are written with row_to_json and restored with json_populate_recordset, so types round-trip.
 * Sessions and the backup log are left out. Mail passwords and tokens are not in the database at all,
 * so a restored mailbox on another computer must be reconnected.
 */
export const BACKUP_VERSION = 1;
// Sessions, the backup log and the commercial license belong to this installation, not to the business records.
const SKIP = new Set(["auth_sessions", "backup_runs", "commercial_license", "__drizzle_migrations"]);
// A first restore on a new installation needs the accounts. A data rewind on this
// installation must never undo a revocation, password change or network decision.
const CURRENT_ACCESS = new Set(["staff_memberships", "membership_revocations", "local_users", "security_settings"]);
const SETTLEMENTS = "processor_sandbox_settlements";
const NAME = /^sinkur-[0-9a-f-]{36}-\d{8}T\d{6}Z(-[a-z-]+)?\.sinkurbackup$/;

export type BackupResult = { fileName: string; path: string; bytes: number; rows: number; sha256: string; tables: Record<string, number> };
export type Manifest = { sinkurBackup: number; tenantId: string; tenantName: string | null; createdAt: string; migrations: number; tables: Record<string, string[]> };

const q = (ident: string) => `"${ident.replace(/"/g, '""')}"`;

/** Tenant tables (every public table with tenant_id) in an order where parents come before children. */
export async function tenantTablesInOrder(db: Db): Promise<string[]> {
  const tables = (await db.execute(sql`
    select c.table_name as name from information_schema.columns c
    join information_schema.tables t on t.table_name = c.table_name and t.table_schema = c.table_schema
    where c.table_schema = 'public' and c.column_name = 'tenant_id' and t.table_type = 'BASE TABLE'
    order by 1`)) as unknown as { name: string }[];
  const names = tables.map((t) => t.name).filter((n) => !SKIP.has(n));
  const edges = (await db.execute(sql`
    select c.conrelid::regclass::text as child, c.confrelid::regclass::text as parent
    from pg_constraint c where c.contype = 'f' and c.connamespace = 'public'::regnamespace`)) as unknown as { child: string; parent: string }[];
  const deps = new Map(names.map((n) => [n, new Set<string>()]));
  for (const e of edges) if (e.child !== e.parent && deps.has(e.child) && deps.has(e.parent)) deps.get(e.child)!.add(e.parent);
  const out: string[] = [];
  const state = new Map<string, number>();
  const visit = (n: string, path: string[]) => {
    if (state.get(n) === 2) return;
    if (state.get(n) === 1) throw new Error(`Foreign keys form a cycle: ${[...path, n].join(" -> ")}`);
    state.set(n, 1);
    for (const p of deps.get(n)!) visit(p, [...path, n]);
    state.set(n, 2);
    out.push(n);
  };
  for (const n of names) visit(n, []);
  return out;
}

async function columnsOf(db: Db, table: string): Promise<string[]> {
  const rows = (await db.execute(sql`select column_name as c from information_schema.columns where table_schema='public' and table_name=${table} order by ordinal_position`)) as unknown as { c: string }[];
  return rows.map((r) => r.c);
}
async function migrationCount(db: Db): Promise<number> {
  try {
    const [r] = (await db.execute(sql`select count(*)::int as n from drizzle.__drizzle_migrations`)) as unknown as { n: number }[];
    return r?.n ?? 0;
  } catch {
    return 0;
  }
}

const stamp = (d = new Date()) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d+Z$/, "Z");

export async function createBackup(db: Db, tenantId: string, opts: { label?: string; dir?: string } = {}): Promise<BackupResult> {
  const dir = opts.dir ?? backupDir();
  await mkdir(dir, { recursive: true, mode: 0o700 });
  const [tenant] = (await db.execute(sql`select row_to_json(t) as r, t.name as name from tenants t where id = ${tenantId}`)) as unknown as { r: Record<string, unknown>; name: string | null }[];
  if (!tenant) throw Object.assign(new Error("Business not found."), { code: "not_found" });
  const tables = await tenantTablesInOrder(db);
  const columns: Record<string, string[]> = {};
  for (const t of tables) columns[t] = await columnsOf(db, t);
  columns.tenants = await columnsOf(db, "tenants");
  const label = opts.label ? `-${opts.label.toLowerCase().replace(/[^a-z]+/g, "-").replace(/^-|-$/g, "").slice(0, 30)}` : "";
  const fileName = `sinkur-${tenantId}-${stamp()}${label}.sinkurbackup`;
  const finalPath = join(dir, fileName);
  const tmpPath = join(dir, `.${fileName}.${randomUUID()}.partial`);
  const gz = createGzip();
  const file = createWriteStream(tmpPath, { mode: 0o600 });
  gz.pipe(file);
  const hash = createHash("sha256");
  const write = async (obj: unknown) => {
    const line = JSON.stringify(obj) + "\n";
    hash.update(line);
    if (!gz.write(line)) await once(gz, "drain");
  };
  const counts: Record<string, number> = {};
  let rows = 0;
  try {
    // One repeatable-read snapshot so every table is copied as of the same moment.
    await db.transaction(
      async (tx) => {
        const manifest: Manifest = { sinkurBackup: BACKUP_VERSION, tenantId, tenantName: tenant.name, createdAt: new Date().toISOString(), migrations: await migrationCount(tx as unknown as Db), tables: columns };
        await write(manifest);
        await write({ t: "tenants", r: tenant.r });
        counts.tenants = 1;
        rows++;
        for (const t of tables) {
          let n = 0;
          let last = "";
          // Page by ctid-independent key: primary keys here are uuids, so page on id::text.
          const hasId = columns[t]!.includes("id");
          for (;;) {
            const page = (await tx.execute(
              hasId
                ? sql`select row_to_json(x) as r, x.id::text as k from ${sql.raw(q(t))} x where x.tenant_id = ${tenantId} and x.id::text > ${last} order by x.id::text limit 1000`
                : sql`select row_to_json(x) as r, '' as k from ${sql.raw(q(t))} x where x.tenant_id = ${tenantId}`,
            )) as unknown as { r: unknown; k: string }[];
            for (const p of page) await write({ t, r: p.r });
            n += page.length;
            if (!hasId || page.length < 1000) break;
            last = page[page.length - 1]!.k;
          }
          counts[t] = n;
          rows += n;
        }
      },
      { isolationLevel: "repeatable read", accessMode: "read only" },
    );
    const digest = hash.digest("hex");
    gz.end(JSON.stringify({ end: true, rows, sha256: digest }) + "\n");
    await once(file, "finish");
    await rename(tmpPath, finalPath);
    const { size } = await stat(finalPath);
    return { fileName, path: finalPath, bytes: size, rows, sha256: digest, tables: counts };
  } catch (e) {
    gz.destroy();
    file.destroy();
    await rm(tmpPath, { force: true });
    throw e;
  }
}

/** Reads and verifies a backup without changing anything. */
export async function readBackup(path: string): Promise<{ manifest: Manifest; data: Map<string, unknown[]>; rows: number }> {
  const rl = createInterface({ input: createReadStream(path).pipe(createGunzip()), crlfDelay: Infinity });
  const hash = createHash("sha256");
  let manifest: Manifest | null = null;
  let footer = null as { end: true; rows: number; sha256: string } | null;
  const data = new Map<string, unknown[]>();
  let rows = 0;
  try {
    for await (const raw of rl) {
      if (!raw) continue;
      if (footer) throw new Error("Data after the end marker.");
      const obj = JSON.parse(raw) as Record<string, unknown>;
      if (obj.end === true) {
        footer = obj as unknown as { end: true; rows: number; sha256: string };
        continue;
      }
      hash.update(raw + "\n");
      if (!manifest) {
        if (obj.sinkurBackup !== BACKUP_VERSION) throw new Error("This is not a Sinkur backup, or it was made by a newer version.");
        manifest = obj as unknown as Manifest;
        continue;
      }
      const t = obj.t as string;
      if (!(t in manifest.tables)) throw new Error(`Unexpected table ${t}.`);
      if (!data.has(t)) data.set(t, []);
      data.get(t)!.push(obj.r);
      rows++;
    }
  } catch (e) {
    if (e instanceof SyntaxError || (e as { code?: string }).code === "Z_BUF_ERROR" || (e as { code?: string }).code === "Z_DATA_ERROR") throw new Error("The backup file is damaged or incomplete.");
    throw e;
  }
  if (!manifest || !footer) throw new Error("The backup file is damaged or incomplete.");
  if (footer.rows !== rows || footer.sha256 !== hash.digest("hex")) throw new Error("The backup file failed its integrity check.");
  return { manifest, data, rows };
}

export type RestoreResult = { tenantId: string; rows: number; tables: Record<string, number>; safetyBackup: string | null; mailAccountsToReconnect: number };

/**
 * Replaces one business's data with the backup's, in a single transaction: either all of it is restored or nothing changes.
 * A safety backup of the current data is taken first (when the business exists), so a restore can itself be undone.
 */
export async function restoreBackup(db: Db, path: string, opts: { expectTenantId?: string; dir?: string; credentialExists?: (ref: string) => Promise<boolean> } = {}): Promise<RestoreResult> {
  const { manifest, data } = await readBackup(path);
  if (opts.expectTenantId && manifest.tenantId !== opts.expectTenantId) throw Object.assign(new Error("This backup belongs to a different business."), { code: "wrong_tenant" });
  const current = await migrationCount(db);
  if (manifest.migrations > current) throw Object.assign(new Error("This backup was made by a newer version of Sinkur. Update Sinkur, then restore."), { code: "newer_backup" });
  const tenantId = manifest.tenantId;
  for (const [table, records] of data) {
    const key = table === "tenants" ? "id" : "tenant_id";
    if (records.some((row) => (row as Record<string, unknown>)?.[key] !== tenantId.toLowerCase())) {
      throw Object.assign(new Error("A backup record belongs to a different business."), { code: "wrong_tenant" });
    }
  }
  const [exists] = (await db.execute(sql`select 1 as ok from tenants where id = ${tenantId}`)) as unknown as { ok: number }[];
  const safety = exists ? await createBackup(db, tenantId, { label: "before-restore", dir: opts.dir }) : null;
  const order = await tenantTablesInOrder(db);
  const restoreTables = exists ? order.filter((t) => !CURRENT_ACCESS.has(t)) : order;
  const counts: Record<string, number> = {};
  await db.transaction(async (tx) => {
    // New sessions and sandbox receipts take a foreign key lock on this business.
    if (exists) await tx.execute(sql`select id from tenants where id = ${tenantId} for update`);
    if (exists && order.includes("bank_receipts")) {
      // A bank or cash receipt cannot be rediscovered through a processor lookup.
      // Lock existing deposits before comparing, including a concurrent post or reversal.
      await tx.execute(sql`select id from bank_receipts where tenant_id=${tenantId} order by id for update`);
      const [lost] = await tx.execute(sql`
        with missing_receipts as (
          select * from bank_receipts where tenant_id=${tenantId}
          except select * from json_populate_recordset(null::bank_receipts, ${JSON.stringify(data.get("bank_receipts") ?? [])}::json)
        ), missing_payments as (
          select * from payments where tenant_id=${tenantId} and (method='cash' or receipt_id is not null)
          except select * from json_populate_recordset(null::payments, ${JSON.stringify(data.get("payments") ?? [])}::json)
        )
        select 1 from missing_receipts union all select 1 from missing_payments limit 1`);
      if (lost) throw Object.assign(new Error("The backup would lose or change a receipt. Restore separately and reconcile the ledger first."), {code:"receipt_conflict"});
    }
    if (exists && order.includes("digital_events")) {
      const [evidence] = await tx.execute(sql`select 1 from digital_events where tenant_id = ${tenantId} limit 1`);
      if (evidence) throw new Error("This business has protected estimate evidence. Restore to an isolated installation for review.");
    }
    // In the sandbox this ledger stands in for a processor outside the backup.
    // Deleting invoices nulls its foreign keys. Save the links for invoices that return.
    const links = exists ? await tx.execute(sql`
      select id, invoice_id from processor_sandbox_settlements
      where tenant_id = ${tenantId} and invoice_id is not null for update
    `) : [];
    if (exists) await tx.execute(sql`delete from auth_sessions where tenant_id = ${tenantId}`);
    for (const t of [...restoreTables].reverse()) {
      if (t === SETTLEMENTS) continue;
      await tx.execute(sql`delete from ${sql.raw(q(t))} where tenant_id = ${tenantId}`);
    }
    // Keep the business row (so its backup log survives) and bring its fields back to the backup's values.
    const tenantRow = data.get("tenants")?.[0];
    if (!tenantRow) throw new Error("The backup has no business record.");
    const tenantCols = (await columnsOf(tx as unknown as Db, "tenants")).filter((c) => manifest.tables.tenants?.includes(c)).map(q).join(", ");
    if (exists) await tx.execute(sql`update tenants set (${sql.raw(tenantCols)}) = (select ${sql.raw(tenantCols)} from json_populate_record(null::tenants, ${JSON.stringify(tenantRow)}::json)) where id = ${tenantId}`);
    else await tx.execute(sql`insert into tenants (${sql.raw(tenantCols)}) select ${sql.raw(tenantCols)} from json_populate_record(null::tenants, ${JSON.stringify(tenantRow)}::json)`);
    counts.tenants = 1;
    for (const t of restoreTables) {
      // Invoice rows precede settlements in the foreign key order.
      if (t === SETTLEMENTS && links.length) await tx.execute(sql`
        update processor_sandbox_settlements s set invoice_id = i.id
        from json_to_recordset(${JSON.stringify(links)}::json) as l(id uuid, invoice_id uuid)
        join invoices i on i.id = l.invoice_id and i.tenant_id = ${tenantId}
        where s.id = l.id and s.tenant_id = ${tenantId}
      `);
      const list = data.get(t) ?? [];
      counts[t] = list.length;
      if (!list.length) continue;
      // Only columns both the backup and this version know; newer columns take their defaults.
      const now = await columnsOf(tx as unknown as Db, t);
      // The event sequence belongs to this installation. Preserve evidence and regenerate local row IDs.
      const cols = now.filter((c) => !(t === "digital_events" && c === "id") && manifest.tables[t]?.includes(c)).map(q).join(", ");
      // One statement per table so rows that point at other rows of the same table are checked together.
      const insert = sql`insert into ${sql.raw(q(t))} (${sql.raw(cols)}) select ${sql.raw(cols)} from json_populate_recordset(null::${sql.raw(q(t))}, ${JSON.stringify(list)}::json)`;
      if (exists && t === SETTLEMENTS) {
        // Existing processor facts win. A safety backup can also relink an invoice
        // absent from the previous restore without overwriting a newer association.
        const result = await tx.execute(sql`${insert}
          on conflict (tenant_id, processor_reference) do update set invoice_id = excluded.invoice_id
          where processor_sandbox_settlements.invoice_id is null and excluded.invoice_id is not null
          returning id`);
        counts[t] = result.length;
      } else {
        await tx.execute(insert);
      }
    }
    if (order.includes("digital_access")) {
      await tx.execute(sql`update digital_access set revoked=true where tenant_id=${tenantId}`);
      await tx.execute(sql`update visit_invitations set revoked_at=now() where tenant_id=${tenantId} and revoked_at is null`);
      await tx.execute(sql`update booking_access set revoked_at=now() where tenant_id=${tenantId} and revoked_at is null`);
    }
    for (const t of Object.keys(manifest.tables)) if (t !== "tenants" && !order.includes(t) && (data.get(t)?.length ?? 0) > 0) throw new Error(`This version of Sinkur has no ${t} table; restore with the version that made the backup.`);
  });
  // Mail passwords stay on the computer they were entered on. Ask for a reconnect where the secret is missing.
  let reconnect = 0;
  const accounts = (await db.execute(sql`select id, credential_ref as ref from mail_accounts where tenant_id = ${tenantId} and credential_ref is not null and status = 'active'`)) as unknown as { id: string; ref: string }[];
  for (const a of accounts) {
    if (opts.credentialExists && (await opts.credentialExists(a.ref))) continue;
    await db.execute(sql`update mail_accounts set status = 'needs_reauth', last_error = 'Restored from a backup. Reconnect this mailbox.', updated_at = now() where id = ${a.id}`);
    reconnect++;
  }
  const rows = Object.values(counts).reduce((sum, n) => sum + n, 0);
  return { tenantId, rows, tables: counts, safetyBackup: safety?.fileName ?? null, mailAccountsToReconnect: reconnect };
}

export async function listBackups(tenantId: string, dir = backupDir()) {
  const names = await readdir(dir).catch(() => [] as string[]);
  const mine = names.filter((n) => NAME.test(n) && n.startsWith(`sinkur-${tenantId}-`)).sort().reverse();
  return Promise.all(mine.map(async (n) => ({ fileName: n, bytes: (await stat(join(dir, n))).size, createdAt: (await stat(join(dir, n))).mtime.toISOString() })));
}

/** Resolves a file name inside the backup folder. Refuses paths, so a request cannot reach other files. */
export function backupPath(fileName: string, dir = backupDir()) {
  if (basename(fileName) !== fileName || !NAME.test(fileName)) return null;
  return join(dir, fileName);
}
