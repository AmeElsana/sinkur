import { describe, it, expect } from "vitest";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";

const base = process.env.API_URL ?? "http://127.0.0.1:3001";
const tenant = process.env.DEV_TENANT_ID;
const fixtures = process.env.SINKUR_MAIL_FIXTURE_DIR;
const T = `${base}/v1/tenants/${tenant}`;
const adminId = process.env.DEV_CLERK_USER_ID ?? "user_bootstrap_admin";
const techId = process.env.DEV_TECHNICIAN_CLERK_USER_ID ?? "tech_pilot_1";
const tag = String(Date.now()).slice(-7);
async function api(path: string, init: { method?: string; json?: unknown; as?: string } = {}) {
  const method = init.method ?? "GET";
  const res = await fetch(T + path, { method, headers: { "content-type": "application/json", "x-clerk-user-id": init.as ?? adminId }, body: init.json !== undefined ? JSON.stringify(init.json) : method === "GET" || method === "DELETE" ? undefined : "{}" });
  return { status: res.status, body: (await res.json().catch(() => ({}))) as any };
}
const eml = (id: string, to: string, subject: string, body: string) => `Message-ID: <${id}@fixture.test>\r\nDate: ${new Date(Date.now() - 3600_000).toUTCString()}\r\nFrom: Riley Chen <rchen${tag}@oakridge-pm.example>\r\nTo: ${to}\r\nSubject: ${subject}\r\nContent-Type: text/plain; charset=utf-8\r\n\r\n${body}\r\n`;
async function sync(address: string, files: Record<string, string>) {
  const dir = join(fixtures!, address);
  await mkdir(dir, { recursive: true });
  for (const [n, c] of Object.entries(files)) await writeFile(join(dir, n), c);
  const list = (await api("/mail-accounts")).body.accounts as { id: string; address: string }[];
  const id = list.find((a) => a.address === address)?.id ?? (await api("/mail-accounts/fixture", { method: "POST", json: { address } })).body.account.id;
  const r = await api(`/mail-accounts/${id}/sync?wait=1`, { method: "POST" });
  expect(r.body.status).toBe("succeeded");
  return id as string;
}

