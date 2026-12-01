"use client";

import type { ReactNode } from "react";
import { useTransition } from "react";
import {
  createInvoiceDraft,
  declineScope,
  issueInvoice,
  scheduleJob,
  transitionJob,
} from "@/app/actions/dispatch";
import { useRouter } from "next/navigation";

const DISPATCHER_STEPS: Record<string, string[]> = {
  unscheduled: ["schedule"],
  scheduled: ["en_route", "cancel"],
  en_route: ["on_site", "hold"],
  on_site: ["complete", "hold"],
  on_hold: ["resume_on_site", "cancel"],
};

export function JobActions({
  jobId,
  status,
  technicianClerkUserId,
}: {
  jobId: string;
  status: string;
  technicianClerkUserId: string;
}) {
  const [pending, start] = useTransition();
  const router = useRouter();
  const steps = DISPATCHER_STEPS[status] ?? [];

  return (
    <section style={{ marginTop: "1.5rem", display: "grid", gap: "0.75rem" }}>
      <h2 style={{ fontSize: "1rem", fontWeight: 600 }}>Actions</h2>
      <ActionRow>
        {steps.map((t) => (
          <button
            key={t}
            type="button"
            disabled={pending}
            onClick={() =>
              start(async () => {
                if (t === "schedule") {
                  await scheduleJob(jobId, technicianClerkUserId);
                } else {
                  await transitionJob(jobId, t);
                }
                router.refresh();
              })
            }
          >
            {label(t)}
          </button>
        ))}
      </ActionRow>

      {status === "on_site" || status === "on_hold" ? (
        <form
          style={{ display: "grid", gap: "0.35rem", maxWidth: 360 }}
          onSubmit={(e) => {
            e.preventDefault();
            const fd = new FormData(e.currentTarget);
            start(async () => {
              await declineScope(
                jobId,
                String(fd.get("description")),
                String(fd.get("reason")),
              );
              router.refresh();
            });
          }}
        >
          <span style={{ fontSize: "0.875rem", color: "var(--text-secondary)" }}>
            Decline additional scope
          </span>
          <input name="description" placeholder="Line description" required style={{ padding: "0.5rem" }} />
          <input name="reason" placeholder="Reason" required style={{ padding: "0.5rem" }} />
          <button type="submit" disabled={pending}>
            Record declined scope
          </button>
        </form>
      ) : null}

      {status === "completed" ? (
        <button
          type="button"
          disabled={pending}
          onClick={() =>
            start(async () => {
              const inv = await createInvoiceDraft(jobId);
              await issueInvoice(inv.id);
              router.push(`/invoices/${inv.id}`);
            })
          }
        >
          Draft & issue invoice
        </button>
      ) : null}
    </section>
  );
}

function ActionRow({ children }: { children: ReactNode }) {
  return <div style={{ display: "flex", flexWrap: "wrap", gap: "0.5rem" }}>{children}</div>;
}

function label(t: string) {
  const map: Record<string, string> = {
    schedule: "Schedule tech",
    en_route: "En route",
    on_site: "On site",
    hold: "On hold",
    resume_on_site: "Resume on site",
    complete: "Complete job",
    cancel: "Cancel",
  };
  return map[t] ?? t;
}