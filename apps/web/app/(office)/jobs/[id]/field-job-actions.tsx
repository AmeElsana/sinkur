"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { transitionJob } from "@/app/actions/dispatch";

const FIELD_STEPS: Record<string, string[]> = {
  scheduled: ["en_route"],
  en_route: ["on_site", "hold"],
  on_site: ["complete", "hold"],
  on_hold: ["resume_on_site"],
};

export function FieldJobActions({
  jobId,
  status,
  collectibleInvoiceId,
}: {
  jobId: string;
  status: string;
  collectibleInvoiceId?: string;
}) {
  const [pending, start] = useTransition();
  const router = useRouter();
  const steps = FIELD_STEPS[status] ?? [];

  if (steps.length === 0 && !collectibleInvoiceId) return null;

  return (
    <section className="panel" style={{ marginTop: "var(--space-8)" }}>
      <p className="panel-title">Field — next action</p>
      <div className="btn-group" style={{ marginTop: "var(--space-4)" }}>
        {steps.map((t) => (
          <button
            key={t}
            type="button"
            className="btn btn-primary"
            disabled={pending}
            onClick={() =>
              start(async () => {
                await transitionJob(jobId, t, "technician");
                router.refresh();
              })
            }
          >
            {t === "en_route"
              ? "En route"
              : t === "on_site"
                ? "On site"
                : t === "complete"
                  ? "Complete job"
                  : t === "hold"
                    ? "On hold"
                    : "Resume on site"}
          </button>
        ))}
      </div>
      {collectibleInvoiceId ? (
        <a
          href={`/invoices/${collectibleInvoiceId}?view=field`}
          className="btn btn-primary"
          style={{ marginTop: "var(--space-4)", display: "inline-block" }}
        >
          Collect payment
        </a>
      ) : null}
    </section>
  );
}