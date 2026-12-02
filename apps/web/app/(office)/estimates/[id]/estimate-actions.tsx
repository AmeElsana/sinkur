"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { approveEstimate, sendEstimate } from "@/app/actions/dispatch";
import { StatusBadge } from "@/components/status-badge";
import { formatMoney } from "@/lib/display";

export function EstimateActions({
  estimateId,
  status,
  totalCents,
  jobId,
}: {
  estimateId: string;
  status: string;
  totalCents: number;
  jobId: string | null;
}) {
  const [pending, start] = useTransition();
  const router = useRouter();

  return (
    <section className="panel" style={{ marginTop: "var(--space-8)" }}>
      <p className="panel-title">Estimate</p>
      <dl className="detail-grid">
        <div>
          <dt>Status</dt>
          <dd>
            <StatusBadge status={status} />
          </dd>
        </div>
        <div>
          <dt>Total</dt>
          <dd className="amount">{formatMoney(totalCents)}</dd>
        </div>
      </dl>
      {status === "draft" ? (
        <button
          type="button"
          className="btn btn-primary"
          disabled={pending}
          onClick={() =>
            start(async () => {
              await sendEstimate(estimateId);
              router.refresh();
            })
          }
        >
          Mark sent
        </button>
      ) : null}
      {status === "sent" ? (
        <button
          type="button"
          className="btn btn-primary"
          disabled={pending}
          onClick={() =>
            start(async () => {
              const newJobId = await approveEstimate(estimateId);
              router.push(`/jobs/${newJobId}`);
            })
          }
        >
          Approve & open job
        </button>
      ) : null}
      {jobId ? (
        <p style={{ marginTop: "var(--space-4)" }}>
          Linked job:{" "}
          <Link href={`/jobs/${jobId}`} className="mono">
            {jobId.slice(0, 8)}
          </Link>
        </p>
      ) : null}
    </section>
  );
}