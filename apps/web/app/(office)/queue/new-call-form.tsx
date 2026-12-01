"use client";

import { useTransition } from "react";
import { createCustomerAndJob } from "@/app/actions/dispatch";

export function NewCallForm() {
  const [pending, start] = useTransition();

  return (
    <form
      action={(fd) => start(() => createCustomerAndJob(fd))}
      style={{
        marginTop: "1.5rem",
        border: "1px solid var(--border)",
        padding: "1rem",
        display: "grid",
        gap: "0.5rem",
        maxWidth: 420,
      }}
    >
      <strong>New emergency call</strong>
      <input name="name" placeholder="Customer name" required style={{ padding: "0.5rem" }} />
      <input name="line1" placeholder="Street address" required style={{ padding: "0.5rem" }} />
      <input name="city" placeholder="City" required style={{ padding: "0.5rem" }} />
      <input name="state" placeholder="State" required style={{ padding: "0.5rem" }} />
      <input name="postal" placeholder="ZIP" required style={{ padding: "0.5rem" }} />
      <button
        type="submit"
        disabled={pending}
        style={{ padding: "0.625rem", marginTop: "0.25rem", fontWeight: 600 }}
      >
        {pending ? "Creating…" : "Open job"}
      </button>
    </form>
  );
}