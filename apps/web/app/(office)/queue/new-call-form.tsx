"use client";

import { useTransition } from "react";
import { createCustomerAndJob } from "@/app/actions/dispatch";

export function NewCallForm() {
  const [pending, start] = useTransition();

  return (
    <form
      id="new-call"
      className="panel form-grid"
      action={(fd) => start(() => void createCustomerAndJob(fd))}
    >
      <p className="panel-title">New emergency call</p>
      <p className="panel-desc">Creates customer, property, and an unscheduled service job.</p>
      <div className="field">
        <label htmlFor="emergency-name">Customer</label>
        <input id="emergency-name" className="input" name="name" placeholder="Name" required />
      </div>
      <div className="field">
        <label htmlFor="emergency-line1">Street</label>
        <input id="emergency-line1" className="input" name="line1" placeholder="Address" required />
      </div>
      <div className="field">
        <label htmlFor="emergency-city">City</label>
        <input id="emergency-city" className="input" name="city" placeholder="City" required />
      </div>
      <div className="field">
        <label htmlFor="emergency-state">State</label>
        <input id="emergency-state" className="input" name="state" placeholder="ST" required />
      </div>
      <div className="field">
        <label htmlFor="emergency-postal">ZIP</label>
        <input id="emergency-postal" className="input" name="postal" placeholder="Postal" required />
      </div>
      <button type="submit" className="btn btn-primary" disabled={pending}>
        {pending ? "Creating…" : "Open job"}
      </button>
    </form>
  );
}
