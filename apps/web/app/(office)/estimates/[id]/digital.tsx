"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
type Line = {
    description: string;
    category: string;
    optional: boolean;
    cents: number;
};
type Version = {
    version: number;
    revision: number;
    state: string;
    offer: {
        site: Record<string, string>;
        lines: Line[];
        deadline: string;
        terms: string;
        assets: string;
        exclusions: string;
    };
};
export type History = {
    site?: Record<string, string>;
    versions: Version[];
    events: {
        actor: string;
        action: string;
        recorded_at: string;
        evidence: {
            version: number;
            question?: string;
            decision?: {
                signer: string;
                totalCents: number;
                selected: number[];
            };
        };
    }[];
};
const blank = { description: "", category: "labor", optional: false, cents: 0 };
export function Digital({ id, data, base }: {
    id: string;
    data: History;
    base: string;
}) {
    const router = useRouter();
    const draft = data.versions.find(v => v.state === "draft"), sent = data.versions.find(v => v.state === "sent");
    const latest = data.versions[0], offer = latest?.offer;
    const [lines, setLines] = useState(offer?.lines ?? [blank]);
    const [credentials, setCredentials] = useState<{
        secret: string;
        pin: string;
    }>();
    const [error, setError] = useState("");
    const [busy, setBusy] = useState(false);
    const [verified, setVerified] = useState(false);
    async function run(action: string, v?: Version, fields?: object) {
        setError("");
        setBusy(true);
        setCredentials(undefined);
        try {
            const response = await fetch("/api/ops/estimates/" + id + "/digital/" + action, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ version: v?.version ?? 0, revision: v?.revision ?? 0, verified, ...fields }) });
            if (!response.ok)
                throw Error();
            const result = await response.json();
            if (result.secret)
                setCredentials(result);
            setVerified(false);
            router.refresh();
        }
        catch {
            setError("Check pricing, deadline and contact details. Reload if the estimate changed.");
        }
        finally {
            setBusy(false);
        }
    }
    const site = data.site;
    return <section className="panel"><h2>Digital estimate · Local preview</h2>
 <p>Simulated delivery · Use fictional customer details only.</p>
 {site ? <p>{[site.business, site.recipient, site.contact, site.address, site.unit].filter(Boolean).join(" · ")}</p> : <p>A linked service property is required.</p>}
 {site && !data.versions.some(v => v.state === "approved") && <fieldset disabled={busy}>
 <legend>{draft ? "Edit draft " + draft.version : sent ? "Prepare a replacement" : "Prepare a draft"}</legend>
 <form onChange={() => setVerified(false)} onSubmit={event => {
                event.preventDefault();
                const fields = Object.fromEntries(new FormData(event.currentTarget));
                void run("save", latest, { ...fields, deadline: new Date(String(fields.deadline)).toISOString(), lines, revision: draft?.revision ?? 0 });
            }}>
 {lines.map((line, i) => {
                const update = (patch: Partial<Line>) => setLines(lines.map((l, j) => i === j ? { ...l, ...patch } : l));
                return <fieldset key={i}><legend>Item {i + 1}</legend>
 <label>Description <input required value={line.description} onChange={e => update({ description: e.target.value })}/></label>
 <select aria-label="Category" value={line.category} onChange={e => update({ category: e.target.value })}><option value="labor">Labor</option><option value="materials">Materials</option></select>
 <label>Price (USD) <input required type="number" min=".01" step=".01" value={line.cents ? line.cents / 100 : ""} onChange={e => update({ cents: Math.round(Number(e.target.value) * 100) })}/></label>
 <label><input type="checkbox" checked={line.optional} onChange={e => update({ optional: e.target.checked })}/> Optional</label>
 {lines.length > 1 && <button type="button" onClick={() => setLines(lines.filter((_, j) => i !== j))}>Remove</button>}</fieldset>;
            })}
 <button type="button" onClick={() => setLines([...lines, blank])}>Add item</button>
 {(["assets", "exclusions", "terms"] as const).map(k => <p key={k}><label>{k} <textarea required name={k} defaultValue={offer?.[k]}/></label></p>)}
 <label>Deadline <input required type="datetime-local" name="deadline"/></label>
 <button className="btn btn-primary">Save draft</button></form>
 {draft && <button onClick={() => run("discard", draft)}>Discard draft</button>}
 {(draft || sent) && <p><label><input type="checkbox" checked={verified} onChange={e => setVerified(e.target.checked)}/> I independently verified the decision maker’s authority and contact by callback.</label></p>}
 {draft && <button disabled={!verified} onClick={() => run("issue", draft)}>Issue saved version {draft.version}</button>}
 {sent && <><button disabled={!verified} onClick={() => run("rotate", sent)}>Replace link</button><button onClick={() => run("revoke", sent)}>Revoke access</button><button onClick={() => run("withdraw", sent)}>Withdraw offer</button></>}
 </fieldset>}
 {error && <p role="alert">{error}</p>}
 {credentials && <aside><label>One-time display · Copy link <input readOnly value={base + "/quote#" + credentials.secret}/></label><p>Share PIN separately · <strong>{credentials.pin}</strong></p></aside>}
 {data.versions.map(v => <details key={v.version}><summary>Version {v.version} · {v.state}</summary><p>{[v.offer.site.business, v.offer.site.recipient, v.offer.site.contact, v.offer.site.address, v.offer.site.unit].filter(Boolean).join(" · ")}</p>
 <p>Assets · {v.offer.assets}</p>
 <ul>{v.offer.lines.map((line, index) => <li key={index}>{line.description} · {line.category} · ${(line.cents / 100).toFixed(2)} {line.optional ? "(optional)" : ""}</li>)}</ul>
 <p>Exclusions · {v.offer.exclusions}</p><p>Terms · {v.offer.terms}</p><p>Deadline · {new Date(v.offer.deadline).toLocaleString()}</p></details>)}
 {data.events.map((e, i) => <p key={i}>V{e.evidence.version} · {e.action} · {e.actor} · {new Date(e.recorded_at).toLocaleString()} {e.evidence.question} {e.evidence.decision && <strong>{e.evidence.decision.signer} · ${(e.evidence.decision.totalCents / 100).toFixed(2)} · Optional items: {e.evidence.decision.selected.map(n => n + 1).join(", ") || "none"}</strong>}</p>)}
 </section>;
}
