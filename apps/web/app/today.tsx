"use client";

import Link from "next/link";
import dynamic from "next/dynamic";
import { useEffect, useMemo, useState, useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { scheduleJob } from "./actions/dispatch";
import { TaskList, type Task } from "@/components/task-list";
import { TodayCustomizer, type TodayPrefs } from "./today-customize";

type Job = { id: string; customerId: string; customer: string; type: string };
const VisitMap = dynamic(() => import("./visit-map"), {
  ssr: false, loading: () => <p className="quiet">Loading map…</p>,
});
export type Visit = Job & { at: string; technician: string };
export type ActiveJob = Job & { status: string; at: string | null; technician: string | null };
export type Workspace = { visits: Visit[]; followups: Job[]; activeJobs: ActiveJob[] };
const emptyBoard: ActiveJob[] = [];

function format(date: Date, options: Intl.DateTimeFormatOptions) {
  return date.toLocaleString("en-US", options);
}

function service(job: Job) {
  return job.type === "from_estimate" ? "Estimate work" : "Service call";
}

function weekOf(date: Date) {
  const monday = new Date(date);
  monday.setHours(0, 0, 0, 0);
  monday.setDate(monday.getDate() - (monday.getDay() + 6) % 7);
  return Array.from({ length: 7 }, (_, offset) => {
    const day = new Date(monday);
    day.setDate(day.getDate() + offset);
    return day;
  });
}

function Followup({ job, technician, selected }: { job: Job; technician: string; selected: Date }) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const router = useRouter();
  const localDate = [selected.getFullYear(), String(selected.getMonth() + 1).padStart(2, "0"),
    String(selected.getDate()).padStart(2, "0")].join("-");
  return <li className="follow-row">
    <Link className="customer-name" href={`/customers/${job.customerId}`}>{job.customer}</Link>
    <small>{service(job)} · Awaiting a visit</small>
    <button className="text-action" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? "Close" : "Schedule visit →"}</button>
    {open && <form className="visit-form" onSubmit={event => {
      event.preventDefault();
      const form = new FormData(event.currentTarget);
      setError("");
      start(async () => {
        try {
          await scheduleJob(job.id, technician, new Date(String(form.get("at"))).toISOString());
          setOpen(false);
          router.refresh();
        } catch { setError("Could not schedule this visit. Refresh the page and try again."); }
      });
    }}>
      <label>Visit time<input className="input" type="datetime-local" name="at" required defaultValue={localDate + "T09:00"} /></label>
      <small>Technician · {technician}</small>
      <button className="btn btn-primary" disabled={pending}>{pending ? "Scheduling…" : "Confirm visit"}</button>
      {error && <small role="alert">{error}</small>}
    </form>}
  </li>;
}

