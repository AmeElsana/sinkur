"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { sendOps } from "@/lib/display";
import { PersonForm, type PersonInput } from "../add-person";

export function EditPerson({ person, trades }: { person: PersonInput & { id: string; active: boolean }; trades: { id: string; label: string }[] }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  return (
    <section className="panel" style={{ marginTop: "var(--space-6)" }}>
      <div className="section-heading"><h2 className="panel-title">Details</h2>
        <span className="btn-group">
          {!open && <button className="btn btn-secondary" onClick={() => setOpen(true)}>Edit</button>}
          <button className="btn btn-secondary" onClick={async () => { await sendOps(`directory/${person.id}`, "PATCH", { active: !person.active }).catch(() => null); router.refresh(); }}>{person.active ? "Mark inactive" : "Reactivate"}</button>
        </span>
      </div>
      {open && <PersonForm trades={trades} initial={person} submitLabel="Save changes" onSaved={() => { setOpen(false); router.refresh(); }} />}
    </section>
  );
}
