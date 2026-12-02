"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useTransition } from "react";

export function QueueSearch({ defaultQuery }: { defaultQuery: string }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [pending, start] = useTransition();

  return (
    <form
      className="form-grid"
      style={{ maxWidth: 420, marginBottom: "var(--space-6)" }}
      onSubmit={(e) => {
        e.preventDefault();
        const q = new FormData(e.currentTarget).get("q")?.toString().trim() ?? "";
        start(() => {
          const next = new URLSearchParams(searchParams.toString());
          if (q) next.set("q", q);
          else next.delete("q");
          router.push(`/queue?${next.toString()}`);
        });
      }}
    >
      <div className="field">
        <label htmlFor="queue-search">Search customers & jobs</label>
        <input
          id="queue-search"
          className="input"
          name="q"
          defaultValue={defaultQuery}
          placeholder="Name or job id…"
          disabled={pending}
        />
      </div>
      <button type="submit" className="btn btn-secondary" disabled={pending}>
        Search
      </button>
    </form>
  );
}