export type ReviewSummary = { count: number; urgent: number; high: number };
export type MailSummary = { accounts: number; lastSuccessAt: string | null; attention: number };
function since(iso: string | null) { if (!iso) return "not yet"; const m = Math.round((Date.now() - Date.parse(iso)) / 60000); return m < 1 ? "just now" : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric" }); }
const BANNERS = new Set(["briefing", "review", "inbox"]);
const DEFAULT_PREFS: TodayPrefs = { modules: ["briefing", "review", "tasks", "schedule", "map", "followups", "inbox", "workload"].map((id) => ({ id })), briefingDismissedOn: null, customized: false };
export function Today({ workspace, briefing, technician, review = null, mail = null, tasks = null, prefs = DEFAULT_PREFS }: { workspace: Workspace | null; briefing: string | null; technician: string; review?: ReviewSummary | null; mail?: MailSummary | null; tasks?: Task[] | null; prefs?: TodayPrefs }) {
  const [now, setNow] = useState<Date | null>(null);
  const [picked, setPicked] = useState<number | null>(null);
  const [showAll, setShowAll] = useState(false);
  const router = useRouter();
  async function saveDismiss(day: string | null) {
    await fetch("/api/ops/preferences/today", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ dismissBriefing: day }) }).catch(() => null);
    router.refresh();
  }
  useEffect(() => {
    setNow(new Date());
    const timer = setInterval(() => setNow(new Date()), 60000);
    return () => clearInterval(timer);
  }, []);
  const days = now ? weekOf(now) : [];
  const selected = days.find(day => day.getTime() === picked) ?? now;
  const groups = days.map(day => workspace?.visits.filter(visit => new Date(visit.at).toDateString() === day.toDateString()) ?? []);
  const index = days.findIndex(day => day.toDateString() === selected?.toDateString());
  const dateKey = selected?.toDateString();
  const agenda = useMemo(() => workspace?.visits.filter(visit => new Date(visit.at).toDateString() === dateKey) ?? [], [workspace, dateKey]);
  const today = selected?.toDateString() === now?.toDateString();
  const next = now && today ? agenda.find(visit => Date.parse(visit.at) >= now.getTime()) : null;
  const followups = workspace?.followups ?? [];
  const total = groups.reduce((sum, group) => sum + group.length, 0);
  const maximum = Math.max(1, ...groups.map(group => group.length));
  return <main className="today-home">
    <header className="today-heading"><div><p className="kicker">Office / Today</p>
      <h1>{now ? format(now, { weekday: "long" }) : "Today"}<span>.</span></h1>
      <p className="today-date">{now && format(now, { month: "long", day: "numeric", year: "numeric" })}</p></div>
      <Link className="btn btn-primary new-call" href="/queue#new-call">＋ New call</Link>
    </header>
    {(() => {
      const todayKey = now ? now.toLocaleDateString("en-CA") : null;
      const dismissed = Boolean(todayKey && prefs.briefingDismissedOn === todayKey);
      const blocks: Record<string, ReactNode> = {
        briefing: dismissed ? <p className="brief-restore"><button className="text-action" onClick={() => void saveDismiss(null)}>Show today's briefing</button></p> : <div className="brief-wrap"><section className="dispatch-brief"><div className="brief-symbol" aria-hidden="true">✦</div><div>
      <p className="kicker">{briefing ? "AI briefing" : "Dispatch briefing"}</p>
      {!workspace ? <p>Dispatch data is unavailable. <button className="retry" onClick={() => router.refresh()}>Retry</button></p>
        : followups.length ? <a href="#followups">{briefing || `${followups.length} ${followups.length === 1 ? "job needs" : "jobs need"} a visit time.`} <span aria-hidden="true">↗</span></a>
        : !workspace.activeJobs.length && !workspace.visits.length ? <p>No open jobs yet. <Link href="/email-workspace">Import work orders</Link> or start a <Link href="/queue#new-call">new call</Link>.</p>
        : <p>All open jobs have been scheduled.</p>}</div></section><button className="brief-dismiss text-action" aria-label="Dismiss today's briefing" onClick={() => todayKey && void saveDismiss(todayKey)}>Dismiss</button></div>,
        review: review && review.count > 0 ? <section className="dispatch-brief review-notice" aria-label="Needs review"><div><p className="kicker">Needs review</p>
      <Link href="/review">{review.count} {review.count === 1 ? "item needs" : "items need"} your confirmation{review.urgent ? ` · ${review.urgent} urgent` : ""} <span aria-hidden="true">→</span></Link></div></section> : null,
        inbox: <><section className="dispatch-brief"><div><p className="kicker">Project inbox</p><Link href="/email-workspace">Digest work orders, review receipts, and track project progress →</Link>
      <p className="mail-sync-line">{!mail || !mail.accounts ? <Link href="/settings/email">Connect business email</Link> : mail.attention ? <Link href="/settings/email">{mail.attention} email {mail.attention === 1 ? "account needs" : "accounts need"} attention</Link> : <>Email synced {now ? since(mail.lastSuccessAt) : ""} · {mail.accounts} {mail.accounts === 1 ? "account" : "accounts"}</>}</p></div></section></>,
        tasks: tasks ? <section className="task-sheet"><TaskList tasks={tasks.filter((t) => t.status === "open").slice(0, 6).concat(tasks.filter((t) => t.status === "done").slice(0, 3))} showJob title="Tasks" /><Link className="directory-link" href="/tasks">All tasks <span>↗</span></Link></section> : null,
        schedule: <><section className="schedule-sheet" aria-labelledby="schedule-title">
      <div className="section-heading"><h2 id="schedule-title">Schedule</h2><span>{days.length > 0 && format(days[0], {month:"short", day:"numeric"}) + " – " + format(days[6], {month:"short", day:"numeric"})}</span></div>
      <div className="week-strip" aria-label="Select schedule day">{days.map((day, i) => <button key={day.getTime()} aria-pressed={i === index} aria-label={format(day,{dateStyle:"full"})} onClick={() => setPicked(day.getTime())}>
        <small>{format(day,{weekday:"short"})}</small><strong>{day.getDate()}</strong><i data-busy={groups[i].length > 0} /></button>)}</div>
      <div className="agenda-heading"><h3>{today ? "Today" : selected ? format(selected,{weekday:"long"}) : "Schedule"} {workspace && <small>{agenda.length} {agenda.length === 1 ? "visit" : "visits"}</small>}</h3>
      </div>
      {agenda.map(visit => <div key={visit.id}>
        {next === visit && now && <div className="now-line">Now · {format(now,{hour:"numeric",minute:"2-digit"})}</div>}
        <Link href={`/jobs/${visit.id}`} className="agenda-row"><time>{format(new Date(visit.at),{hour:"numeric",minute:"2-digit"})}</time><div><strong>{visit.customer}</strong><small>{service(visit)} · {visit.technician}</small></div><span>↗</span></Link>
      </div>)}
      {!agenda.length && <p className="quiet">{!workspace ? "Schedule unavailable." : !now ? "Loading calendar…" : "No visits scheduled for this day."}</p>}
    </section></>,
        map: <><section className="map-sheet" aria-labelledby="active-map-title">
      <VisitMap visits={workspace?.activeJobs ?? emptyBoard} available={Boolean(workspace?.activeJobs)} />
    </section></>,
        followups: <><section id="followups" className="follow-sheet"><div className="section-heading"><h2>Customer follow-ups</h2>{workspace && <span>{followups.length}</span>}</div>
      {followups.length && selected ? <ul>{(showAll ? followups : followups.slice(0,4)).map(job => <Followup key={job.id} job={job} selected={selected} technician={technician} />)}</ul>
        : <p className="quiet">{workspace ? "No visits waiting to be scheduled." : "Customer follow-ups unavailable."}</p>}
      {followups.length > 4 && <button className="text-action" onClick={() => setShowAll(!showAll)}>{showAll ? "Show fewer" : `Show all ${followups.length}`}</button>}
      <Link className="directory-link" href="/customers">Customer directory <span>↗</span></Link>
    </section></>,
        workload: <><section className="load-sheet"><div className="section-heading"><h2>Weekly workload</h2><span>{workspace ? `${total} scheduled visits` : "Data unavailable"}</span></div>
      <div className="week-chart">{days.map((day,i) => <button key={day.getTime()} aria-pressed={i === index} aria-label={format(day,{weekday:"long"}) + (workspace ? `: ${groups[i].length} visits, view schedule` : ", view schedule")} onClick={() => {setPicked(day.getTime()); document.getElementById("schedule-title")?.scrollIntoView({block:"nearest"});}}>
        <span className="bar-track"><i style={{height: (groups[i].length / maximum * 100) + "%"}} /></span>
        <span>{format(day,{weekday:"short"})} <b>{workspace ? groups[i].length : "–"}</b></span></button>)}</div>
    </section></>,
      };
      const visible = prefs.modules.filter((m) => !m.hidden && blocks[m.id]);
      return <>
        {visible.filter((m) => BANNERS.has(m.id)).map((m) => <div key={m.id} className="today-module" data-module={m.id}>{blocks[m.id]}</div>)}
        <div className="today-columns">{visible.filter((m) => !BANNERS.has(m.id)).map((m) => <div key={m.id} className="today-cell" data-module={m.id}>{blocks[m.id]}</div>)}</div>
        <TodayCustomizer prefs={prefs} />
      </>;
    })()}
  </main>;
}


