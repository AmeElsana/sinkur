"use client";
import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";

export function InvoiceFinalize({ invoiceId, number, nextPreview, proposalMessage, blocked }: { invoiceId: string; number: string | null; nextPreview: string; proposalMessage: string | null; blocked: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: "error" | "muted"; text: string } | null>(null);
  const [manual, setManual] = useState(number ?? "");
  async function call(path: string, method: string, body: unknown) {
    const res = await fetch("/api/ops/" + path, { method, headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(json.message ?? String(json.error ?? "Request failed").replaceAll("_", " "));
    return json;
  }
  return (
    <section className="panel invoice-finalize" aria-label="Finalize invoice">
      <h2 className="panel-title">Draft</h2>
      <p className="panel-desc">Drafts, previews and downloads do not use an invoice number. A number is assigned only when you finalize. Nothing is sent to the customer automatically.</p>
      {proposalMessage && <p className={`alert ${blocked ? "alert--error" : "alert--muted"}`}>{proposalMessage}{blocked ? " Your settings require an approved proposal before finalizing." : ""}</p>}
      <form className="btn-group" onSubmit={async (e) => {
        e.preventDefault(); setBusy(true); setMessage(null);
        try { await call(`invoices/${invoiceId}/number`, "PUT", { number: manual.trim() ? manual : null }); setMessage({ tone: "muted", text: manual.trim() ? `This invoice will keep number ${manual.trim()}.` : "The next number in sequence will be used." }); router.refresh(); }
        catch (err) { setMessage({ tone: "error", text: err instanceof Error ? err.message : "Could not save the number." }); } finally { setBusy(false); }
      }}>
        <label className="record-field"><span>Invoice number (optional)</span><input className="input" value={manual} onChange={(e) => setManual(e.target.value)} placeholder={`Next in sequence: ${nextPreview}`} maxLength={30} /></label>
        <button className="btn btn-secondary" disabled={busy}>Save number</button>
      </form>
      <div className="btn-group" style={{ marginTop: "var(--space-3)" }}>
        <Link className="btn btn-secondary" href={`/invoices/${invoiceId}/print`} target="_blank">Preview or print</Link>
        <button className="btn btn-primary" disabled={busy || blocked} onClick={async () => {
          setBusy(true); setMessage(null);
          try {
            const res = await fetch(`/api/invoices/${invoiceId}/finalize`, { method: "POST" });
            const json = await res.json().catch(() => ({}));
            if (!res.ok) throw new Error(json.message ?? String(json.error ?? "Could not finalize").replaceAll("_", " "));
            setMessage({ tone: "muted", text: `Finalized as invoice ${json.number}.${json.warning ? ` ${json.warning}` : ""}` });
            router.refresh();
          } catch (err) { setMessage({ tone: "error", text: err instanceof Error ? err.message : "Could not finalize." }); } finally { setBusy(false); }
        }}>Finalize and assign number</button>
      </div>
      {message && <p role={message.tone === "error" ? "alert" : "status"} className={`alert alert--${message.tone}`}>{message.text}</p>}
    </section>
  );
}
