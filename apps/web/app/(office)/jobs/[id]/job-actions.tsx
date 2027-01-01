"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  createFollowOnJob,
  createInvoiceDraft,
  declineScope,
  scheduleJob,
  transitionJob,
} from "@/app/actions/dispatch";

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
  customerId,
  propertyId,
  technicianClerkUserId,
}: {
  jobId: string;
  status: string;
  customerId: string;
  propertyId?: string | null;
  technicianClerkUserId: string;
}) {
  const [pending, start] = useTransition();
  const router = useRouter();
  const steps = DISPATCHER_STEPS[status] ?? [];

  return (
    <section className="panel" style={{ marginTop: "var(--space-8)" }}>
      <h2 className="panel-title">Next actions</h2>
      <p className="panel-desc">Dispatcher transitions for this job. Idempotent on the API.</p>

      <div className="btn-group" style={{ marginTop: "var(--space-4)" }}>
        {steps.map((t) => (
          <button
            key={t}
            type="button"
            className={t === "cancel" ? "btn btn-secondary" : "btn btn-primary"}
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
      </div>

      {status === "on_site" || status === "on_hold" ? (
        <form
          className="form-grid"
          style={{ marginTop: "var(--space-6)", maxWidth: 400 }}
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
          <p className="panel-title" style={{ marginBottom: 0 }}>
            Decline additional scope
          </p>
          <div className="field">
            <label htmlFor="decline-desc">Line</label>
            <input
              id="decline-desc"
              className="input"
              name="description"
              placeholder="What was declined"
              required
            />
          </div>
          <div className="field">
            <label htmlFor="decline-reason">Reason</label>
            <input id="decline-reason" className="input" name="reason" placeholder="Why" required />
          </div>
          <button type="submit" className="btn btn-secondary" disabled={pending}>
            Record declined scope
          </button>
        </form>
      ) : null}

      {status === "completed" ? (
        <div style={{ marginTop: "var(--space-6)" }} className="btn-group">
          <button
            type="button"
            className="btn btn-primary"
            disabled={pending}
            onClick={() =>
              start(async () => {
                // Drafts never take a number; the invoice page has the explicit "Finalize" step.
                const inv = await createInvoiceDraft(jobId);
                router.push(`/invoices/${inv.id}`);
              })
            }
          >
            Create invoice draft
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            disabled={pending}
            onClick={() =>
              start(async () => {
                const followId = await createFollowOnJob(jobId, customerId, propertyId);
                router.push(`/jobs/${followId}`);
              })
            }
          >
            Open follow-on job
          </button>
        </div>
      ) : null}
    </section>
  );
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