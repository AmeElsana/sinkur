"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  collectCashPayment,
  reconcileOrphanPayment,
  startCardPaymentIntent,
} from "@/app/actions/payments";

export function InvoiceCollectForm({
  invoiceId,
  balanceDueCents,
  canReconcile,
  collectRole = "dispatcher",
  allowCard = true,
}: {
  invoiceId: string;
  balanceDueCents: number;
  canReconcile: boolean;
  collectRole?: "dispatcher" | "technician";
  allowCard?: boolean;
}) {
  const [pending, start] = useTransition();
  const [message, setMessage] = useState<string | null>(null);
  const [isError, setIsError] = useState(false);
  const [cardSecret, setCardSecret] = useState<string | null>(null);
  const router = useRouter();
  const defaultDollars = (balanceDueCents / 100).toFixed(2);

  if (balanceDueCents <= 0) {
    return (
      <p className="alert alert--muted" style={{ marginTop: "var(--space-6)" }}>
        No balance due on this invoice.
      </p>
    );
  }

  return (
    <section className="panel" style={{ marginTop: "var(--space-8)" }}>
      <p className="panel-title">Collect payment</p>
      <p className="panel-desc">
        Record cash with a unique receipt reference. Duplicate references conflict (finding 7).
      </p>

      {message ? (
        <p className={isError ? "alert alert--error" : "alert alert--muted"} role="status">
          {message}
        </p>
      ) : null}

      <form
        className="form-grid"
        style={{ marginTop: "var(--space-4)" }}
        onSubmit={(e) => {
          e.preventDefault();
          setMessage(null);
          start(async () => {
            const result = await collectCashPayment(
              invoiceId,
              new FormData(e.currentTarget),
              collectRole,
            );
            if (result.ok) {
              setIsError(false);
              setMessage("Cash payment recorded.");
              router.refresh();
            } else {
              setIsError(true);
              setMessage(result.message);
            }
          });
        }}
      >
        <div className="field">
          <label htmlFor="amountDollars">Amount (USD)</label>
          <input
            id="amountDollars"
            className="input"
            name="amountDollars"
            type="number"
            min="0"
            step="0.01"
            defaultValue={defaultDollars}
            required
          />
        </div>
        <div className="field">
          <label htmlFor="receiptReference">Receipt reference</label>
          <input
            id="receiptReference"
            className="input"
            name="receiptReference"
            placeholder="e.g. cash-2026-12-02-a"
            required
          />
        </div>
        <button type="submit" className="btn btn-primary" disabled={pending}>
          {pending ? "Recording…" : "Record cash"}
        </button>
      </form>

      {allowCard && collectRole === "dispatcher" ? (
        <div
          style={{
            marginTop: "var(--space-6)",
            paddingTop: "var(--space-6)",
            borderTop: "1px solid var(--border)",
          }}
        >
          <p className="panel-title">Card (Stripe sandbox)</p>
          <p className="panel-desc">
            Creates a PaymentIntent and returns a client secret. Complete payment in Stripe test
            tools, then confirm via webhook.
          </p>
          <button
            type="button"
            className="btn btn-secondary"
            disabled={pending}
            onClick={() => {
              setMessage(null);
              setCardSecret(null);
              start(async () => {
                const result = await startCardPaymentIntent(invoiceId, balanceDueCents);
                if (result.ok) {
                  setIsError(false);
                  setCardSecret(result.clientSecret);
                  setMessage(`Intent ${result.processorReference} created.`);
                } else {
                  setIsError(true);
                  setMessage(result.message);
                }
              });
            }}
          >
            Start card payment
          </button>
          {cardSecret ? (
            <p className="mono" style={{ marginTop: "var(--space-4)", fontSize: "0.85rem" }}>
              client_secret: {cardSecret}
            </p>
          ) : null}
        </div>
      ) : null}

      {canReconcile && collectRole === "dispatcher" ? (
        <form
          className="form-grid"
          style={{ marginTop: "var(--space-6)", paddingTop: "var(--space-6)", borderTop: "1px solid var(--border)" }}
          onSubmit={(e) => {
            e.preventDefault();
            setMessage(null);
            start(async () => {
              const result = await reconcileOrphanPayment(invoiceId, new FormData(e.currentTarget));
              if (result.ok) {
                setIsError(false);
                setMessage("Orphan settlement reconciled.");
                router.refresh();
              } else {
                setIsError(true);
                setMessage(result.message);
              }
            });
          }}
        >
          <p className="panel-title" style={{ marginBottom: 0 }}>
            Reconcile orphan settlement (admin)
          </p>
          <p className="panel-desc">
            Link a processor reference that settled while the database was restored (finding 2).
          </p>
          <div className="field">
            <label htmlFor="processorReference">Processor reference</label>
            <input
              id="processorReference"
              className="input"
              name="processorReference"
              placeholder="pi_…"
              required
            />
          </div>
          <button type="submit" className="btn btn-secondary" disabled={pending}>
            Reconcile
          </button>
        </form>
      ) : null}
    </section>
  );
}