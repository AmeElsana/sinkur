"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { issueInvitation, revokeInvitation } from "./invitation-actions";

export type Invitation = { id: string; issuedAt: string; expiresAt: string; expired: boolean; revokedAt: string | null };

export function Invitations({ items }: { items: Invitation[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [current, setCurrent] = useState<{ id: string; link: string }>();
  const [message, setMessage] = useState("");
  function change(id?: string) {
    setMessage("");
    start(async () => {
      try {
        if (id) {
          await revokeInvitation(id);
          if (current?.id === id) setCurrent(undefined);
          setMessage("Invitation revoked.");
        } else {
          setCurrent(await issueInvitation());
        }
      } catch {
        setMessage("Couldn’t verify the change. Check the list before trying again.");
      }
      router.refresh();
    });
  }
  return <details style={{ marginBlock: "1rem" }}>
    <summary style={{ cursor: "pointer", paddingBlock: 12 }}>Visit invitations · Local preview</summary>
    <p>Use fictional data on this computer only. Links expire after 24 hours. No appointment is booked.</p>
    <button className="btn btn-primary" disabled={pending} onClick={() => change()}>Create invitation</button>
    {current && <div style={{ marginBlock: 16 }}>
      <label>Copy this link before leaving or creating another invitation.
        <input className="input" style={{ width: "100%" }} readOnly value={current.link} onFocus={e => e.target.select()} />
      </label>
      <button className="btn btn-secondary" onClick={async () => {
        try { await navigator.clipboard.writeText(current.link); setMessage("Link copied."); }
        catch { setMessage("Select the link and copy it manually."); }
      }}>Copy link</button>
    </div>}
    <div role="status">{message}</div>
    <ul style={{ maxHeight: "18rem", overflow: "auto", paddingLeft: 0, listStyle: "none" }}>
      {items.map(item => <li key={item.id} style={{ paddingBlock: 8 }}>
        <strong>{item.id.slice(0, 8)}</strong> · {item.revokedAt ? "Revoked" : item.expired ? "Expired" :
          <>Expires <time suppressHydrationWarning>{new Date(item.expiresAt).toLocaleString()}</time>{" "}
            <button className="btn btn-secondary" disabled={pending} onClick={() => change(item.id)}>
              {current?.id === item.id ? "Revoke this invitation" : "Revoke"}
            </button></>}
      </li>)}
    </ul>
  </details>;
}
