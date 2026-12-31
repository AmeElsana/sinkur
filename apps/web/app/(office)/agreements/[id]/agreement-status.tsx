"use client";
import { useRouter } from "next/navigation";
import { sendOps } from "@/lib/display";
export function AgreementStatus({ id, status, version }: { id: string; status: string; version: number }) {
  const router = useRouter();
  const set = async (s: string) => { await sendOps(`agreements/${id}`, "PATCH", { version, status: s }).catch(() => null); router.refresh(); };
  return <div className="btn-group" style={{ marginTop: "var(--space-6)" }}>
    {status !== "active" && <button className="btn btn-secondary" onClick={() => void set("active")}>Resume</button>}
    {status === "active" && <button className="btn btn-secondary" onClick={() => void set("paused")}>Pause</button>}
    {status !== "ended" && <button className="btn btn-secondary" onClick={() => void set("ended")}>End agreement</button>}
  </div>;
}
