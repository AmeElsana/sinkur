import { redirect } from "next/navigation";
import { apiGet } from "@/lib/server-api";
import { Today, type MailSummary, type ReviewSummary, type Workspace } from "./today";
import type { Task } from "@/components/task-list";
import type { TodayPrefs } from "./today-customize";
import "./today.css";

export const dynamic = "force-dynamic";

async function writeBriefing(count: number) {
  const key = process.env.OPENAI_API_KEY;
  if (!key || !count) return null;
  try {
    const response = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      signal: AbortSignal.timeout(3500),
      body: JSON.stringify({
        model: process.env.SINKUR_BRIEFING_MODEL || "gpt-4o-mini",
        messages: [{ role: "user", content: `Write one concise dispatcher briefing sentence about this fact: ${count} open service jobs await scheduling. Mention the count. Do not infer urgency, dates, capacity, or other facts.` }],
      }),
    });
    if (!response.ok) return null;
    const result = await response.json();
    const text = result.choices?.[0]?.message?.content;
    return typeof text === "string" && text.trim() ? text.trim() : null;
  } catch {
    return null;
  }
}

export default async function HomePage() {
  if(process.env.SINKUR_FIRST_RUN_WIZARD==="1" && process.env.DEV_TENANT_ID){
    const state=await apiGet<{completed:boolean}>(`/v1/tenants/${process.env.DEV_TENANT_ID}/email-workspace/setup`).catch(()=>null);
    if(state&&!state.completed)redirect("/setup");
  }
  let workspace: Workspace | null = null;
  let review: ReviewSummary | null = null;
  let mail: MailSummary | null = null;
  let tasks: Task[] | null = null;
  let prefs: TodayPrefs | undefined;
  const tenant = process.env.DEV_TENANT_ID;
  if (tenant) {
    let accounts: { accounts: { status: string; lastSuccessAt: string | null; lastError: string | null }[] } | null;
    let taskList: { items: Task[] } | null;
    let prefList: TodayPrefs | null;
    [workspace, review, accounts, taskList, prefList] = await Promise.all([
      // The calendar remains navigable while dispatch is offline.
      apiGet<Workspace>(`/v1/tenants/${tenant}/today`).catch(() => null),
      apiGet<ReviewSummary>(`/v1/tenants/${tenant}/review/summary`).catch(() => null),
      apiGet<{ accounts: { status: string; lastSuccessAt: string | null; lastError: string | null }[] }>(`/v1/tenants/${tenant}/mail-accounts`).catch(() => null),
      apiGet<{ items: Task[] }>(`/v1/tenants/${tenant}/tasks`).catch(() => null),
      apiGet<TodayPrefs>(`/v1/tenants/${tenant}/preferences/today`).catch(() => null),
    ]);
    tasks = taskList?.items ?? null;
    prefs = prefList ?? undefined;
    const live = accounts?.accounts.filter((a) => a.status !== "disconnected") ?? [];
    mail = accounts ? { accounts: live.length, attention: live.filter((a) => a.status === "needs_reauth" || a.lastError).length, lastSuccessAt: live.map((a) => a.lastSuccessAt).filter((x): x is string => Boolean(x)).sort().at(-1) ?? null } : null;
  }
  const briefing = await writeBriefing(workspace?.followups.length ?? 0);
  return <Today workspace={workspace} briefing={briefing} review={review} mail={mail} tasks={tasks} prefs={prefs}
    technician={process.env.DEV_TECHNICIAN_CLERK_USER_ID ?? "tech_pilot_1"} />;
}
