"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { addCustomerNote, addCustomerProperty, updateCustomer } from "@/app/actions/customers";

export function CustomerEditForm({
  customerId,
  name,
  email,
  phones,
}: {
  customerId: string;
  name: string;
  email: string | null;
  phones: string[];
}) {
  const [pending, start] = useTransition();
  const router = useRouter();

  return (
    <section className="panel" style={{ marginTop: "var(--space-8)" }}>
      <p className="panel-title">Edit customer</p>
      <form
        className="form-grid"
        onSubmit={(e) => {
          e.preventDefault();
          start(async () => {
            await updateCustomer(customerId, new FormData(e.currentTarget));
            router.refresh();
          });
        }}
      >
        <div className="field">
          <label htmlFor="name">Name</label>
          <input id="name" className="input" name="name" defaultValue={name} required />
        </div>
        <div className="field">
          <label htmlFor="email">Email</label>
          <input id="email" className="input" name="email" type="email" defaultValue={email ?? ""} />
        </div>
        <div className="field">
          <label htmlFor="phones">Phones (comma-separated)</label>
          <input id="phones" className="input" name="phones" defaultValue={phones.join(", ")} />
        </div>
        <button type="submit" className="btn btn-primary" disabled={pending}>
          {pending ? "Saving…" : "Save"}
        </button>
      </form>
    </section>
  );
}

export function AddPropertyForm({ customerId }: { customerId: string }) {
  const [pending, start] = useTransition();
  const router = useRouter();

  return (
    <section className="panel" style={{ marginTop: "var(--space-6)" }}>
      <p className="panel-title">Add property</p>
      <form
        className="form-grid"
        onSubmit={(e) => {
          e.preventDefault();
          start(async () => {
            await addCustomerProperty(customerId, new FormData(e.currentTarget));
            e.currentTarget.reset();
            router.refresh();
          });
        }}
      >
        <div className="field">
          <label htmlFor="line1">Street</label>
          <input id="line1" className="input" name="line1" required />
        </div>
        <div className="field">
          <label htmlFor="city">City</label>
          <input id="city" className="input" name="city" required />
        </div>
        <div className="field">
          <label htmlFor="state">State</label>
          <input id="state" className="input" name="state" required />
        </div>
        <div className="field">
          <label htmlFor="postal">ZIP</label>
          <input id="postal" className="input" name="postal" required />
        </div>
        <button type="submit" className="btn btn-secondary" disabled={pending}>
          Add property
        </button>
      </form>
    </section>
  );
}

export function CustomerNoteForm({ customerId }: { customerId: string }) {
  const [pending, start] = useTransition();
  const router = useRouter();

  return (
    <section className="panel" style={{ marginTop: "var(--space-6)" }}>
      <p className="panel-title">Note</p>
      <p className="panel-desc">Notes appear on the customer timeline.</p>
      <form
        className="form-grid"
        onSubmit={(e) => {
          e.preventDefault();
          start(async () => {
            await addCustomerNote(customerId, new FormData(e.currentTarget));
            e.currentTarget.reset();
            router.refresh();
          });
        }}
      >
        <div className="field">
          <label htmlFor="note-text">Note</label>
          <textarea id="note-text" className="input" name="text" rows={3} required />
        </div>
        <button type="submit" className="btn btn-secondary" disabled={pending}>
          Add note
        </button>
      </form>
    </section>
  );
}