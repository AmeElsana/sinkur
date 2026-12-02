"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { createEstimateDraft } from "@/app/actions/dispatch";

export function ThinEstimateForm() {
  const [pending, start] = useTransition();
  const router = useRouter();

  return (
    <form
      className="panel form-grid"
      action={(fd) =>
        start(async () => {
          const estimateId = await createEstimateDraft(fd);
          router.push(`/estimates/${estimateId}`);
        })
      }
    >
      <p className="panel-title">Thin estimate</p>
      <p className="panel-desc">
        Creates a draft estimate — send and approve on the estimate page to open a job.
      </p>
      <div className="field">
        <label htmlFor="est-name">Customer</label>
        <input id="est-name" className="input" name="name" placeholder="Name" required />
      </div>
      <div className="field">
        <label htmlFor="est-line1">Street</label>
        <input id="est-line1" className="input" name="line1" placeholder="Address" required />
      </div>
      <div className="field">
        <label htmlFor="est-city">City</label>
        <input id="est-city" className="input" name="city" placeholder="City" required />
      </div>
      <div className="field">
        <label htmlFor="est-state">State</label>
        <input id="est-state" className="input" name="state" placeholder="ST" required />
      </div>
      <div className="field">
        <label htmlFor="est-postal">ZIP</label>
        <input id="est-postal" className="input" name="postal" placeholder="Postal" required />
      </div>
      <div className="field">
        <label htmlFor="est-total">Proposed total (USD)</label>
        <input
          id="est-total"
          className="input"
          name="totalDollars"
          type="number"
          min="0"
          step="0.01"
          defaultValue={125}
          required
        />
      </div>
      <button type="submit" className="btn btn-primary" disabled={pending}>
        {pending ? "Saving…" : "Create draft estimate"}
      </button>
    </form>
  );
}