describe.runIf(Boolean(tenant && process.env.RUN_INTEGRATION_TESTS && fixtures))("operations", () => {
  const inbox = `ops${tag}@fictional-decorating.example`;
  const WO = `55${tag}`;
  const woBody = (unit: string, wo = WO) => `Work Order #: ${wo}\nWork Order Date: 04/02/2026\nRequested Completion: 04/09/2026\nProperty: 1200 Birch Lane, Unit ${unit}, Fairfax, VA 22030\nDescription: Repaint living room walls after tenant move-out.\nProperty Manager: Riley Chen\nEmail: rchen${tag}@oakridge-pm.example`;
  let jobId = "";
  let taskId = "";

  it("creates one scheduling task per accepted work order and never regenerates it after completion", async () => {
    await sync(inbox, { "1.eml": eml(`ops-wo-${tag}`, inbox, `Work Order ${WO}`, woBody("101")) });
    const rec = ((await api("/records?limit=500")).body.records as any[]).find((r) => r.workOrderNumber === WO);
    expect(rec).toBeTruthy();
    const accepted = await api(`/records/${rec.id}/accept`, { method: "POST", json: {} });
    expect(accepted.status).toBe(200);
    jobId = accepted.body.jobId;
    const job = (await api(`/jobs/${jobId}`)).body;
    expect(job.originalWorkOrderDate).toBe("2026-04-02");
    expect(job.requestedCompletionDate).toBe("2026-04-09");
    const t = (await api(`/tasks?jobId=${jobId}`)).body.items;
    expect(t.length).toBe(1);
    expect(t[0]).toMatchObject({ source: "record", status: "open", dueOn: "2026-04-09" });
    taskId = t[0].id;
    const done = await api(`/tasks/${taskId}`, { method: "PATCH", json: { version: t[0].version, status: "done" } });
    expect(done.status).toBe(200);
    // Undo the acceptance and accept again, then re-sync full history: still one task, still done.
    expect((await api(`/records/${rec.id}/reopen`, { method: "POST" })).status).toBe(200);
    const again = await api(`/records/${rec.id}/accept`, { method: "POST", json: {} });
    expect(again.body.jobId).toBe(jobId);
    const acct = ((await api("/mail-accounts")).body.accounts as any[]).find((a) => a.address === inbox);
    await api(`/mail-accounts/${acct.id}`, { method: "PATCH", json: { historyTargetDays: 0 } });
    await api(`/mail-accounts/${acct.id}/sync?wait=1`, { method: "POST" });
    const after = (await api(`/tasks?jobId=${jobId}`)).body.items;
    expect(after.length).toBe(1);
    expect(after[0].status).toBe("done");
    // Deleting a system task only completes it, so its key keeps blocking regeneration.
    expect((await api(`/tasks/${taskId}`, { method: "DELETE" })).body).toMatchObject({ deleted: false });
  });

  it("keeps completed tasks below open ones and limits technicians to their own tasks", async () => {
    const a = await api("/tasks", { method: "POST", json: { title: `Buy primer ${tag}`, jobId, dueOn: "2026-04-05" } });
    const b = await api("/tasks", { method: "POST", json: { title: `Call tenant ${tag}`, jobId, assigneeClerkUserId: techId } });
    expect(a.status).toBe(201);
    expect((await api("/tasks", { method: "POST", json: { title: "" } })).status).toBe(400);
    expect((await api("/tasks", { method: "POST", json: { title: "x", dueOn: "2026-13-40" } })).status).toBe(400);
    const items = (await api(`/tasks?jobId=${jobId}`)).body.items as any[];
    expect(items.map((t) => t.status)).toEqual(["open", "open", "done"]);
    expect(items[0].id).toBe(a.body.task.id);
    // Technician: sees and completes only their own task; cannot edit titles or others' tasks.
    const mine = (await api("/tasks", { as: techId })).body.items as any[];
    expect(mine.some((t) => t.id === b.body.task.id)).toBe(true);
    expect(mine.some((t) => t.id === a.body.task.id)).toBe(false);
    expect((await api(`/tasks/${a.body.task.id}`, { method: "PATCH", as: techId, json: { version: 1, status: "done" } })).status).toBe(403);
    expect((await api(`/tasks/${b.body.task.id}`, { method: "PATCH", as: techId, json: { version: 1, title: "renamed" } })).status).toBe(403);
    expect((await api(`/tasks/${b.body.task.id}`, { method: "PATCH", as: techId, json: { version: 1, status: "done" } })).status).toBe(200);
    expect((await api(`/tasks/${b.body.task.id}`, { method: "PATCH", json: { version: 1, status: "open" } })).status).toBe(409);
    expect((await api("/tasks", { method: "POST", as: techId, json: { title: "x" } })).status).toBe(403);
  });

  it("rejects overlaps, allows adjacent bookings and preserves the original on a failed move", async () => {
    const start = new Date(Date.UTC(2031, 0, 6 + Number(tag) % 300, 14));
    const iso = (h: number) => new Date(start.getTime() + h * 3600_000).toISOString();
    const first = await api(`/jobs/${jobId}/appointments`, { method: "POST", json: { startsAt: iso(0), endsAt: iso(2), technicianClerkUserId: techId, kind: "estimate" } });
    expect(first.status).toBe(201);
    expect(first.body.conflicts).toEqual([]);
    const race = await Promise.all([1, 2].map(() => api(`/jobs/${jobId}/appointments`, { method: "POST", json: { startsAt: iso(2), endsAt: iso(5), technicianClerkUserId: techId, kind: "visit" } })));
    expect(race.map(r => r.status).sort()).toEqual([201, 409]);
    const second = race.find(r => r.status === 201)!;
    expect(second.status).toBe(201);
    const conflict = await api(`/appointments/${second.body.appointment.id}`, { method: "PATCH", json: { version: 1, startsAt: iso(1) } });
    expect(conflict.status).toBe(409);
    expect(conflict.body.conflicts.map((c: { id: string }) => c.id)).toContain(first.body.appointment.id);
    expect((await api(`/jobs/${jobId}/appointments`, { method: "POST", json: { startsAt: iso(3), endsAt: iso(2) } })).status).toBe(400);
    const listed = (await api(`/appointments?jobId=${jobId}`)).body.items;
    expect(listed.length).toBe(2);
    expect((await api(`/jobs/${jobId}`)).body.status).toBe("unscheduled");
    const week = (await api(`/appointments?from=${iso(-24)}&to=${iso(48)}`)).body.items as any[];
    expect(week.filter((a) => a.jobId === jobId).length).toBe(2);
    expect((await api(`/appointments?from=${iso(-24)}&to=${iso(48)}`, { as: techId })).body.items.length).toBeGreaterThanOrEqual(2);
    const moved = await api(`/appointments/${second.body.appointment.id}`, { method: "PATCH", json: { version: 1, startsAt: iso(3), endsAt: iso(6) } });
    expect(moved.body.conflicts).toEqual([]);
    expect((await api(`/appointments/${first.body.appointment.id}`, { method: "PATCH", json: { version: 1, status: "canceled" } })).status).toBe(200);
    expect((await api(`/appointments?jobId=${jobId}`)).body.items.length).toBe(1);
  });

  it("serves job board filters, saved views, Today preferences and the Property Book", async () => {
    await sync(inbox, { "2.eml": eml(`ops-wo2-${tag}`, inbox, `Work Order 66${tag}`, woBody("102", `66${tag}`)) });
    const rec = ((await api("/records?limit=500")).body.records as any[]).find((r) => r.workOrderNumber === `66${tag}`);
    const acc = await api(`/records/${rec.id}/accept`, { method: "POST", json: {} });
    expect(acc.status).toBe(200);
    const board = (await api(`/job-board?q=${WO}&era=current`)).body.items;
    expect(board.length).toBe(1);
    expect(board[0]).toMatchObject({ id: jobId, openTasks: 1, address: expect.stringContaining("Unit 101") });
    expect((await api(`/job-board?q=${WO}&era=historical`)).body.items.length).toBe(0);
    const view = await api("/saved-views", { method: "POST", json: { name: `Birch ${tag}`, filters: { q: "Birch", era: "current", evil: "x" }, layout: "kanban" } });
    expect(view.body.view).toMatchObject({ layout: "kanban", filters: { q: "Birch", era: "current" } });
    expect((await api("/saved-views")).body.items.some((v: { id: string }) => v.id === view.body.view.id)).toBe(true);
    expect((await api(`/saved-views/${view.body.view.id}`, { method: "DELETE" })).body.deleted).toBe(true);
    // Today: preset from the business profile, per-person layout, dismissible briefing.
    const pref = (await api("/preferences/today")).body;
    expect(pref.modules.length).toBe(8);
    const reordered = [...pref.modules].reverse().map((m: { id: string }, i: number) => (i === 0 ? { ...m, hidden: true } : m));
    const saved = (await api("/preferences/today", { method: "PUT", json: { modules: reordered, dismissBriefing: "2026-12-31" } })).body;
    expect(saved.modules[0]).toMatchObject({ id: reordered[0].id, hidden: true });
    expect(saved.briefingDismissedOn).toBe("2026-12-31");
    expect((await api("/preferences/today", { method: "PUT", json: { reset: true, dismissBriefing: null } })).body.customized).toBe(false);
    // Property Book: both units are separate properties grouped under one building.
    const book = (await api("/property-book?q=1200 Birch")).body.buildings as any[];
    const building = book.find((b) => b.units.some((u: { customer: string }) => u.customer));
    const units = building.units.map((u: { unit: string }) => u.unit);
    expect(units).toEqual(expect.arrayContaining(["101", "102"]));
    const detail = (await api(`/properties/${board[0].propertyId}`)).body;
    expect(detail.currentJobs.map((j: { id: string }) => j.id)).toContain(jobId);
    expect(detail.siblings.map((s: { unit: string }) => s.unit)).toContain("102");
    expect(detail.correspondence.length).toBeGreaterThanOrEqual(1);
    const ws = (await api(`/jobs/${jobId}/workspace`)).body;
    expect(ws.appointments.map((a: { status: string }) => a.status).sort()).toEqual(["canceled", "planned"]);
    expect(ws.tasks[ws.tasks.length - 1].status).toBe("done");
    expect((await api("/property-book", { as: techId })).status).toBe(403);
  });
});
